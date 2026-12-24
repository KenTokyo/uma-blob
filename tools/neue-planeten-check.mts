/** Gespräch 12 – Lobby, Werksplan und vier echte Läufe je neuem Planeten, ohne Browser. */
import { PLANETS } from '../src/ui/lobbydata.ts';
import { helpBlob } from '../src/game/blobprofile.ts';
import { Sim } from '../src/game/sim.ts';

// Sollwerte aus docs/aufgaben/gespraech-12.md, unabhängig von der Lobby-Reihenfolge.
const welten = [
  [6, 'ewigschein', 'Ewigschein', 'Ewiger Tag und ewige Nacht', 'eis'],
  [7, 'eisvii', 'Eis-VII-Mond', 'Hochdruckeis unter ewiger Kruste', 'eis'],
  [8, 'quasarnarbe', 'Quasarnarbe', 'Glühende Narbe im Sternenstaub', 'lava'],
  [9, 'pulsartakt', 'Pulsartakt', 'Im Takt des Pulsars', 'kristall'],
  [10, 'eisenregen', 'Eisenregen', 'Eisendampf und Metallsturm', 'lava'],
  [11, 'glaswind', 'Glaswind', 'Seitenwind aus scharfen Splittern', 'gas'],
  [12, 'methanmond', 'Methanmond', 'Methanseen und Regen aus Gas', 'moos'],
  [13, 'diamantschauer', 'Diamantschauer', 'Diamanten tief im Inneren', 'kristall'],
  [14, 'eisfontaenen', 'Eisfontänen', 'Geysire aus Wasserdampf und Eis', 'eis'],
  [15, 'sturmzonen', 'Sturmzonen', 'Wandernde Stürme über Morgen und Abend', 'gas'],
] as const;

const start = performance.now();
const limit = 20 * 60;
let gut = 0, laeufe = 0, siege = 0, niederlagen = 0, bossSiege = 0;
const fehler: string[] = [];
function ok(bedingung: boolean, meldung: string) {
  if (bedingung) gut++;
  else fehler.push(meldung);
}

// Sim ruft für den normalen Planetenstart selbst shapeMap und stufenPlan auf.
function pruefePlan(sim: Sim, nr: number, id: string, label: string) {
  const { planet, gesamt, abschnitte } = sim.stufen;
  const arten = ['stufe', 'begegnung', 'stufe', 'begegnung', 'stufe', 'schwarm', 'boss'];
  const namen = abschnitte.filter(a => a.art === 'stufe').map(a => a.name);
  ok(sim.planet.id === id && planet === nr, `${label} Profil ${sim.planet.id}, Planet ${planet}`);
  ok(gesamt === 7 && abschnitte.length === 7 && abschnitte.every((a, i) => a.nr === i + 1 && a.art === arten[i])
    && namen.join('|') === 'Landung|Pilzfeld|Herz des Feldes',
    `${label} Plan (gesamt ${gesamt}) ${abschnitte.map(a => a.nr + '/' + a.art + '/' + a.name).join(', ')}`);
}

function zahlenfehler(sim: Sim): string | undefined {
  if (![sim.time, sim.xp, sim.level, sim.dna, sim.kills, sim.stufe, ...Object.values(sim.damage)].every(Number.isFinite)) return 'Spielstand';
  for (const b of sim.blobs)
    if (![b.x, b.z, b.hp, b.max, b.kx, b.kz, b.vx, b.vz].every(Number.isFinite)) return `Blob ${b.id}`;
  for (const e of sim.enemies)
    if (![e.x, e.z, e.hp, e.max, e.kx, e.kz, e.yaw, e.r].every(Number.isFinite)) return `Gegner ${e.id}`;
  for (const s of sim.shots)
    if (![s.x, s.z, s.vx, s.vz, s.dmg].every(Number.isFinite)) return 'Schuss';
  const b = sim.boss;
  if (b && ![b.x, b.z, b.t, b.phaseT, b.wandel, b.shield, b.block, b.broodT, b.healT,
    b.stats.taken, b.stats.dealt, b.strength, ...b.cds].every(Number.isFinite)) return 'Boss';
}

function spiele(nr: number, planet: string, seed: number, god = false) {
  const label = `Seed ${seed}${god ? ' unverwundbar' : ''}`;
  const gesehen: number[] = [];
  let sim: Sim | undefined;
  laeufe++;
  try {
    sim = new Sim(seed, { planet, map: planet, blob: god ? helpBlob() : undefined });
    if (god) sim.live = { god: true, rate: 1 };
    pruefePlan(sim, nr, planet, label);
    gesehen.push(sim.stufe);
    let getoetet: number | undefined, bossBesiegt = false, schritte = 0;
    // Auch bei stillstehender Sim-Uhr abbrechen.
    while (!sim.over && sim.time < limit && schritte < limit * 60) {
      sim.step(1 / 60);
      schritte++;
      for (const ev of sim.events) {
        if (ev.e === 'stufe') gesehen.push(ev.nr);
        if (ev.e === 'kill' && ev.boss && sim.stufe === 7) getoetet = ev.id;
        if (ev.e === 'bossDown' && ev.id === getoetet) bossBesiegt = true;
      }
      sim.events.length = 0;
      const ort = zahlenfehler(sim);
      if (ort) throw new Error(`NaN oder unendlicher Wert bei ${ort}, Schritt ${schritte}`);
      if (sim.over) break;
      if (sim.pending > 0 && !sim.encore) {
        const karte = sim.offers()[0];
        sim.choose(karte);
        sim.startEncore(karte.kind === 'wert' ? 'tackle' : karte.part);
      }
      if (god) {
        if (sim.main.hp < sim.main.max / 2) sim.heal();
        if (sim.enemies.filter(e => e.alive && e.aggro).length >= 3) sim.split();
      }
      if (sim.specialReady) sim.useSpecial();
    }
    const sieg = sim.over === 'win';
    ok((sieg || sim.over === 'lose') && sim.time < limit && schritte < limit * 60,
      `${label} kein rechtzeitiges Ende nach ${schritte} Schritten (Grenze ${limit} s)`);
    ok(gesehen.every((n, i) => n === i + 1) && gesehen.at(-1) === sim.stufe && sim.stufe <= 7,
      `${label} Stufenfolge fehlerhaft, Sim auf ${sim.stufe}`);
    if (god) ok(sieg, `${label} kein Sieg`);
    if (sieg) {
      siege++;
      const ganz = gesehen.length === 7 && sim.stufe === 7 && bossBesiegt && sim.boss?.state === 'tot';
      ok(ganz, `${label} Sieg ohne alle sieben Stufen oder Boss-Kill (Boss ${sim.boss?.state}, Kill ${getoetet}, bossDown ${bossBesiegt})`);
      if (god && ganz) bossSiege++;
    } else if (sim.over === 'lose') niederlagen++;
  } catch (err) {
    ok(false, `${label} ${String(err)}`);
  }
  const ausgang = sim?.over === 'win' ? 'Sieg' : sim?.over === 'lose' ? 'Niederlage' : 'Abbruch';
  return `${label} ${ausgang} ${sim?.time.toFixed(1) ?? '–'} s [${gesehen.join('→')}]`;
}

console.log('Neue Planeten · Spielzeit in Sekunden · [gesehene Stufen]');
for (const [nr, id, name, sub, kind] of welten) {
  const vorher = fehler.length;
  const treffer = PLANETS.filter(p => p.id === id);
  const p = treffer[0];
  ok(treffer.length === 1 && p.nr === nr && PLANETS.filter(q => q.nr === nr).length === 1,
    `Lobby erwartet genau einmal ${id} auf Nr. ${nr}, gefunden ${treffer.length} Einträge mit Nr. ${p?.nr}`);
  ok(p?.name === name && p.sub === sub && p.open === false && p.world?.kind === kind,
    `Lobby hat „${p?.name}“ / „${p?.sub}“, open=${p?.open}, Oberfläche ${p?.world?.kind} (erwartet ${kind})`);
  const zeilen = [7, 11, 42].map(seed => spiele(nr, id, seed));
  zeilen.push(spiele(nr, id, 5, true));
  console.log(`${fehler.length === vorher ? '✓' : '✗'} ${nr} ${name} · ${zeilen.join(' · ')}`);
  for (const meldung of fehler.slice(vorher)) console.log(`  ✗ ${id} ${meldung}`);
}

const dauer = ((performance.now() - start) / 1000).toFixed(1);
console.log(`${fehler.length ? '✗' : '✓'} ${welten.length} Planeten, ${laeufe} Läufe, ${siege} Siege, ${niederlagen} Niederlagen, unverwundbar ${bossSiege}/${welten.length} Boss-Siege auf Stufe 7 · ${gut} Prüfungen bestanden, ${fehler.length} Fehler · ${dauer} s`);
if (fehler.length) process.exitCode = 1;
