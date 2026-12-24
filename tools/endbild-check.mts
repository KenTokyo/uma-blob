/** Gespräch 7, Wunsch 2: das Ende-Bild zeigt den stärksten Treffer und die Beute des Laufs – ohne Browser geprüft.
 * 1. Stärkster Treffer (`Sim.topHit`): in ganzen Läufen (alle drei Helden) gleich dem größten Treffer-Ereignis ('hit', ohne Attrappen) mit
 *    Quelle, Heldenangriff und Krit; bei Gleichstand bleibt der erste.
 * 2. Beute (`Sim.beute`): DNA = alle DNA der Kills, EXP = alle Erfahrung des Laufs (Kills, Geheimnisse, GM-Level-up – nicht nur der Rest
 *    nach den Level-ups), Kristalle = was die Geheimnisse dem Kristallstand der Lobby geben (`secretCrystals`).
 * 3. Zurücksetzen: jeder Lauf ist eine neue Sim – vorher null / 0; gleicher Seed = gleiche Zähler (nur gezählt, kein Würfel mehr).
 * 4. Oberfläche (tools/minidom.mts, die echte HUD): unter den Fakten, vor „Schaden je Körperteil“; Bild + Name der Quelle, Krit-Marke nur
 *    bei Krit, Zahlen zählen von 0 hoch (`data-n`); Niederlage ohne Treffer: „noch kein Treffer“, Beute 0.
 * Aufruf: node tools/endbild-check.mts */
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
const ok = (c: unknown, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const dom = installDom({ fine: true, storage: true });
const { clock } = dom;

const { HERO_IDS, HEROES } = await import('../src/game/helden.ts');
const { naechsteWahl } = await import('../src/game/ablauf.ts');
const { SOURCE_NAMES, HERO_SOURCE_NAMES, XP_STEPS } = await import('../src/game/data.ts');
const { Sim } = await import('../src/game/sim.ts');
const { leereKarte, setzeObjekt, neuesObjekt } = await import('../src/game/karte.ts');
const { Hud } = await import('../src/ui/hud.ts');
type Sim = InstanceType<typeof Sim>;
type Ev = Sim['events'][number];
type HitEv = Extract<Ev, { e: 'hit' }>;
type HeroId = typeof HERO_IDS[number];
type Karte = import('../src/game/karte.ts').Karte;
type KartenObjekt = import('../src/game/karte.ts').KartenObjekt;
const DT = 1 / 60;

/** spielt einen Lauf wie ein Spieler (Level-ups und Wahlen der Reihe nach, Spezial sobald bereit) und sammelt alle Ereignisse */
function spiele(hero: HeroId, seed: number): { sim: Sim; evs: Ev[] } {
  const sim = new Sim(seed, { hero, ablauf: true });
  const evs: Ev[] = [];
  let t = 0, k = 0;
  while (!sim.over && t < 900) {
    const art = naechsteWahl(sim);
    if (art === 'level') { sim.choose(sim.offers()[k++ % 3]); continue; }
    if (art) { const o = sim.wahlOffers(); sim.choose(o[0]); sim.startEncore(o[0].kind === 'neu' || o[0].kind === 'stufe' ? o[0].part : 'tackle'); continue; }
    if (!sim.encore && sim.specialReady) sim.useSpecial();
    sim.step(DT); t += DT;
    evs.push(...sim.events.splice(0));
  }
  return { sim, evs };
}
const sumXp = (sim: Sim) => XP_STEPS.slice(0, sim.level - 1).reduce((a, b) => a + b, 0) + sim.xp;

// ================================================================ 1.–3. die Zähler in ganzen Läufen
console.log('\n— Stärkster Treffer und Beute in ganzen Läufen');
const zaehler = (sim: Sim) => JSON.stringify({ top: sim.topHit, beute: sim.beute });
for (const id of HERO_IDS) {
  const name = HEROES[id].name;
  const vorher = new Sim(1, { hero: id, ablauf: true });
  ok(vorher.topHit === null && vorher.beute.dna === 0 && vorher.beute.xp === 0 && vorher.beute.kristalle === 0, `${name}: ein neuer Lauf beginnt ohne Treffer, ohne Beute`);
  const { sim, evs } = spiele(id, 1);
  const hits = evs.filter((e): e is HitEv => e.e === 'hit' && !e.dummy);
  const max = Math.max(...hits.map((h) => h.amount));
  const first = hits.find((h) => h.amount === max)!;
  const T = sim.topHit;
  ok(!!T && T.dmg === max && T.source === first.source && T.crit === first.crit && T.hero === first.hero,
    `${name}: stärkster Treffer ${T?.dmg} (${T ? SOURCE_NAMES[T.source] : '?'}${T?.hero ? ` · ${HERO_SOURCE_NAMES[T.hero]}` : ''}${T?.crit ? ', Krit' : ''}) = größter von ${hits.length} Treffern`);
  const kills = evs.filter((e): e is Extract<Ev, { e: 'kill' }> => e.e === 'kill');
  const dna = kills.reduce((n, e) => n + e.dna, 0), xp = kills.reduce((n, e) => n + e.xp, 0);
  ok(sim.beute.dna === dna && sim.dna === dna, `${name}: DNA des Laufs ${sim.beute.dna} = alle DNA der ${kills.length} Kills`);
  ok(sim.beute.xp === xp && sim.beute.xp === sumXp(sim) && sim.beute.xp > sim.xp && sim.level > 1,
    `${name}: EXP des Laufs ${sim.beute.xp} = alle Erfahrung (nicht nur der Rest ${sim.xp} nach ${sim.level - 1} Level-ups)`);
  ok(sim.beute.kristalle === 0 && sim.secretCrystals === 0, `${name}: Werkskarte ohne Geheimnisse – 0 Kristalle`);
  const noch = spiele(id, 1).sim;
  ok(zaehler(noch) === zaehler(sim), `${name}: gleicher Seed = gleiche Zähler (kein Würfel dazugekommen)`);
}
{
  // Gleichstand: der erste bleibt; Attrappen zählen nicht (wie die Schadenstabelle)
  const sim = new Sim(2, { hero: 'uma', ablauf: true });
  const host = sim as unknown as { hurtEnemy(e: Sim['enemies'][number], dmg: number, crit: boolean, from: string, x: number, z: number, k: number): void };
  const foe = sim.spawn('panzer', sim.main.x + 3, sim.main.z, 3, -1, {});
  foe.max = foe.hp = 10000;
  host.hurtEnemy(foe, 40, false, 'schere', foe.x - 1, foe.z, 0);
  host.hurtEnemy(foe, 40, true, 'sporen', foe.x - 1, foe.z, 0);
  ok(sim.topHit?.dmg === 40 && sim.topHit.source === 'schere' && !sim.topHit.crit, 'Gleichstand: der erste Treffer bleibt der stärkste');
  host.hurtEnemy(foe, 75, true, 'slam', foe.x - 1, foe.z, 0);
  ok(sim.topHit?.dmg === 75 && sim.topHit.source === 'tackle' && sim.topHit.hero === 'slam' && sim.topHit.crit, 'Body Slam mit Krit: zählt unter „Tackle“, Angriff und Krit gemerkt');
  const weak = sim.spawn('zwick', sim.main.x - 3, sim.main.z, 1, -1, {});
  weak.max = weak.hp = 5;
  host.hurtEnemy(weak, 300, false, 'fuehler', weak.x - 1, weak.z, 0);
  ok(sim.topHit?.dmg === 300 && sim.topHit.source === 'fuehler' && (sim.damage.fuehler ?? 0) === 5, 'versuchter Schaden: 300 auf einen mit 5 Leben zählt als 300 (die Tabelle bucht 5)');
  const dummy = sim.spawn('panzer', sim.main.x, sim.main.z + 3, 1, -1, {});
  dummy.dummy = true; dummy.max = dummy.hp = 10000;
  host.hurtEnemy(dummy, 999, false, 'schere', dummy.x, dummy.z - 1, 0);
  ok(sim.topHit?.dmg === 300, 'Attrappe (GM): zählt nicht');
}

// ---------------------------------------------------------------- Geheimnisse und GM-Level-up
console.log('\n— Kristalle und Erfahrung aus Geheimnissen, GM-Level-up');
{
  const k: Karte = leereKarte(20, 24);
  const put = (o: Partial<KartenObjekt> & { typ: KartenObjekt['typ']; cx: number; cz: number }) => setzeObjekt(k, { ...neuesObjekt(o.typ, o.cx, o.cz, k), ...o } as KartenObjekt);
  ok(put({ typ: 'geheimnis', id: 'ep', cx: 6, cz: 2, aussehen: 'kristall', sichtbarkeit: 'sichtbar', text: 'EP', belohnung: 'erfahrung', menge: 30 })
    && put({ typ: 'geheimnis', id: 'kri', cx: 18, cz: 2, aussehen: 'leuchtpunkt', sichtbarkeit: 'sichtbar', text: 'K', belohnung: 'kristalle', menge: 5 })
    && put({ typ: 'geheimnis', id: 'kri2', cx: 2, cz: 2, aussehen: 'leuchtpunkt', sichtbarkeit: 'sichtbar', text: 'K2', belohnung: 'kristalle', menge: 7 }), 'Karte mit Geheimnissen (Erfahrung 30, Kristalle 5 und 7)');
  const sim = new Sim(5, { karte: k });
  sim.enemies = [];
  const xp0 = sim.beute.xp;
  ok(sim.findSecret('ep') && sim.findSecret('kri') && sim.findSecret('kri2'), 'drei Geheimnisse gefunden');
  ok(sim.beute.xp === xp0 + 30 && sim.beute.kristalle === 12 && sim.secretCrystals === 12 && sim.beute.dna === 0, `Beute: +30 EP, 12 Kristalle (${JSON.stringify(sim.beute)})`);
  ok(!sim.findSecret('kri') && sim.beute.kristalle === 12, 'ein Geheimnis zählt nur einmal');
  const vor = sim.beute.xp, need = sim.xpNeed - sim.xp;
  ok(sim.gmLevelUp() && sim.beute.xp === vor + need && sim.beute.xp === sumXp(sim), `GM-Level-up: die geschenkten ${need} EP zählen mit`);
  const neu = new Sim(5, { karte: k });
  ok(neu.beute.kristalle === 0 && neu.beute.xp === 0 && neu.topHit === null, 'nächster Lauf auf derselben Karte: alles wieder auf 0');
}

// ================================================================ 4. Oberfläche
console.log('\n— Ende-Bild (Sieg und Niederlage)');
const audio = { sfxOn: true, musicOn: false, volume: 0.8, context: null, play() {}, setSfx() {}, setMusic() {}, setVolume() {}, unlock() {}, suspend() {}, resume() {} };
const fx = new Proxy({}, { get: () => () => {} });
const art = {
  hero: 'h.png', heroWith: () => 'h2.png', speciesWith: () => 's.png', part: new Proxy({}, { get: (_t, p) => `part-${String(p)}.png` }),
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
};
const host = new FakeEl('div'); dom.body.appendChild(host);
const hudRoot = new FakeEl('div'); host.appendChild(hudRoot);
const handlers = { start() {}, heal() {}, split() {}, command() {}, speed() {}, quality() {}, special: () => true, pause() {}, restart() {}, lobby() {} };
const hud = Object.create(Hud.prototype) as InstanceType<typeof Hud>;
Object.assign(hud as unknown as Record<string, unknown>, {
  root: hudRoot, fx, audio, art, h: handlers, overlay: null, unmount: null, refs: {}, buildKey: '', cache: new Map(),
  herald: { clear() {}, say() {}, step() {} }, nums: { clear() {} },
});
const live = () => host.children.filter((c) => c.classList.contains('overlay') && !c.classList.contains('leave'));
const text = (e: FakeEl | null | undefined) => (e?.textContent ?? '').replace(/&nbsp;/g, ' ').replace(/ /g, ' ').trim();
const close = () => { (hud as unknown as { close(r: boolean): void }).close(false); clock.tick(400); };
const aktionen = (card: FakeEl, retry: string) => {
  const buttons = card.querySelectorAll('.r-aktionen button');
  ok(buttons.length === 3 && buttons.map(text).join('|') === `Weiter|${retry}|Zurück zur Lobby`
    && buttons[0].classList.contains('big') && buttons[1].classList.contains('soft') && buttons[2].classList.contains('to-lobby')
    && !card.querySelector('[data-held]') && card.querySelectorAll('[data-bericht]').length === 2,
    `Drei Aktionen untereinander: Weiter groß, ${retry}, Zurück zur Lobby`);
};
/** where the parts stand in the card (index among its children; -1 = missing) */
const order = (card: FakeEl) => {
  const kids = card.querySelector('.r-inhalt')!.children;
  const at = (f: (e: FakeEl) => boolean) => kids.findIndex(f);
  return {
    facts: at((e) => e.classList.contains('facts')), top: at((e) => e.classList.contains('r-top')),
    beuteH: at((e) => e.tag.toLowerCase() === 'h4' && text(e) === 'Beute des Laufs'), beute: at((e) => e.classList.contains('r-beute')),
    schaden: at((e) => e.tag.toLowerCase() === 'h4' && text(e) === 'Schaden je Körperteil'),
  };
};
{
  const { sim } = spiele('pip', 1);
  const T = sim.topHit!;
  hud.results(sim, true);
  const o = live()[0], card = o?.querySelector('.card');
  aktionen(card!, 'Nochmal spielen');
  const p = card ? order(card) : null;
  ok(!!p && p.facts >= 0 && p.facts < p.top && p.top < p.beuteH && p.beuteH + 1 === p.beute && p.beute < p.schaden,
    `Sieg: Reihenfolge Fakten (${p?.facts}) < Stärkster Treffer (${p?.top}) < Beute (${p?.beuteH}/${p?.beute}) < Schaden je Körperteil (${p?.schaden})`);
  const top = card?.querySelector('.r-top');
  const img = top?.querySelector('img');
  ok(text(top?.querySelector('.r-lbl')) === 'Stärkster Treffer' && text(top?.querySelector('.r-src')).startsWith(SOURCE_NAMES[T.source])
    && (T.source === 'sterne' || T.source === 'glut' ? !!top?.querySelector('svg') : img?.getAttribute('src') === `part-${T.source}.png`),
    `Stärkster Treffer: Bild und Name „${text(top?.querySelector('.r-src'))}“`);
  ok(top?.querySelector('b')?.dataset.n === String(T.dmg) && text(top?.querySelector('b')) === '0', `Zahl ${T.dmg} zählt von 0 hoch (data-n)`);
  ok(!!top?.querySelector('.r-krit') === T.crit, `Krit-Marke ${T.crit ? 'da' : 'nicht da'} (Krit: ${T.crit})`);
  const tiles = card?.querySelectorAll('.r-beute > div') ?? [];
  ok(tiles.length === 3 && tiles.map((t) => text(t.querySelector('span'))).join() === 'DNA,EXP,Kristalle'
    && tiles.map((t) => t.querySelector('b')?.dataset.n).join() === [sim.beute.dna, sim.beute.xp, sim.beute.kristalle].join()
    && tiles.every((t) => !!t.querySelector('svg') && text(t.querySelector('b')) === '0'),
    `Beute: DNA ${sim.beute.dna}, EXP ${sim.beute.xp}, Kristalle ${sim.beute.kristalle} – mit Symbol, zählen von 0 hoch`);
  ok(/--c:#7ee9ff/.test(tiles[0]?.getAttribute('style') ?? '') && /--c:#6ee3ff/i.test(tiles[2]?.getAttribute('style') ?? ''), 'Farben: DNA wie im HUD, Kristalle hellblau (wie in der Lobby)');
  close();
  // ein Krit als stärkster Treffer: die Marke steht da, der Heldenangriff klein daneben
  sim.topHit = { dmg: 123, source: 'tackle', hero: 'barrage', crit: true };
  hud.results(sim, true);
  const t2 = live()[0]?.querySelector('.r-top');
  ok(text(t2?.querySelector('.r-krit')) === 'Krit!' && text(t2?.querySelector('.r-src small')) === 'Organic Barrage' && t2?.querySelector('b')?.dataset.n === '123', 'Krit: „Krit!“-Marke, „Tackle · Organic Barrage“, 123');
  close();
  sim.topHit = { dmg: 50, source: 'sterne', crit: false };
  hud.results(sim, true);
  const t3 = live()[0]?.querySelector('.r-top');
  ok(text(t3?.querySelector('.r-src')) === 'Sterne' && !!t3?.querySelector('svg') && !t3?.querySelector('.r-krit'), 'Sterne (Artefakt): Symbol und Name wie in den Schadenszeilen, ohne Krit');
  close();
}
{
  const sim = new Sim(10, { hero: 'uma', ablauf: true });
  sim.over = 'lose';
  hud.results(sim, false);
  const o = live()[0], card = o?.querySelector('.card');
  aktionen(card!, 'Neuer Versuch');
  const p = card ? order(card) : null;
  ok(!!o && card!.classList.contains('lose') && !!p && p.facts < p.top && p.top < p.beute && p.beute < p.schaden, 'Niederlage: dieselben Teile an derselben Stelle');
  ok(text(card?.querySelector('.r-top .r-src')) === 'noch kein Treffer' && !card?.querySelector('.r-top [data-n]')
    && (card?.querySelectorAll('.r-beute b') ?? []).every((b) => b.dataset.n === '0'), 'ohne Treffer: „noch kein Treffer“, Beute 0 / 0 / 0');
  close();
}

console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
