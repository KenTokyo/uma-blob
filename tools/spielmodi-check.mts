/** Spielmodi mit echter Start- und Abrechnungslogik, ohne WebGL. */
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { installDom } from './minidom.mts';
import type { Sim, Ev } from '../src/game/sim.ts';
import type { StartWahl } from '../src/game/spielmodi.ts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.endsWith('.ts')) return {
      format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true,
    };
    return next(url, ctx);
  },
});
installDom({ fine: true, storage: true });
const { Game } = await import('../src/game/game.ts');
const M = await import('../src/game/spielmodi.ts');
const D = await import('../src/game/dna.ts');
const F = await import('../src/game/freischalt.ts');
const { setHero } = await import('../src/game/helden.ts');
const { setTestRun } = await import('../src/game/planetprofile.ts');
const { EVO_KEY, evoBoni } = await import('../src/game/evolution.ts');
const { abrechnungHtml } = await import('../src/ui/dnaabrechnung.ts');

const moos = 'moosmond';
const noop = () => {};
const banner: string[] = [];
// start(), newSim(), wahlZeigen() und die Endereignisse laufen wie im Spiel.
function start(wahl?: StartWahl) {
  const event = { event: noop };
  const game = Object.assign(Object.create(Game.prototype), {
    reset: noop, audio: { unlock: noop, play: noop }, scene: { add: noop }, rig: { look: noop },
    caterpillar: { face: { x: 0, z: 0 } }, lobbyPlanet: () => moos, kg: event, kfx: event, zeichen: event,
    hud: { hide: noop, hint: noop, keepLabels: noop, banner: (...args: string[]) => banner.push(args.join(' ')) },
  });
  if (wahl) M.setzeStart(wahl);
  game.start();
  assert.equal(M.aktuelleStartWahl(), null);
  return game;
}
const { Sim: Simulation } = await import('../src/game/sim.ts');
const { factorySet } = await import('../src/game/encounters.ts');
assert.ok(start().sim.ablauf);
const namen = {
  moosmond: 'Einschlagstelle|Farnwald|Sporenmoor|Vergessene Lichtung|Wurzelgrab|Die Brutstätte|Herz des Urwalds',
  zuckerfrost: 'Frostküste|Sirupfelder|Kristallhain|Splitterhöhle|Eingefrorene Kolonie|Geysirschlucht|Der siebte Frost',
  glutklumpen: 'Ascheebene|Schwefelfelder|Glühendes Kohlenmoor|Basaltgarten|Schlackengrube|Magmakammer|Der erwachte Kern',
  kristallgarten: 'Splitterstrand|Quecksilberauen|Prismenhain|Der Sammler|Diamantenfeld|Spiegelkaverne|Die Kristallmatrix',
  sturmriese: 'Wolkenriff|Windkanal|Donnerweide|Schwebende Kolonie|Das Hexagon|Die Sturmwand|Auge des Sturms',
};
assert.equal(M.STATIONEN.length, 35);
for (const [planet, liste] of Object.entries(namen)) {
  const st = M.planetStationen(planet);
  assert.deepEqual(st.map(s => s.name), liste.split('|'));
  assert.deepEqual(st.map(s => s.nr), [1, 2, 3, 4, 5, 6, 7]);
}
for (const alt of ['{', 'null', '{"version":0,"stationen":[true]}']) {
  localStorage.setItem(M.STATIONEN_KEY, alt);
  M.ladeStationen();
  assert.ok(M.stationFrei(moos, 1) && !M.stationFertig(moos, 1) && !M.stationFrei(moos, 2));
}
const kaputt = M.sanitizeStationen({ planeten: { moosmond: { stationen: [true, 1, true] }, fremd: {} } });
assert.deepEqual(kaputt.planeten.moosmond.stationen, [true, false, false, false, false, false, false]);
assert.equal(Object.keys(kaputt.planeten).length, 15);
assert.equal(M.schliesseStationAb(moos, 7).planetFertig, false);
M.ladeStationen(null);
assert.deepEqual(M.schliesseStationAb(moos, 1), { neuFrei: 2, planetFertig: false, stationFertig: true });
assert.equal(M.ersteOffene(moos), 2);
assert.deepEqual(M.schliesseStationAb(moos, 1), { neuFrei: null, planetFertig: false, stationFertig: false });
M.ladeStationen();
console.log('✓ 35 Namen, alte und beschädigte Stände, Freigaben ohne Speicher');

const expedition: StartWahl = { modus: 'expedition', planet: moos, station: 1 };
const einzel = (station: number, planet = moos): StartWahl => ({ modus: 'einzelmission', planet, station });
const kurzkarte = factorySet();
for (const e of kurzkarte.encounters) e.on = false;
const lang = new Simulation(11, { set: kurzkarte, startWahl: expedition, boss: false });
assert.deepEqual(lang.stufen.abschnitte.map(a => a.name), namen.moosmond.split('|'));
assert.ok(lang.boss);
const abschnitte = new Set<number>();
for (let i = 0; !lang.over && i < 1200; i++) {
  abschnitte.add(lang.stufe);
  lang.gmRemoveAll();
  lang.step(1 / 60);
}
assert.equal(lang.over, 'win');
assert.deepEqual([...abschnitte], [1, 2, 3, 4, 5, 6, 7]);
M.setzeStart(expedition);
M.aktuelleStartWahl()!.station = 3;
assert.deepEqual(M.nimmStart(), expedition);
assert.equal(M.nimmStart(), null);
setTestRun({ planet: 'sturmriese', seed: 42 });
const test = start(einzel(1));
assert.equal(test.sim.planet.id, 'sturmriese');
assert.equal(test.sim.seed, 42);
assert.ok(!test.sim.startWahl && !test.dnaLauf && !test.sim.evo && !test.sim.ablauf);
assert.ok(!start(einzel(7)).sim.station);
setHero('pip');
localStorage.setItem(EVO_KEY, JSON.stringify({ version: 1, stufen: { membran: 1 } }));
assert.ok(evoBoni().leben > 0);
const { setSeed } = await import('../src/game/planetprofile.ts');
setSeed(12);

// Echte Gegner, Karten, Level-ups und Bossphasen. Für reproduzierbare Siege nur den Lebensverlust abschalten.
function spiele(wahl: StartWahl) {
  const g = start(wahl);
  const sim: Sim = g.sim;
  assert.deepEqual(sim.startWahl, wahl);
  assert.equal(sim.planet.id, wahl.planet);
  assert.equal(sim.hero.id, 'pip');
  assert.deepEqual(sim.evo, evoBoni());
  assert.ok(!sim.ablauf && sim.level === 1 && sim.parts.size === 1 && sim.artefacts.size === 0);
  assert.equal(sim.stufe, wahl.station);
  const kurz = wahl.modus === 'einzelmission';
  assert.equal(!!sim.stationRun, kurz);
  assert.equal(!!sim.boss, !kurz || wahl.station === 7);
  assert.equal(D.dnaImLauf(sim), 0);
  const vorher = D.dnaKonto();
  const kristalle = F.lobbyWerte().kristalle;
  const events: Ev[] = [];
  let teile = new Map(sim.parts);
  let level = sim.level;
  sim.gm = { god: true };
  // Ein festes Artefakt macht den Erhalt unabhängig von der Meteor-Beute des Planeten.
  if (!kurz) sim.artefacts.add('zeit');
  g.hud.levelUp = (angebote: ReturnType<Sim['offers']>) => sim.choose(angebote[0]);
  for (let i = 0; i < 60 * 600 && !sim.over; i++) {
    if (sim.pending || sim.wahl) g.wahlZeigen();
    if (sim.specialReady) sim.useSpecial();
    sim.step(1 / 60);
    for (const e of sim.events.splice(0)) {
      if (e.e === 'stufe') {
        assert.ok(sim.artefacts.has('zeit'));
        for (const [teil, wert] of teile) assert.ok((sim.parts.get(teil) ?? 0) >= wert);
        assert.ok(sim.level >= level);
        teile = new Map(sim.parts);
        level = sim.level;
      }
      if (['stufe', 'welle', 'swarm', 'bossIntro', 'bossDown', 'win'].includes(e.e)) events.push(e);
    }
    g.dnaLauf.frame(sim);
  }
  assert.equal(sim.over, 'win');
  assert.equal(events.at(-1)?.e, 'win');
  assert.ok(sim.parts.size > 1 && sim.level > 1 && sim.dna > 0);
  assert.equal(events.filter(e => e.e === 'bossDown').length, Number(!kurz || wahl.station === 7));
  if (kurz) {
    const wellen = events.filter(e => e.e === 'welle');
    assert.deepEqual(wellen.map(w => w.nr), [1, 2, 3]);
    assert.ok(wellen.every(w => w.stufe === wahl.station && w.name === sim.station!.name));
    assert.equal(sim.stufe, wahl.station);
  } else {
    assert.deepEqual(events.filter(e => e.e === 'stufe').map(e => e.nr), [2, 3, 4, 5, 6, 7]);
    assert.ok(events.some(e => e.e === 'swarm'));
    assert.ok(sim.artefacts.has('zeit'));
  }
  const ersterSieg = (!kurz || wahl.station === 7) && !D.planetBesiegt(wahl.planet);
  g.onEvent({ e: 'win' });
  const a = g.dnaLauf.abrechnung;
  assert.equal(a.ersterSieg, ersterSieg);
  assert.equal(a.posten.stufe.n, kurz ? 1 : 7);
  assert.equal(a.posten.expedition?.dna ?? 0, kurz ? 0 : M.EXPEDITION_BONUS.dna);
  assert.equal(a.verdient, sim.dna + (kurz ? 1 : 7) * D.DNA_BELOHNUNG.stufe
    + (ersterSieg ? D.DNA_BELOHNUNG.planetensieg : 0) + (kurz ? 0 : M.EXPEDITION_BONUS.dna));
  g.onEvent({ e: 'win' });
  D.ladeDna();
  F.ladeFreischalt();
  new D.DnaLauf(wahl.planet, a.id).ende(sim);
  assert.equal(D.dnaKonto(), vorher + a.verdient);
  const bonus = kurz ? 0 : M.EXPEDITION_BONUS.kristalle;
  assert.equal(F.lobbyWerte().kristalle, kristalle + bonus);
  assert.equal(sim.beute.kristalle, sim.secretCrystals + bonus);
  M.ladeStationen();
  return g;
}

spiele(einzel(1));
assert.ok(M.stationFertig(moos, 1) && M.stationFrei(moos, 2) && !M.stationFertig(moos, 2));
const nachEins = localStorage.getItem(M.STATIONEN_KEY);
spiele(einzel(1));
assert.equal(localStorage.getItem(M.STATIONEN_KEY), nachEins);
for (const wahl of [einzel(2), expedition]) {
  const g = start(wahl);
  g.sim.over = 'lose';
  g.onEvent({ e: 'lose' });
  assert.equal(g.dnaLauf.abrechnung.verdient, 0);
  assert.equal(localStorage.getItem(M.STATIONEN_KEY), nachEins);
}
for (let nr = 2; nr <= 6; nr++) spiele(einzel(nr));
assert.ok(!F.planetOffen('zuckerfrost') && M.stationFrei(moos, 7) && !M.stationFertig(moos, 7));
spiele(einzel(7));
assert.ok(M.stationFortschritt(moos).abgeschlossen && F.planetOffen('zuckerfrost'));
console.log('✓ Einzelmissionen 1–7, Boss, Held und Evolution, Wiederholung, Niederlage');

const lauf = spiele(expedition);
assert.match(abrechnungHtml(lauf.dnaLauf.abrechnung), /Expeditionsbonus/);
assert.equal(banner.filter(t => t.includes('+50 DNA') && t.includes('+5 Kristalle')).length, 1);
lauf.restart();
assert.ok(lauf.sim.ablauf && !lauf.sim.startWahl);
spiele({ ...expedition, planet: 'zuckerfrost' });
assert.ok(M.planetStationen('zuckerfrost').every(s => M.stationFertig('zuckerfrost', s.nr)));
assert.ok(F.planetOffen('glutklumpen'));
F.aendereFreischalt(d => { d.kristalle = F.FREI_GRENZEN.kristalle[1] - 1; });
F.bucheKristalle(NaN);
assert.equal(F.lobbyWerte().kristalle, F.FREI_GRENZEN.kristalle[1] - 1);
F.bucheKristalle(M.EXPEDITION_BONUS.kristalle);
assert.equal(F.ladeFreischalt().kristalle, F.FREI_GRENZEN.kristalle[1]);
assert.equal(D.verbucheDna({ id: 'alt', planet: moos }, { expedition: { n: 1, dna: 50 } }, 'abbruch')?.verdient, 0);
console.log('✓ Expedition, Schlussschwarm, Boss, Bonus je Lauf einmal, HUD, Neustart und GM-Fallback');
