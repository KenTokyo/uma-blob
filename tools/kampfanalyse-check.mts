/** Prüft die Kampfanalyse (src/game/kampfanalyse.ts) und ihre GM-Seite (src/ui/gmkampf.ts), kopflos in Node:
 *  - echte Läufe ohne Bild füttern den Sammler: Schaden je Quelle = was die Sim zählt (`sim.damage`) = Gesamtschaden = Summe des DPS-Verlaufs;
 *    erlittener Schaden je Gegner = Gesamt = alle 'hurt'/'poison'/'bleed' zusammen, und jeder Punkt hat einen Urheber; Abschnitte ergeben die Dauer;
 *    besiegte = `sim.kills`; Spitze und Schnitt passen; gleicher Seed = gleiche Auswertung
 *  - ein verlorener Lauf (schwacher Blob) hat eine Todesursache mit Gegnerart; ein gewonnener keine
 *  - Speicher `ab.kampf.v1`: nur die letzten 10, neuester vorn; kaputte Daten (kein JSON, falsche Typen, NaN, Riesenzahlen, Fremdes) ohne Absturz,
 *    bereinigt und gleich sauber zurückgeschrieben; ein abgebrochener Lauf wird ab 3 s gespeichert
 *  - der Haken in game.ts (eine Zeile vor dem Abarbeiten der Ereignisse), die Kachel in gm.ts, das Öffnen in hud.ts
 *  - die Seite auf der kleinen DOM-Nachbildung (tools/minidom.mts): baut sich, Reiter, die Auswahlliste „Lauf“ (Einträge mit Farbpunkt und
 *    Kurzwerten, neuester vorgewählt, Wahl zeigt dessen Zahlen, Esc / Tipp daneben schließt ohne Wahl, Speicher bleibt), Verlauf und Balken,
 *    Löschen mit Rückfrage; Schnelltest: Anzahl und Seed als Regler (Plus/Minus, Halten, Eintippen mit Grenze und Hinweis, Doppeltipp = Werk,
 *    Pfeiltasten, Schnellwahl, Zufall, Enter startet), Planet als Auswahlliste, gesperrt solange es rechnet, in Häppchen bis zum Ergebnis,
 *    „Einzelner Kampf“ als Auswahlliste, Abbrechen, Esc / Zurück, nach dem Schließen bleibt nichts zurück (auch kein Fenster-Zuhörer, keine Liste)
 *  - gmkampf.css: Klammern, jede gk-Klasse gestylt und benutzt. */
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
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const dom = installDom({ fine: true, storage: true });
const { clock, store } = dom;
// die Zuhörer des Fensters (Loslassen eines gehaltenen Knopfs): hier mitgeschrieben, damit die Prüfung loslassen kann
const winOn = new Map<string, ((ev: unknown) => void)[]>();
{
  const w = (globalThis as Record<string, unknown>).window as { addEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void; removeEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void };
  const add = w.addEventListener, rem = w.removeEventListener;
  w.addEventListener = (t, f, o) => { winOn.set(t, [...(winOn.get(t) ?? []), f]); add(t, f, o); };
  w.removeEventListener = (t, f, o) => { winOn.set(t, (winOn.get(t) ?? []).filter((x) => x !== f)); rem(t, f, o); };
}
const winFire = (t: string, ev: FakeEvent) => { for (const f of [...(winOn.get(t) ?? [])]) f(ev); };

const K = await import('../src/game/kampfanalyse.ts');
const { Sim } = await import('../src/game/sim.ts');
type Lauf = import('../src/game/kampfanalyse.ts').KampfLauf;

// ---------------------------------------------------------------- echte Läufe füttern den Sammler
interface Probe { l: Lauf; sim: InstanceType<typeof Sim>; hurt: number; unknown: number }
function lauf(seed: number, o: { hilfe?: boolean; schwach?: boolean } = {}): Probe {
  const sim = new Sim(seed);
  if (o.schwach) for (const b of sim.blobs) { b.max = 40; b.hp = 40; }
  const s = new K.Sammler(false);
  s.vorgabe(seed);
  let hurt = 0, unknown = 0;
  while (!sim.over && sim.time < 600) {
    sim.step(1 / 60);
    for (const ev of sim.events) {
      if (ev.e === 'hurt' || ev.e === 'poison' || ev.e === 'bleed') hurt += ev.amount;
      if (ev.e === 'hurt' && !ev.by) unknown += ev.amount;
    }
    s.feed(sim, sim.events);
    sim.events.length = 0;
    if (sim.pending > 0 && !sim.over) sim.choose(sim.offers()[0]);
    if (o.hilfe && !sim.over) {
      if (sim.main.hp / sim.main.max < 0.5) sim.heal();
      if (sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    }
  }
  if (!sim.over) s.abbrechen();
  return { l: s.letzteFertig!, sim, hurt, unknown };
}

const runs: Probe[] = [];
for (const [seed, hilfe] of [[7, false], [11, false], [3, true], [21, true], [42, false]] as const) runs.push(lauf(seed, { hilfe }));
const sumQ = (l: Lauf) => Object.values(l.schaden).reduce((n, s) => n + (s?.sum ?? 0), 0);
for (const { l, sim, hurt, unknown } of runs) {
  const tag = `Seed ${l.seed ?? '?'}`;
  ok(!!l && l.ende === (sim.over === 'win' ? 'sieg' : sim.over === 'lose' ? 'niederlage' : 'abbruch'), `${tag}: Lauf beendet (${l?.ende}, ${l?.dauer} s, Ø ${l?.schnitt} DPS, Spitze ${l?.spitze})`);
  const simSum = Object.values(sim.damage).reduce((n, v) => n + (v ?? 0), 0);
  const perSrc = K.QUELLEN.every((q) => near(l.schaden[q]?.sum ?? 0, sim.damage[q] ?? 0, 0.06));
  ok(perSrc, `${tag}: Schaden je Quelle = sim.damage (${K.QUELLEN.map((q) => `${q} ${l.schaden[q]?.sum ?? 0}`).join(', ')})`);
  ok(near(sumQ(l), l.gesamt, 0.5) && near(l.gesamt, simSum, 0.5), `${tag}: Schaden je Quelle ergibt den Gesamtschaden (${sumQ(l).toFixed(1)} = ${l.gesamt} = Sim ${simSum.toFixed(1)})`);
  const dpsSum = l.dps.reduce((a, b) => a + b, 0);
  ok(near(dpsSum, l.gesamt, l.dps.length * 0.05 + 0.5), `${tag}: DPS-Verlauf ergibt den Gesamtschaden (${dpsSum.toFixed(1)}, ${l.dps.length} Sekunden)`);
  ok(l.spitze === Math.max(0, ...l.dps) && near(l.schnitt, l.gesamt / Math.max(1, l.dauer), 0.06), `${tag}: Spitze und Schnitt stimmen`);
  const erl = l.erlitten.reduce((n, e) => n + e.sum, 0);
  ok(near(erl, l.erlittenGesamt, 0.5) && near(l.erlittenGesamt, hurt, 0.5), `${tag}: erlitten je Gegner = gesamt = alle Treffer (${erl.toFixed(1)} / ${l.erlittenGesamt} / ${hurt})`);
  ok(unknown === 0 && !l.erlitten.some((e) => e.key === 'x'), `${tag}: jeder erlittene Punkt hat einen Urheber (${l.erlitten.map((e) => e.name || e.sp).join(', ')})`);
  const ab = l.abschnitte.reduce((n, a) => n + a.dauer, 0);
  ok(l.abschnitte.length >= 2 && near(ab, l.dauer, 0.1 * l.abschnitte.length + 0.2) && l.abschnitte[0].start === 0, `${tag}: Abschnitte ergeben die Dauer (${l.abschnitte.map((a) => `${a.name} ${a.dauer}`).join(' · ')})`);
  ok(l.besiegt === sim.kills && Object.values(l.kills).reduce((n, k) => n + (k ?? 0), 0) === sim.kills, `${tag}: besiegt = sim.kills (${l.besiegt})`);
  ok(l.ende !== 'sieg' || l.tod === null, `${tag}: Sieg ohne Todesursache`);
}
const again = lauf(11);
const strip = (l: Lauf) => JSON.stringify({ ...l, id: '', at: 0 });
ok(strip(again.l) === strip(runs[1].l), 'gleicher Seed, gleiche Auswertung');

const lost = [5, 6, 8].map((s) => lauf(s, { schwach: true }));
for (const { l } of lost) {
  // Gespräch 10: with the hero's primary the weak blob may get as far as the boss – then the cause names it (no species)
  ok(l.ende === 'niederlage' && !!l.tod && (!!l.tod.sp || !!l.tod.name) && l.tod.menge > 0 && l.tod.art !== 'unbekannt', `verloren (Seed ${l.seed}): Todesursache „${K.todText(l.tod)}“ bei ${l.tod?.zeit} s`);
}

// ---------------------------------------------------------------- Schnelltest in Häppchen
{
  const st = new K.Schnelltest({ n: 3, seed: 7, hilfe: false });
  let calls = 0;
  while (!st.schritt(2) && calls < 10000) calls++;
  ok(st.fertig && st.laeufe.length === 3 && calls > 3, `Schnelltest: 3 Kämpfe in ${calls + 1} Häppchen`);
  ok(strip(st.laeufe[0]).replace(/"test":true/, '"test":false') === strip(runs[0].l), 'Schnelltest-Kampf mit Seed 7 = derselbe Lauf wie oben');
  const e = st.ergebnis();
  ok(e.n === 3 && e.quote >= 0 && e.quote <= 1 && e.dauer > 0 && e.dps > 0, `Schnittwerte: Siegquote ${Math.round(e.quote * 100)} %, Ø ${e.dauer} s, Ø ${e.dps} DPS`);
  const big = new K.Schnelltest({ n: 999, seed: 1, hilfe: false });
  ok(big.n === K.TEST_MAX && new K.Schnelltest({ n: 0, seed: Number.NaN, hilfe: false }).n === 1, 'Anzahl wird auf 1–50 begrenzt');
  big.schritt(1); big.stopp();
  ok(big.schritt(5) && big.fertig, 'Abbrechen beendet den Schnelltest');
  const f = K.fasse(lost.map((x) => x.l));
  ok(!!f.tod && f.tod.n >= 1 && f.quote === 0, `häufigste Todesursache: ${f.tod?.text} (${f.tod?.n}×)`);
}

// ---------------------------------------------------------------- Speicher
{
  K.loescheLaeufe();
  ok(K.ladeLaeufe().length === 0, 'leerer Speicher: keine Läufe');
  for (let i = 0; i < 12; i++) K.speichereLauf({ ...runs[i % runs.length].l, id: `l${i}`, at: 1000 + i });
  const list = K.ladeLaeufe();
  ok(list.length === K.KAMPF_MAX && list[0].id === 'l11' && list[9].id === 'l2', `nur die letzten ${K.KAMPF_MAX}, neuester vorn`);
  const roundtrip = list.find((l) => l.id === 'l10')!;
  ok(strip(roundtrip) === strip({ ...runs[0].l, id: 'l10', at: 1010 }), 'ein gespeicherter Lauf kommt unverändert zurück');

  const rubbish: [string, string][] = [
    ['kein JSON', '{oops'], ['null', 'null'], ['eine Zahl', '42'], ['ein Objekt', '{"a":1}'],
    ['Unsinn in der Liste', JSON.stringify([1, 'x', null, [], { ende: 'sieg' }, { ende: 'gewonnen', dauer: 5 }])],
    ['falsche Typen und NaN', JSON.stringify([{ ...runs[0].l, id: 'a', ende: 'sieg', dauer: 1e99, dps: ['x', -5, 1e300, null], schaden: { tackle: { sum: 'viel', n: -3 }, laser: { sum: 5 } }, erlitten: [{ key: 7, sp: 'drache', sum: 1e12 }, 'x'], tod: { art: 'magie', sp: 'zwick', menge: -4 }, kills: { zwick: 2.6, drache: 4 }, namen: ['<b>', 5], abschnitte: [{ art: 'drache', name: 3, dauer: 'lang' }] }])],
    ['doppelte Ids', JSON.stringify([{ ...runs[0].l, id: 'd' }, { ...runs[1].l, id: 'd' }])],
  ];
  for (const [what, raw] of rubbish) {
    store.set(K.KAMPF_KEY, raw);
    let got: Lauf[] = [], threw = false;
    try { got = K.ladeLaeufe(); } catch (e) { threw = true; console.error(e); }
    const back = store.get(K.KAMPF_KEY) ?? '';
    let clean = false;
    try { const arr = JSON.parse(back) as unknown[]; clean = Array.isArray(arr) && arr.length === got.length && arr.every((x) => strip(K.cleanLauf(x)!) === strip(x as Lauf)); } catch { clean = false; }
    ok(!threw && clean && got.every((l) => Number.isFinite(l.dauer) && l.dps.every(Number.isFinite)), `kaputte Daten (${what}): kein Absturz, ${got.length} Lauf/Läufe übrig, sauber zurückgeschrieben`);
  }
  store.set(K.KAMPF_KEY, rubbish[5][1]);
  const fixed = K.ladeLaeufe()[0];
  ok(!!fixed && fixed.dauer === 1e5 && fixed.dps.length === 4 && fixed.dps[0] === 0 && fixed.dps[1] === 0 && !('laser' in fixed.schaden) && fixed.schaden.tackle?.sum === 0
    && fixed.erlitten.length === 1 && fixed.erlitten[0].sp === null && fixed.tod === null && fixed.kills.zwick === 3 && !('drache' in fixed.kills)
    && fixed.abschnitte[0].art === 'stufe' && fixed.namen.length === 1, 'falsche Werte werden begrenzt, Fremdes fällt weg');

  // der Sammler des Spiels speichert selbst: Sieg/Niederlage sofort, ein abgebrochener Lauf ab 3 s, wenn eine neue Sim kommt
  K.loescheLaeufe();
  const s = new K.Sammler(true);
  const a = new Sim(4);
  for (let i = 0; i < 60 * 5; i++) { a.step(1 / 60); s.feed(a, a.events); a.events.length = 0; }
  const b = new Sim(9);
  b.step(1 / 60); s.feed(b, b.events); b.events.length = 0;
  const saved = K.ladeLaeufe();
  ok(saved.length === 1 && saved[0].ende === 'abbruch' && near(saved[0].dauer, 5, 0.1), `ein unterbrochener Lauf (5 s) wird als „abgebrochen“ gespeichert`);
  const c = new Sim(10);
  s.feed(c, []);
  ok(K.ladeLaeufe().length === 1, 'ein Lauf unter 3 s wird nicht gespeichert');
  ok(s.jetzt()?.ende === 'laeuft', 'der laufende Lauf ist als „läuft“ lesbar');
  for (const b of c.blobs) { b.max = 30; b.hp = 30; }
  while (!c.over && c.time < 600) { c.step(1 / 60); s.feed(c, c.events); c.events.length = 0; if (c.pending > 0 && !c.encore) { const of = c.offers()[0]; c.choose(of); } }
  const after = K.ladeLaeufe();
  ok(after.length === 2 && after.some((l) => l.ende === 'niederlage') && s.jetzt() === null, 'eine Niederlage wird sofort gespeichert');
}

// ---------------------------------------------------------------- Haken, Kachel, HUD
{
  const game = read('src/game/game.ts');
  ok(/sim\.step\(STEP\);\s*\n\s*kampf\.feed\(sim, sim\.events\);\s*\n(?:[^\n]*\n){0,3}?\s*for \(const ev of sim\.events\.splice\(0\)\)/.test(game) && (game.match(/kampf\./g) ?? []).length === 1, 'game.ts: ein Haken, vor dem Abarbeiten der Ereignisse');
  const hud = read('src/ui/hud.ts');
  ok(/kampf: \(\) => this\.gmKampf\(\)/.test(hud) && /mountGmKampf\(o, /.test(hud) && /'gm gm-kampf'/.test(hud) && /gmKampf\(\) \{\s*\n[^\n]*\n\s*o\.dataset\.fromLobby = 'gm';/.test(hud), 'hud.ts: der GM-Bereich öffnet die Seite, „Zurück“ führt in den Bereich');
  const { mountGmArea } = await import('../src/ui/gm.ts');
  const area = new FakeEl('div');
  dom.body.appendChild(area);
  let opened = 0;
  const audio0 = { play() {} };
  const fx0 = new Proxy({}, { get: () => () => {} });
  const stopArea = mountGmArea(area as unknown as HTMLElement, { audio: audio0 as never, fx: fx0 as never, back() {}, monster() {}, encounters() {}, character() {}, kampf: () => { opened++; }, logout() {} } as never);
  const tile = area.querySelector('[data-gm="kampf"]');
  tile?.click();
  ok(!!tile && opened === 1 && /Kampfanalyse/.test(tile.textContent), 'gm.ts: Kachel „Kampfanalyse“ öffnet die Seite');
  stopArea();
  area.remove();
}

// ---------------------------------------------------------------- die Seite
{
  K.loescheLaeufe();
  for (let i = 0; i < 3; i++) K.speichereLauf({ ...runs[i].l, id: `p${i}`, at: Date.UTC(2026, 11, 15, 20, i) });
  K.speichereLauf({ ...lost[0].l, id: 'p-lost', at: Date.UTC(2026, 11, 15, 21, 0) });
  const { mountGmKampf } = await import('../src/ui/gmkampf.ts');
  const played: string[] = [];
  const audio = { play(n: string) { played.push(n); } };
  const fx = new Proxy({}, { get: () => () => {} });
  const root = new FakeEl('div');
  root.className = 'overlay gm gm-kampf';
  dom.body.appendChild(root);
  let backs = 0, stop: () => void = () => {}, built = true;
  const winKeys = dom.windowListeners('keydown');
  try { stop = mountGmKampf(root as unknown as HTMLElement, { audio: audio as never, fx: fx as never, back: () => { backs++; } }); } catch (e) { built = false; console.error(e); }
  ok(built, 'die Seite baut sich ohne Fehler');
  const q = (sel: string) => root.querySelector(sel);
  const de = (n: number, d = 1) => n.toLocaleString('de-DE', { maximumFractionDigits: d });
  const mmss = (sec: number) => { const t = Math.max(0, Math.round(sec)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  // ---- die gemeinsamen Bauteile (src/ui/gmregler.ts): Liste mit Knopf [data-al-knopf], offenes Blatt .al-lage; Regler [data-rg…]
  const knopf = (key: string) => q(`[data-al-knopf="${key}"]`);
  const lage = () => q('.al-lage');
  const openList = (key: string) => { knopf(key)!.click(); return lage(); };
  const choose = (key: string, v: string) => { openList(key); q(`.al-lage .al-ein[data-v="${v}"]`)!.click(); };
  const feld = (key: string) => { const e = q(`[data-rg-feld="${key}"]`); return e ? (e.value || e.getAttribute('value') || '') : ''; };
  const typeNum = (key: string, v: string) => { const e = q(`[data-rg-feld="${key}"]`)!; e.value = v; e.dispatchEvent(new FakeEvent('change')); };
  const hold = (key: string, d: 1 | -1, ms = 0) => {
    q(`[data-rg-pm="${key}"][data-rg-d="${d}"]`)!.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
    if (ms) clock.tick(ms);
    winFire('pointerup', new FakeEvent('pointerup', { pointerId: 1 }));
  };
  let tapT = 50_000;
  const doubleTap = (key: string) => {
    tapT += 5000;
    for (const t of [tapT, tapT + 200]) {
      q(`[data-rg-bahn="${key}"]`)!.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 8, button: 0, pointerType: 'touch', clientX: 90, clientY: 300, timeStamp: t }));
      winFire('pointerup', new FakeEvent('pointerup', { pointerId: 8, clientX: 90, clientY: 300, timeStamp: t + 60 }));
    }
  };
  const runsShown = () => root.querySelectorAll('.gk-run').length;
  const toast = () => q('[data-toast]')?.textContent ?? '';

  // ---- Reiter „Letzte Läufe“: die Auswahlliste „Lauf“
  const laufOpts = () => root.querySelectorAll('[data-al="lauf"] .al-vorrat .al-ein');
  ok(laufOpts().length === 4 && /Kampfanalyse/.test(q('#gk-title')?.textContent ?? ''), `Reiter „Letzte Läufe“: Auswahlliste mit ${laufOpts().length} Läufen`);
  ok(laufOpts()[0]?.dataset.v === 'p-lost' && laufOpts().map((o) => o.dataset.v).join() === 'p-lost,p2,p1,p0', 'neuester Lauf oben in der Liste');
  ok(runsShown() === 1 && q('.gk-run.open')?.dataset.lauf === 'p-lost' && q('.gk-run .gk-end')?.textContent === 'Niederlage' && (knopf('lauf')?.textContent ?? '').includes('Niederlage'),
    'der neueste Lauf ist vorgewählt: seine Auswertung mit Ergebnis-Marke, der Knopf nennt ihn');
  const det = () => q('.gk-run.open .gk-detail');
  ok(!!det() && !!q('.gk-run.open svg.gk-svg path.gk-g-area') && root.querySelectorAll('.gk-run.open .gk-bar').length >= 4, 'Auswertung: Verlauf und Balken');
  const txt = det()?.textContent ?? '';
  ok(/Schaden je Fähigkeit/.test(txt) && /Erlittener Schaden je Gegner/.test(txt) && /Todesursache/.test(txt) && /Dauer je Abschnitt/.test(txt) && txt.includes(K.todText(lost[0].l.tod)), `Auswertung zeigt alles, Todesursache „${K.todText(lost[0].l.tod)}“`);
  const vorher = store.get(K.KAMPF_KEY);
  const sheet = openList('lauf');
  const opts = sheet?.querySelectorAll('.al-ein') ?? [];
  ok(!!sheet && opts.length === 4 && opts.every((o) => !!o.querySelector('.al-punkt') && (o.querySelector('.al-bild')?.getAttribute('style') ?? '').includes('--f:') && /DPS/.test(o.querySelector('small')?.textContent ?? ''))
    && sheet.querySelector('.al-ein.sel')?.dataset.v === 'p-lost' && /Niederlage/.test(sheet.querySelector('.al-ein.sel small')?.textContent ?? ''),
    'die Liste: Farbpunkt je Ergebnis, Kurzwerte (Ergebnis, Dauer, DPS), der gewählte markiert');
  q('.al-lage .al-ein[data-v="p0"]')!.click();
  const p0 = runs[0].l;
  const stats = [...root.querySelectorAll('.gk-run.open .gk-stat')].map((x) => x.textContent.replace(/\s+/g, ' ').trim());
  ok(!lage() && q('.gk-run.open')?.dataset.lauf === 'p0' && runsShown() === 1, 'Lauf p0 gewählt: die Liste ist zu, seine Karte offen');
  ok(stats.includes(`Dauer${mmss(p0.dauer)}`) && stats.includes(`Ø DPS${de(p0.schnitt)}`) && stats.includes(`Seed${p0.seed}`) && stats.includes(`Besiegt${p0.besiegt}`),
    `… und seine Zahlen (Dauer ${mmss(p0.dauer)}, Ø ${de(p0.schnitt)} DPS, Seed ${p0.seed}, ${p0.besiegt} besiegt)`);
  ok((knopf('lauf')?.textContent ?? '').includes(K.ENDE_TEXT[p0.ende]) && store.get(K.KAMPF_KEY) === vorher, 'Knopf zeigt den gewählten Lauf, der Speicher bleibt unverändert');
  // Esc in der offenen Liste: zu, ohne Wahl, die Seite bleibt
  openList('lauf');
  q('.al-lage .al-ein')!.dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
  ok(!lage() && backs === 0 && q('.gk-run.open')?.dataset.lauf === 'p0', 'Esc schließt die Liste (nicht die Seite), nichts gewählt');
  // ein Tipp daneben (der Schleier): zu, ohne Wahl, die Seite bleibt
  openList('lauf');
  q('.al-lage .al-schleier')!.click();
  ok(!lage() && backs === 0 && q('.gk-run.open')?.dataset.lauf === 'p0', 'ein Tipp daneben schließt die Liste, nichts gewählt');
  // Pfeil runter + Enter wählt den nächsten
  openList('lauf');
  q('.al-lage .al-ein.cur')!.dispatchEvent(new FakeEvent('keydown', { key: 'ArrowUp' }));
  q('.al-lage .al-ein.cur')!.dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }));
  ok(!lage() && q('.gk-run.open')?.dataset.lauf === 'p1', 'Tastatur: Pfeil und Enter wählen den Lauf darüber');
  ok(store.get(K.KAMPF_KEY) === vorher, 'Wählen ändert den Speicher nicht');
  choose('lauf', 'p-lost');
  ok(q('.gk-run.open')?.dataset.lauf === 'p-lost' && (det()?.textContent ?? '').includes(K.todText(lost[0].l.tod)), 'zurück zum verlorenen Lauf: seine Todesursache');
  q('[data-act="ask"]')!.click();
  ok(!!q('.gb-ask') && K.ladeLaeufe().length === 4, 'Löschen fragt erst');
  // Esc in der Seite: zuerst schließt die Frage (das Fenster sieht es danach als erledigt)
  q('.gb-ask')!.dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
  ok(backs === 0 && !q('.gb-ask'), 'Esc bei offener Frage schließt erst die Frage');
  q('[data-act="ask"]')!.click();
  q('[data-act="clear"]')!.click();
  ok(K.ladeLaeufe().length === 0 && runsShown() === 0 && !!q('.gk-empty') && !knopf('lauf'), 'nach „Ja, löschen“ ist alles leer (auch keine Liste)');

  // ---- Schnelltest
  q('[data-act="tab"][data-v="test"]')!.click();
  ok(!!q('[data-act="start"]') && q('.gb-tab.sel')?.getAttribute('data-v') === 'test', 'Reiter „Schnelltest“');
  ok(!!q('[data-rg="n"] [data-rg-bahn="n"][role="slider"]') && q('[data-rg-bahn="n"]')?.getAttribute('aria-valuemax') === String(K.TEST_MAX) && q('[data-rg-bahn="n"]')?.getAttribute('aria-valuemin') === '1' && !!q('[data-rg="n"] .rg-werk'),
    `Anzahl ist ein Regler 1–${K.TEST_MAX} mit Werk-Marke`);
  ok(!!q('[data-rg="seed"] .rg-werk') && q('[data-rg-bahn="seed"]')?.getAttribute('aria-valuemax') === '999999999' && q('[data-rg-bahn="seed"]')?.getAttribute('aria-valuemin') === '0', 'Start-Seed ist ein Regler 0–999 999 999 mit Werk-Marke');
  q('[data-act="nset"][data-v="5"]')!.click();
  ok(feld('n') === '5' && q('[data-act="nset"].sel')?.dataset.v === '5', 'Schnellwahl 5: Regler zeigt 5');
  hold('n', 1);
  ok(feld('n') === '6', 'Plus: 6');
  hold('n', -1);
  ok(feld('n') === '5', 'Minus: wieder 5');
  hold('n', 1, 420 + 90 * 3);
  ok(feld('n') === '9', `Plus halten wiederholt (${feld('n')})`);
  q('[data-rg-bahn="n"]')!.dispatchEvent(new FakeEvent('keydown', { key: 'Home' }));
  ok(feld('n') === '1' && !!q('[data-rg-pm="n"][data-rg-d="-1"]')?.hasAttribute('disabled'), 'Pos1: 1, Minus gesperrt');
  typeNum('n', '80');
  ok(feld('n') === String(K.TEST_MAX) && /Höchstens 50/.test(toast()), `eingetippt 80: auf ${K.TEST_MAX} gesetzt, mit Hinweis („${toast()}“)`);
  typeNum('n', '0');
  ok(feld('n') === '1' && /Mindestens 1/.test(toast()), 'eingetippt 0: auf 1 gesetzt, mit Hinweis');
  doubleTap('n');
  ok(feld('n') === '10' && /Werk/.test(toast()), 'Doppeltipp: zurück auf Werk 10');
  q('[data-act="nset"][data-v="5"]')!.click();
  q('[data-act="hilfe"]')!.click();
  ok(q('[data-act="hilfe"]')?.getAttribute('aria-pressed') === 'true' && feld('n') === '5', 'Schalter „Mit Heilen und Teilen“, Anzahl bleibt');
  typeNum('seed', '1,9e');
  ok(feld('seed') === '2', `Seed „1,9e“: Zahl gelesen, auf Ganze gerundet (${feld('seed')})`);
  typeNum('seed', 'abc');
  ok(feld('seed') === '2' && /keine Zahl/.test(toast()), 'Seed „abc“: keine Zahl, bleibt 2 (Hinweis)');
  typeNum('seed', '12345678901');
  ok(feld('seed') === '999999999' && /Höchstens/.test(toast()), 'Seed zu groß: auf 999999999 gesetzt, mit Hinweis');
  doubleTap('seed');
  ok(feld('seed') === '1', 'Seed Doppeltipp: Werk 1');
  q('[data-act="zufall"]')!.click();
  const zf = Number(feld('seed'));
  ok(zf >= 1 && zf <= 999_999, `„Zufall“ setzt einen Seed (${zf})`);
  // Planet als Liste
  const ps = openList('planet');
  const { PLANETS } = await import('../src/ui/lobbydata.ts');
  const eintraege = Array.from(ps?.querySelectorAll('.al-ein') ?? []);
  ok(PLANETS.length === 15 && eintraege.length === PLANETS.length && ps?.querySelector('.al-ein.sel')?.dataset.v === 'moosmond'
    && eintraege.every((el, i) => el.dataset.v === PLANETS[i].id && el.querySelectorAll('.al-punkt').length === 1
      && el.querySelectorAll('small').length === 1 && el.querySelector('small')?.textContent === PLANETS[i].sub),
    'Planet: alle 15 Planeten in Lobby-Reihenfolge mit Farbpunkt und Untertitel, Moosmond gewählt');
  q('.al-lage .al-ein[data-v="glutklumpen"]')!.click();
  ok(!lage() && (knopf('planet')?.textContent ?? '').includes('Glutklumpen'), 'Planet Glutklumpen gewählt');
  choose('planet', 'moosmond');
  ok((knopf('planet')?.textContent ?? '').includes('Moosmond'), 'zurück auf Moosmond');
  // Enter im Seed-Feld übernimmt die Zahl und startet
  const sf = q('[data-rg-feld="seed"]')!;
  sf.value = '3';
  sf.dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }));
  ok(!!q('[data-progress]') && !!q('[data-act="stop"]'), 'Enter im Seed-Feld startet: Fortschritt und „Abbrechen“');
  ok(!!knopf('planet')?.hasAttribute('disabled') && !!q('[data-rg-feld="n"]')?.hasAttribute('disabled') && !!q('[data-rg="seed"].aus'), 'während es rechnet: Planet-Liste und Regler gesperrt');
  hold('n', 1);
  ok(feld('n') === '5', 'gesperrter Regler ändert nichts');
  let frames = 0;
  while (q('[data-progress]') && frames < 5000) { clock.tick(16); frames++; }
  const result = q('.gk-result');
  ok(!!result && /Siegquote/.test(result.textContent) && /Häufigste Todesursache/.test(result.textContent), `Ergebnis nach ${frames} Bildern: Siegquote, Todesursache`);
  ok(/Seed 3–7/.test(result?.textContent ?? '') && /mit Hilfe/.test(result?.textContent ?? '') && /Moosmond/.test(result?.textContent ?? ''), 'Ergebnis nennt Seeds, Planet und Hilfe');
  const kOpts = root.querySelectorAll('[data-al="kampf"] .al-vorrat .al-ein');
  ok(kOpts.length === 6 && kOpts[0].dataset.v === '' && kOpts[0].classList.contains('sel') && runsShown() === 0 && kOpts.slice(1).every((o) => /DPS/.test(o.textContent)), 'Liste „Einzelner Kampf“: „Nur das Ergebnis“ + 5 Kämpfe, keiner offen');
  const second = kOpts[2].dataset.v!;
  choose('kampf', second);
  ok(q('.gk-run.open')?.dataset.lauf === second && !!q('.gk-run.open .gk-detail svg') && /Seed 4/.test(q('.gk-run.open .gk-kopf')?.textContent ?? ''), 'ein Schnelltest-Kampf (Seed 4) öffnet dieselbe Auswertung');
  choose('kampf', '');
  ok(runsShown() === 0 && !!q('.gk-result'), '„Nur das Ergebnis“ schließt ihn wieder');
  ok(K.ladeLaeufe().length === 0, 'Schnelltests landen nicht unter „Letzte Läufe“');
  // abbrechen
  q('[data-act="nset"][data-v="50"]')!.click();
  typeNum('seed', '100');
  q('[data-act="start"]')!.click();
  clock.tick(16); clock.tick(16);
  q('[data-act="stop"]')!.click();
  clock.tick(16); clock.tick(16);
  ok(!q('[data-progress]') && /Abgebrochen/.test(toast()), 'Abbrechen hält den Schnelltest an');

  // Zurück (eine offene Liste schließt mit der Seite)
  openList('planet');
  dom.press('Escape');
  ok(backs === 1, 'Esc führt zurück in den GM-Bereich');
  stop();
  clock.tick(10000);
  ok(clock.pending === 0 && dom.windowListeners('keydown') === winKeys && dom.windowListeners('pointerup') === 0 && dom.windowListeners('resize') === 0 && !lage(), 'nach dem Schließen läuft und lauscht nichts mehr, keine Liste offen');
  ok(played.length > 5, `Klänge aus vorhandenen Namen (${[...new Set(played)].join(', ')})`);

  // während ein Schnelltest läuft geschlossen: nichts läuft weiter
  const root2 = new FakeEl('div');
  dom.body.appendChild(root2);
  const stop2 = mountGmKampf(root2 as unknown as HTMLElement, { audio: audio as never, fx: fx as never, back: () => {} });
  root2.querySelector('[data-act="tab"][data-v="test"]')?.click();
  root2.querySelector('[data-act="start"]')!.click();
  clock.tick(16);
  stop2();
  clock.tick(10000);
  ok(clock.pending === 0, 'mitten im Schnelltest geschlossen: nichts rechnet weiter');
}

// ---------------------------------------------------------------- CSS
{
  const css = read('src/ui/gmkampf.css');
  const ts = read('src/ui/gmkampf.ts');
  const open = (css.match(/\{/g) ?? []).length, close = (css.match(/\}/g) ?? []).length;
  ok(open === close, `gmkampf.css: Klammern stimmen (${open})`);
  const inCss = new Set(css.match(/\.gk-[a-z0-9-]+/g)?.map((c) => c.slice(1)));
  const inTs = new Set([...ts.matchAll(/class="([^"$]*)/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith('gk-')));
  for (const m of ts.matchAll(/'(gk-[a-z0-9-]+)'/g)) inTs.add(m[1]);
  const unstyled = [...inTs].filter((c) => !inCss.has(c));
  const unused = [...inCss].filter((c) => !inTs.has(c) && !ts.includes(c));
  ok(!unstyled.length, `jede gk-Klasse der Seite ist gestylt${unstyled.length ? ` (fehlt: ${unstyled.join(', ')})` : ''}`);
  ok(!unused.length, `jede gk-Klasse im CSS wird benutzt${unused.length ? ` (übrig: ${unused.join(', ')})` : ''}`);
  ok(!/@keyframes|infinite/.test(css), 'keine eigenen Schleifen');
}

console.log(bad ? `\n${bad} von ${good + bad} Prüfung(en) fehlgeschlagen` : `\nKampfanalyse: alles in Ordnung (${good}/${good})`);
process.exit(bad ? 1 : 0);
