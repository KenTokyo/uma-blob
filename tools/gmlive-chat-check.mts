/** Der Chat-Knopf der GM-Live-Leiste und die Live-Lage (Gespräch 1, Schritt 7) ohne Browser.
 *  - src/game/livelage.ts an echten Sims: nur im GM-Testlauf (nicht in der Lobby, nicht im normalen Lauf), alle Felder da, Werte stimmen
 *    (Gegner nach Art, Boss mit Phase und Leben, unverwundbar, Spawnrate, Blob), kurz, und GM-Abweichungen vom Werk je Bereich gezählt
 *  - src/ui/chat.ts mit einem Stellvertreter für spiel-kit (der echte Baustein wird hier nie geladen): `whereabouts()` trägt „GM live“ und
 *    `context.live` nur im GM-Testlauf, sonst genau wie vorher; `hold` hält an und setzt im eingestellten Tempo fort
 *  - src/ui/gmlive.ts auf dem kleinen Stellvertreter des Browsers (tools/minidom.mts): der Knopf ist da (aus, bis der Chat angedockt ist), öffnet
 *    DENSELBEN Chat, der Kampf hält, nach dem Schließen gleiches Tempo, die Leiste bleibt wie sie war (offen, Reiter, Gegnerart); der Punkt für
 *    ungelesene Antworten folgt dem runden Chat-Knopf
 *  - Haken: main.ts dockt den Chat an, CSS ≥ 44 px, package.json ruft dieses Skript. */
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { installDom, type FakeEl } from './minidom.mts';

/** spiel-kit wird durch einen Stellvertreter ersetzt: mountPanel merkt sich den Host und gibt einen Handle, der wie der echte erst die Lage
 * nimmt (composer.opened → whereabouts) und dann hält (host.hold) */
const STUB = `
export function mountPanel(host, options) {
  const p = globalThis.__panel = { host, options, opened: 0, here: null, isOpen: false };
  const handle = {
    open() { if (p.isOpen) return; p.opened++; p.here = host.whereabouts(); host.hold(true); p.isOpen = true; },
    close() { if (!p.isOpen) return; p.isOpen = false; host.hold(false); },
    toggle() { p.isOpen ? handle.close() : handle.open(); },
    get isOpen() { return p.isOpen; },
    destroy() {},
  };
  p.handle = handle;
  return handle;
}`;
const kit: string[] = [];
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('spiel-kit')) { kit.push(spec); return { url: `data:text/javascript,${encodeURIComponent(spec.includes('panel') ? STUB : 'export {}')}`, shortCircuit: true }; }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: false, storage: false });
const { clock } = dom;
(dom.doc as Record<string, unknown>).querySelector = () => null;

const THREE = await import('three');
const { Sim } = await import('../src/game/sim.ts');
const { SPECIES } = await import('../src/game/data.ts');
const { applyLive, createLive } = await import('../src/game/gmlive.ts');
const LL = await import('../src/game/livelage.ts');
const A = await import('../src/game/aliens.ts');
const { mountChat, chatDock, mountCopyButtons } = await import('../src/ui/chat.ts');
const { mountGmLive, dockGmLiveChat } = await import('../src/ui/gmlive.ts');
type SimT = InstanceType<typeof Sim>;

const FELDER = ['planet', 'seed', 'stufe', 'tempo', 'spawnrate', 'gegner', 'gegnerZahl', 'boss', 'unverwundbar', 'blob', 'level', 'gmWerte'] as const;
const step = (sim: SimT, n: number) => { for (let i = 0; i < n; i++) { sim.step(1 / 60); sim.events.length = 0; if (sim.pending > 0 && !sim.over) sim.choose(sim.offers()[0]); } };

// ================================================================ 1. Die Lage an echten Sims
console.log('— Die Live-Lage (src/game/livelage.ts)');
{
  const sim = new Sim(7, { planet: 'moosmond' });
  const g = { gmRun: null as { planet: string; seed: number | null } | null, phase: 'play', speed: 1, paused: false, sim };
  ok(LL.liveLage(g) === null, 'normaler Lauf (kein GM-Testlauf): keine Lage');
  g.gmRun = { planet: 'moosmond', seed: 7 };
  g.phase = 'title';
  ok(LL.liveLage(g) === null, 'GM-Testlauf, aber in der Lobby: keine Lage');
  g.phase = 'play';
  const state = { ...createLive(), god: true, rate: 2 };
  applyLive(sim, state);
  step(sim, 120);
  const n = sim.gmReinforce('spucker', 2, 3);
  g.speed = 3;
  const l = LL.liveLage(g)!;
  ok(!!l && FELDER.every((k) => k in l), `im GM-Testlauf: alle ${FELDER.length} Felder da`);
  ok(l.planet === sim.planet.name && l.seed === 7 && l.level === sim.level && /^Stufe \d+\/\d+$|^Finale|^Begegnung$/.test(l.stufe), `Planet, Seed, Level, Stufe stimmen (${l.planet}, ${l.stufe})`);
  ok(l.tempo === '3×' && l.spawnrate === '2×' && l.unverwundbar === true, `Tempo ${l.tempo}, Spawnrate ${l.spawnrate}, unverwundbar an`);
  const lebend = sim.enemies.filter((e) => e.alive && !e.dummy && !e.boss).length;
  ok(n > 0 && l.gegnerZahl === lebend && l.gegner.includes(`${SPECIES.spucker.name}×`), `Gegner nach Art: ${l.gegnerZahl} lebend – „${l.gegner}“`);
  const blob = sim.blobs.find((b) => b.main)!;
  ok(l.blob === `${Math.round(blob.hp)}/${Math.round(blob.max)} Leben`, `Blob: ${l.blob}`);
  ok(/wartet|kein Boss/.test(l.boss), `Boss vor seinem Auftritt: „${l.boss}“`);
  g.paused = true;
  ok(LL.liveLage(g)!.tempo === '3× (gerade Pause)', 'eine Pause steht beim Tempo dabei');
  g.paused = false;

  // der Boss im Kampf: Phase und Leben
  if (sim.bossReady) {
    sim.startBossPhase();
    for (let i = 0; i < 1200 && sim.boss?.state !== 'kampf'; i++) step(sim, 1);
    const B = sim.boss!, e = sim.enemies.find((x) => x.id === B.id)!;
    if (e) e.hp = e.max * 0.5;
    const b = LL.bossKurz(sim);
    ok(B.state === 'kampf' && new RegExp(`Phase ${B.phase + 1}/${B.of}`).test(b) && /50 % Leben/.test(b), `Boss im Kampf: „${b}“`);
    ok(!LL.gegnerKurz(sim).text.includes(B.name), 'der Boss zählt nicht bei den Gegnern');
  } else ok(false, 'der Boss lässt sich rufen (moosmond)');

  // viele Arten: höchstens sechs genannt, der Rest als +n
  const voll = new Sim(3, { planet: 'moosmond' });
  for (const sp of Object.keys(SPECIES)) voll.gmReinforce(sp as never, 1, 4);
  step(voll, 200);
  const gk = LL.gegnerKurz(voll);
  ok(gk.text.split(', ').length <= LL.GEGNER_ARTEN_MAX && gk.text.length < 220, `Gegnerzeile bleibt kurz bei ${gk.n} Gegnern (${gk.text.length} Zeichen)`);

  // GM-Abweichungen vom Werk
  const vorher = LL.gmAbweichungen();
  ok(Object.keys(vorher).length === 0, `ohne Änderung: alle GM-Werte wie Werk (${JSON.stringify(vorher)})`);
  const hp = A.valueOf('zwick', 'hp');
  A.setField('zwick', 'hp', hp + 7);
  A.setField('panzer', 'hp', A.valueOf('panzer', 'hp') + 3);
  const nach = LL.gmAbweichungen();
  ok(nach.Aliens === 2 && Object.keys(nach).length === 1, `zwei Alien-Werte geändert → „Aliens 2“ (${JSON.stringify(nach)})`);
  const lg = LL.liveLage(g)!;
  const zeile = LL.liveZeile(lg);
  ok(/^GM live · Tempo 3× · Spawnrate 2× · Gegner \d+: /.test(zeile) && /unverwundbar AN/.test(zeile) && /GM-Werte geändert: Aliens 2/.test(zeile), 'die Zeile für „where“ nennt Tempo, Gegner, Unverwundbar, GM-Werte');
  const json = JSON.stringify(lg);
  ok(json.length < 900 && zeile.length < 420, `kurz: Kontext ${json.length} Zeichen, Zeile ${zeile.length} Zeichen`);
  A.resetAll();
  ok(Object.keys(LL.gmAbweichungen()).length === 0, 'zurückgesetzt: wieder alles Werk');
}

// ================================================================ 2. chat.ts: whereabouts und hold
console.log('\n— Der Chat (src/ui/chat.ts, spiel-kit vertreten)');
const host = dom.body.appendChild(new (dom.body.constructor as new (t: string) => FakeEl)('div'));
const scene = new THREE.Scene();
let wakes = 0;
const game = {
  sim: new Sim(5, { planet: 'moosmond' }) as SimT, phase: 'play', paused: false, speed: 1, tier: 0,
  gmRun: null as { planet: string; seed: number | null } | null,
  gmHook: null as { tap(x: number, y: number): boolean; frame(dt: number): void } | null,
  hud: { blocked: false, close() {} },
  setPaused(on: boolean) { this.paused = on; },
  restart(seed?: number) { this.sim = new Sim(seed ?? 1, { planet: 'moosmond' }); },
  toLobby() { this.gmRun = null; this.phase = 'title'; this.sim = new Sim(99); },
  scene, rig: { camera: new THREE.PerspectiveCamera(), project: (x: number, _y: number, z: number): [number, number] => [200 + x * 10, 300 + z * 10] },
  art: { species: {} as Record<string, string> },
  audio: { play() {}, unlock() {}, resume() {}, duck() {}, context: null, effects: null },
  render() {},
};
type Panel = { host: { whereabouts(): { where: string; fps: number; context: Record<string, unknown> }; hold(on: boolean): void }; handle: { open(): void; close(): void; isOpen: boolean }; opened: number; here: { where: string; context: Record<string, unknown> } | null };
const handle = mountChat(game as never, host as unknown as HTMLElement, {} as HTMLCanvasElement, () => { wakes++; }, () => 59.6, Promise.resolve());
const P = (globalThis as unknown as { __panel: Panel }).__panel;
{
  const w0 = P.host.whereabouts();
  ok(!w0.where.includes('GM live') && !('live' in w0.context) && JSON.stringify(Object.keys(w0.context)) === '["level","phase","tier","enemies"]',
    `normaler Lauf: where und context wie vorher („${w0.where}“)`);
  game.gmRun = { planet: 'moosmond', seed: 5 };
  game.phase = 'title';
  ok(!P.host.whereabouts().where.includes('GM live'), 'GM-Testlauf in der Lobby: keine Live-Lage');
  game.phase = 'play';
  const w1 = P.host.whereabouts();
  const live = w1.context.live as Record<string, unknown> | undefined;
  ok(w1.where.startsWith(w0.where.split(' · im Kampf')[0]) && w1.where.includes(' · GM live · Tempo 1×'), 'GM-Testlauf: where = die alte Zeile + „GM live …“');
  ok(!!live && FELDER.every((k) => k in live) && 'level' in w1.context && 'enemies' in w1.context, 'context: die alten Zahlen + live mit allen Feldern');
  ok(w1.fps === 60, 'FPS wie vorher');
  // hold: hält an, setzt fort; war schon Pause, bleibt Pause
  game.speed = 4;
  P.host.hold(true);
  ok(game.paused, 'hold(true) hält den Kampf an');
  P.host.hold(false);
  ok(!game.paused && game.speed === 4 && wakes === 1, 'hold(false) setzt fort, Tempo 4× bleibt, die Schleife wird geweckt');
  game.paused = true;
  P.host.hold(true); P.host.hold(false);
  ok(game.paused, 'war vorher Pause: bleibt Pause');
  game.paused = false;
  game.gmRun = null;
}

// ================================================================ 3. Der Knopf in der Leiste
console.log('\n— Der Chat-Knopf (src/ui/gmlive.ts)');
{
  const down = mountGmLive(game as never, host as unknown as HTMLElement, { ground: (x, y) => [(x - 200) / 10, (y - 300) / 10] });
  const $ = (sel: string) => host.querySelector(sel) as FakeEl | null;
  const hid = (sel: string) => ($(sel) as unknown as { hidden: boolean } | null)?.hidden;
  const off = (el: FakeEl | null) => !!el && (el.hasAttribute('disabled') || el.disabled);
  game.gmRun = { planet: 'moosmond', seed: 5 };
  clock.tick(260);
  $('[data-gml="open"]')!.click();
  const btn = $('[data-gml="chat"]');
  ok(!!btn && btn.closest('.gml-head') !== null, 'der Chat-Knopf sitzt im Kopf der Live-Leiste');
  ok(off(btn), 'aus, solange der Chat nicht angedockt ist (Chat kann nach der Leiste fertig sein)');
  btn!.click();
  ok(P.opened === 0, 'ein Tipp auf den ausgeschalteten Knopf öffnet nichts');
  dockGmLiveChat(chatDock(handle, host as unknown as HTMLElement));
  clock.tick(260);
  ok(!off($('[data-gml="chat"]')), 'angedockt: der Knopf ist an');

  // Zustand der Leiste vorher: Reiter Ereignisse, Gegnerart Spucker, Tempo 3×
  ($('[data-gml="tab"][data-tab="gegner"]'))!.click();
  $('[data-al-knopf="sp"]')!.click();
  host.querySelector('[data-al-lage="sp"] .al-ein[data-v="spucker"]')!.click();
  ($('[data-gml="tab"][data-tab="ereignisse"]'))!.click();
  $('[data-gml="god"]')!.click();
  game.speed = 3;
  clock.tick(260);
  const sp = () => $('[data-al-knopf="sp"]')?.textContent ?? '';
  const vorher = { sheet: hid('.gml-sheet'), tab: hid('[data-pane="ereignisse"]'), sp: sp() };
  ok(vorher.sheet === false && vorher.tab === false && vorher.sp.includes(SPECIES.spucker.name), 'vorher: Leiste offen, Reiter Ereignisse, Gegnerart Spucker');

  $('[data-gml="chat"]')!.click();
  ok(P.opened === 1 && handle.isOpen && P.handle === (handle as unknown), 'Tipp: DERSELBE Chat geht auf (kein zweiter)');
  ok(game.paused, 'der Kampf hält an');
  const here = P.here!;
  ok(here.where.includes('GM live') && here.where.includes('Tempo 3×') && here.where.includes('unverwundbar AN'), 'die Nachricht trägt die Live-Lage (Tempo 3×, unverwundbar an)');
  const lv = here.context.live as Record<string, unknown>;
  ok(!!lv && lv.tempo === '3×' && lv.unverwundbar === true && lv.spawnrate === '1×', 'context.live: Tempo, Unverwundbar, Spawnrate wie in der Leiste');
  $('[data-gml="chat"]')!.click();
  ok(P.opened === 1, 'ein zweiter Tipp bei offenem Chat öffnet nichts doppelt');
  clock.tick(260);
  P.handle.close();
  clock.tick(260);
  ok(!game.paused && game.speed === 3, 'geschlossen: läuft weiter in 3×');
  ok(hid('.gml-sheet') === false && hid('[data-pane="ereignisse"]') === false && sp() === vorher.sp && game.sim.live?.god === true, 'die Leiste ist wie vorher (offen, Reiter, Gegnerart, unverwundbar)');

  // F2 bleibt beim Chat: die Leiste lässt F-Tasten durch
  let durch = false;
  host.addEventListener('keydown', () => { durch = true; });
  $('[data-gml="chat"]')!.dispatchEvent(new (await import('./minidom.mts')).FakeEvent('keydown', { key: 'F2' }));
  ok(durch, 'F2 geht durch die Leiste hindurch (an den Chat)');

  // ungelesen: der Punkt folgt dem runden Chat-Knopf von spiel-kit
  ok(hid('[data-chatdot]') === true, 'nichts ungelesen: kein Punkt');
  const root = host.appendChild(new (dom.body.constructor as new (t: string) => FakeEl)('div'));
  root.className = 'sk-root';
  const fab = root.appendChild(new (dom.body.constructor as new (t: string) => FakeEl)('button'));
  fab.className = 'sk-fab news';
  const cnt = fab.appendChild(new (dom.body.constructor as new (t: string) => FakeEl)('b'));
  cnt.className = 'sk-fab-count';
  cnt.textContent = '2';
  clock.tick(260);
  ok(hid('[data-chatdot]') === false && /2 ungelesen/.test($('[data-gml="chat"]')!.getAttribute('aria-label') ?? ''), 'zwei ungelesene Antworten: Punkt am Knopf, Ansage „2 ungelesen“');
  fab.className = 'sk-fab';
  clock.tick(260);
  ok(hid('[data-chatdot]') === true, 'gelesen: der Punkt geht weg');

  game.toLobby();
  clock.tick(260);
  ok(!$('.gml') && !P.host.whereabouts().where.includes('GM live'), 'Lobby: Leiste weg, keine Live-Lage mehr');
  down();
  dockGmLiveChat(null);
}

// ================================================================ 3b. Nachrichten kopieren (Gespräch 5)
console.log('\n— Nachrichten kopieren');
{
  const box = new (host.constructor as new (t: string) => FakeEl)('div');
  box.innerHTML = '<div class="sk-root alienblob"><ol class="sk-msgs"><li class="sk-msg lead"><small class="sk-kind">Antwort</small><p>Erster Satz.</p><small class="sk-meta">vor 1 min</small></li><li class="sk-msg mine waiting"><p>Meine Frage</p><small class="sk-meta">senden …</small></li></ol></div>';
  dom.body.appendChild(box);
  const copied: string[] = [];
  mountCopyButtons(box as unknown as HTMLElement, (text) => { copied.push(text); return Promise.resolve(); });
  const knoepfe = box.querySelectorAll('.ab-copy');
  ok(knoepfe.length === 2 && box.querySelectorAll('.sk-meta .ab-copy').length === 2, 'jede Nachricht bekommt einen Kopieren-Knopf in ihrer Zeitzeile');
  (knoepfe[0] as unknown as { click(): void }).click();
  await Promise.resolve();
  ok(copied.length === 1 && copied[0] === 'Erster Satz.' && /Kopiert/.test(knoepfe[0].textContent), 'Tipp auf „Kopieren“ legt genau den Nachrichtentext in die Zwischenablage und meldet „Kopiert“');
  (knoepfe[1] as unknown as { click(): void }).click();
  await Promise.resolve();
  ok(copied.length === 2 && copied[1] === 'Meine Frage', 'auch eigene Nachrichten lassen sich kopieren');
  const css = read('src/ui/chat.css');
  ok(/\.sk-root\.alienblob \.sk-msgs[^{]*\{[^}]*user-select: text/.test(css) && /-webkit-user-select: text/.test(css) && /\.ab-copy/.test(css),
    'chat.css: Chat-Nachrichten sind markierbar (überstimmen das Auswahl-aus der Spiel-Oberfläche), Knopf ist gestaltet');
}

// ================================================================ 4. Haken
console.log('\n— Haken');
{
  const m = read('src/main.ts'), css = read('src/ui/gmlive.css'), pkg = read('package.json');
  ok(/const chat = mountChat\(/.test(m) && /dockGmLiveChat\(chatDock\(chat, host\)\)/.test(m) && /mountGmLive\(game, host, \{ canvas \}\)/.test(m), 'main.ts: Leiste wie vorher, der Chat wird danach angedockt');
  const regel = /\.gml-chat \{([^}]*)\}/.exec(css)?.[1] ?? '';
  ok(/height: 44px/.test(regel) && /min-width: 48px/.test(regel), 'gmlive.css: der Knopf ist ≥ 44 px');
  ok((css.match(/\{/g) ?? []).length === (css.match(/\}/g) ?? []).length, 'gmlive.css: Klammern stimmen');
  // andere Gespräche hängen ihre Prüfungen dahinter an: nur verlangen, dass dieses Skript im check-Lauf steht
  ok(/node tools\/gmlive-chat-check\.mts/.test(pkg.split('\n').find((l) => l.includes('"check"')) ?? ''), 'package.json: check ruft dieses Skript');
  ok(kit.length > 0 && kit.every((s) => s.startsWith('spiel-kit')), `spiel-kit nur vertreten, nie echt geladen (${kit.length} Importe)`);
}

console.log(`\n${bad ? '✗' : '✓'} gmlive-chat-check: ${good} gut, ${bad} schlecht`);
process.exit(bad ? 1 : 0);
