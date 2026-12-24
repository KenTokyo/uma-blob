/** Gespräch 8: der Knopf „Beenden“ (src/ui/beenden.ts) ohne Browser, auf dem kleinen Stellvertreter tools/minidom.mts – mit dem echten HUD
 * (Level-up-Wahl, Pause-Karte, Auswertung, Lobby aus src/ui/hud.ts), der echten GM-Live-Leiste (src/ui/gmlive.ts) und einem Stellvertreter-Spiel,
 * das `toLobby` wie src/game/game.ts macht (gmRun weg, Phase 'title', HUD weg, Lobby auf).
 *  - in der Lobby kein Knopf; in Landung, Kampf, Level-up-Wahl und Pause steht er (über den Blättern: Ebene 40 > 30, GM-Leisten 35/36)
 *  - Tippen → Rückfrage „Lauf beenden?“ (im GM-Testlauf „Testlauf beenden?“), das Spiel steht; Esc und „Weiterspielen“ nehmen nur die Rückfrage weg
 *  - Level-up: nach „Weiterspielen“ ist dieselbe Wahl wieder da und genau einmal wählbar
 *  - „Ja, beenden“: Lobby offen, kein Blatt des Laufs übrig, nicht pausiert, Tempo 1× (auch der Regler), Live-Leiste weg, nichts lauscht mehr
 *  - über der Auswertung (sie hat „Zurück zur Lobby“) ist er weg. Wie es aussieht, sagt nur der Browser. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    // the shared kit (spiel-kit, linked into node_modules) is TypeScript too; Node does not strip types there by itself (as tools/blobprofile-check.mts)
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock } = dom;

const { Hud } = await import('../src/ui/hud.ts');
const { Lobby } = await import('../src/ui/lobby.ts');
const { Sim } = await import('../src/game/sim.ts');
const { wendePlanetenAn } = await import('../src/game/freischalt.ts');
const { aktuelleStartWahl, nimmStart } = await import('../src/game/spielmodi.ts');
const { stationAbschliessen, planetDeaktivieren, planetenAktiv, stationenVon } = await import('../src/game/stationen.ts');
const { mountBeenden, BEENDEN_POLL } = await import('../src/ui/beenden.ts');
const { mountGmLive, GMLIVE_POLL } = await import('../src/ui/gmlive.ts');
type Offer = Parameters<InstanceType<typeof Hud>['levelUp']>[0][number];

// ---------------------------------------------------------------- stand-ins: sound, sparks, pictures
const played: string[] = [];
const audio = {
  sfxOn: true, musicOn: false, volume: 0.8, context: null, unlocked: 0,
  play(name: string) { played.push(name); }, setSfx() {}, setMusic() {}, setVolume() {}, unlock() { this.unlocked++; },
};
const fx = new Proxy({}, { get: () => () => {} });
const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: () => 'sp.png',
  part: new Proxy({}, { get: () => 'part.png' }),
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
};

// ---------------------------------------------------------------- the host with the HUD (its speed slider) and the real sheets
const host = new FakeEl('div');
host.id = 'app';
dom.body.appendChild(host);
const hudRoot = new FakeEl('div');
hudRoot.id = 'hud';
hudRoot.innerHTML = '<input type="range" data-r="speed"><output data-r="speedOut">1×</output>';
host.appendChild(hudRoot);
const slider = hudRoot.querySelector('[data-r="speed"]')!, speedOut = hudRoot.querySelector('[data-r="speedOut"]')!;

let sim = new Sim(7);
const hud = Object.create(Hud.prototype) as InstanceType<typeof Hud>;
const priv = hud as unknown as Record<string, unknown>;

/** the game as src/game/game.ts has it, as far as the button and the live bar look */
const game = {
  phase: 'title', paused: false, speed: 1,
  gmRun: null as { planet: string; seed: number | null } | null,
  gmHook: null as { tap(x: number, y: number): boolean; frame(dt: number): void } | null,
  hud, audio,
  get sim() { return sim; },
  lobbies: 0, starts: 0,
  setPaused(on: boolean) { this.paused = on; },
  restart() {},
  toLobby(planet?: string) {
    this.lobbies++;
    this.gmRun = null;
    if (planet) hud.lobby.zeigePlanet(planet);
    sim = new Sim(8, { planet: hud.lobby.planet.id });
    this.phase = 'title';
    hud.hide();
    hud.title();
  },
  /** "Starten": the lobby goes, the landing begins (a GM test run when `test`) */
  start(test = false) { this.starts++; hud.close(false); this.gmRun = test ? { planet: 'moosmond', seed: 42 } : null; sim = new Sim(test ? 42 : 7); this.phase = 'intro'; hud.show(); },
};
const handlers = {
  start: () => game.start(), heal() {}, split() {}, command() {}, pause: (on: boolean) => game.setPaused(on),
  speed: (v: number) => { game.speed = v; }, restart() {}, quality() {}, lobby: (planet?: string) => game.toLobby(planet),
};
Object.assign(priv, {
  root: hudRoot, fx, audio, art, h: handlers, overlay: null, unmount: null, sim, refs: {}, buildKey: '',
  herald: { clear() {}, say() {}, box: () => null, step() {} }, nums: { clear() {} },
});
priv.lobby = new Lobby({
  audio: audio as never, fx: fx as never, art: art as never,
  hooks: { start: () => game.start(), gm() {}, settings() {}, help() {}, page() {} },
});

const overlays = () => host.children.filter((c) => c.classList.contains('overlay'));
const live = () => overlays().filter((c) => !c.classList.contains('leave'));
const lobbyOpen = () => live().length === 1 && live()[0].classList.contains('lobby') && hud.lobby.isOpen;
const fab = () => host.querySelector('.bn-fab');
const shown = () => { const f = fab(); return !!f && !(f as unknown as { hidden: boolean }).hidden; };
const ask = () => host.querySelector('.bn-ask');
const look = () => clock.tick(BEENDEN_POLL + 10);
const keysBefore = dom.windowListeners('keydown');
/** „Starten“, „Weiter“ und in der Heldenwahl „Los“ (der gemerkte Held bleibt) – so beginnt jeder Lauf aus der Lobby */
const openLobbyPlanet = () => { if (!host.querySelector('[data-go]')) host.querySelector('.lob-planet')!.click(); };
const startRun = () => {
  const warnBefore = console.warn;
  console.warn = () => {};
  openLobbyPlanet();
  host.querySelector('[data-go]')!.click();
  host.querySelector('[data-sw-go]')!.click();
  console.warn = warnBefore;
  host.querySelector('.hw-sheet [data-hw-go]')!.click();
};

const stop = mountBeenden(game as never, host as never);
hud.title();
look();
/** what the open lobby itself listens to (its arrow keys, Ctrl/Cmd+Shift+G) */
const keysLobby = dom.windowListeners('keydown');

// ================================================================ the lobby: no button
console.log('\n— Lobby');
ok(lobbyOpen() && !!fab() && !shown(), 'Lobby offen: der Knopf ist da, aber verborgen');
ok(fab()!.parent === host && !hudRoot.contains(fab()), 'der Knopf hängt direkt am Spielfeld, nicht im HUD (Ebene 10) – so liegt er über den Blättern');

// ================================================================ landing and fight
// „Weiter“ öffnet die Heldenwahl in der Lobby; erst ihr „Los“ beginnt die Landung.
// Hier gibt es kein WebGL: die Karten zeigen die CSS-Blobs und bleiben bedienbar.
console.log('\n— Heldenwahl (ohne WebGL) und Landung');
const { currentHero } = await import('../src/game/helden.ts');
const warned: string[] = [];
const warnBefore = console.warn;
console.warn = (...a: unknown[]) => { warned.push(String(a[0])); };
ok(!host.querySelector('[data-go]') && !host.querySelector('.lob-route') && !!host.querySelector('.lob-planet'), 'Lobby startet in der Planetenübersicht ohne Stationen und ohne „Starten“');
host.querySelector('.lob-planet')!.click();
ok(host.querySelector('.lob-screen')!.getAttribute('data-view') === 'planet' && !!host.querySelector('.lob-route') && host.querySelectorAll('[data-lob="station"]').length === 7,
  'Klick auf den Planeten öffnet die Stationen samt „Starten“');
host.querySelector('[data-go]')!.click();
ok(!!host.querySelector('.sw-sheet') && !host.querySelector('.hw-sheet') && lobbyOpen() && !shown() && game.phase === 'title', 'Stationsauswahl in der Lobby, „Beenden“ bleibt verborgen');
host.querySelector('[data-sw-go]')!.click();
console.warn = warnBefore;
const wahl = () => host.querySelector('.hw-sheet');
ok(!host.querySelector('.sw-sheet') && !!wahl() && game.phase === 'title' && lobbyOpen(), '„Weiter“ öffnet die Heldenwahl in der Lobby, die Landung wartet');
ok(warned.some((w) => w.includes('kein WebGL')) && wahl()!.classList.contains('flat') && !wahl()!.classList.contains('gl'), 'ohne WebGL: die Wahl merkt es und zeigt die CSS-Blobs (Klasse „flat“)');
const heroCards = wahl()!.querySelectorAll('[data-hero]');
ok(heroCards.length === 3 && heroCards.every((c) => !!c.querySelector('.hw-css .hw-body')), 'drei Karten, jede mit ihrem CSS-Blob');
const pipCard = heroCards.find((c) => c.dataset.hero === 'pip')!;
pipCard.click();
ok(pipCard.getAttribute('aria-checked') === 'true' && pipCard.classList.contains('on') && game.phase === 'title', 'Antippen wählt PIP (die Landung wartet weiter)');
wahl()!.querySelector('[data-hw-go]')!.click();
ok(currentHero() === 'pip', '„Los“ merkt sich den Helden');
ok(game.phase === 'intro' && live().length === 0, '„Los“ beginnt die Landung, kein Blatt offen');
look();
ok(shown(), 'Landung/Vorführung: der Knopf steht');
ok(fab()!.getAttribute('aria-label') === 'Lauf beenden' && (fab() as unknown as { title: string }).title === 'Lauf beenden' && fab()!.textContent.includes('Beenden') && !!fab()!.querySelector('svg'),
  'Symbol + Wort „Beenden“, aria-label und title „Lauf beenden“ (am Handy steht nur die Tür)');
game.phase = 'play';
look();
ok(shown(), 'Kampf: der Knopf steht');
played.length = 0;
fab()!.click();
ok(!!ask() && game.paused, 'Tippen → Rückfrage, das Spiel ist pausiert');
ok(played[0] === 'tap', 'Klang „tap“ wie die anderen Knöpfe');
ok(ask()!.querySelector('h2')!.textContent === 'Lauf beenden?' && ask()!.textContent.includes('Zurück in die Lobby. Der Lauf zählt nicht weiter.'), 'Rückfrage: „Lauf beenden?“ und „Zurück in die Lobby. Der Lauf zählt nicht weiter.“');
ok(ask()!.querySelector('[data-bn="yes"]')!.textContent.includes('Ja, beenden') && ask()!.querySelector('[data-bn="no"]')!.textContent.includes('Weiterspielen'), 'Knöpfe „Ja, beenden“ und „Weiterspielen“');
ok(ask()!.classList.contains('overlay') && ask()!.classList.contains('sheet') && !!ask()!.querySelector('.card.glass'), 'im Stil der Pause-Karte (Blatt mit Glas-Karte)');
ok(dom.windowListeners('keydown') === keysBefore + 1, 'solange die Rückfrage steht, hört sie auf Esc');
dom.press('Escape');
ok(!ask() && !game.paused && game.phase === 'play', 'Esc = Weiterspielen: Rückfrage weg, das Spiel läuft weiter');
ok(dom.windowListeners('keydown') === keysBefore, 'danach hört keine Taste mehr');
fab()!.click();
ask()!.querySelector('[data-bn="no"]')!.click();
ok(!ask() && !game.paused && live().length === 0, '„Weiterspielen“: Rückfrage weg, nicht pausiert, kein Blatt');
fab()!.click(); fab()!.click();
ok(host.querySelectorAll('.bn-ask').length === 1, 'zweimal getippt: eine Rückfrage');
dom.press('Escape');
ok(!ask() && !game.paused, 'Esc schließt sie');

// ================================================================ the level-up choice
console.log('\n— Level-up-Wahl');
sim.parts.set('schere', 1);
const offers: Offer[] = [{ kind: 'neu', part: 'panzer' }, { kind: 'stufe', part: 'schere', to: 2 }, { kind: 'wert', perk: 'leben' }];
const picked: Offer[] = [];
game.phase = 'levelup';
hud.levelUp(offers, 2, sim, (o) => { picked.push(o); game.phase = 'play'; });
const sheet = live()[0];
ok(!!sheet && sheet.classList.contains('levelup') && hud.blocked, 'die Level-up-Wahl ist offen (das HUD ist gesperrt)');
look();
ok(shown(), 'Level-up-Wahl: der Knopf steht');
clock.tick(400);
fab()!.click();
ok(!!ask() && game.paused && hud.blocked && live().includes(sheet) && !sheet.classList.contains('leave'), 'Rückfrage über der Wahl, das Spiel steht, die Wahl bleibt darunter offen');
clock.tick(1000);
ask()!.querySelector('[data-bn="no"]')!.click();
ok(!ask() && !game.paused && game.phase === 'levelup', '„Weiterspielen“: zurück in der Wahl, nicht pausiert');
ok(live().length === 1 && live()[0] === sheet && hud.blocked && sheet.querySelectorAll('.pick').length === 3 && hudRoot.classList.contains('treasure'), 'dieselbe Wahl ist wieder da: drei Karten, nichts neu aufgebaut, nichts geschlossen');
ok(picked.length === 0, 'nichts wurde gewählt');
sheet.querySelectorAll('.pick')[1].click();
clock.tick(500);
sheet.querySelectorAll('.pick')[2].click();
clock.tick(500);
ok(picked.length === 1 && picked[0] === offers[1], 'die Wahl geht genau einmal durch (ein zweiter Tipp tut nichts)');
ok(!hud.blocked && game.phase === 'play', 'nach der Wahl: Blatt zu, der Kampf läuft weiter');
// a card is chosen and flies off (430 ms, hud.ts levelUp): a tap on "Beenden" in that moment waits, the choice lands once
game.phase = 'levelup';
hud.levelUp(offers, 3, sim, (o) => { picked.push(o); game.phase = 'play'; });
clock.tick(800);
live()[0].querySelectorAll('.pick')[0].click();
fab()!.click();
ok(!ask() && !game.paused, 'eine Karte ist schon gewählt und fliegt ab: „Beenden“ fragt in diesem Moment nicht (die Wahl landet erst)');
clock.tick(500);
ok(picked.length === 2 && picked[1] === offers[0] && game.phase === 'play' && !hud.blocked, 'die Wahl landet genau einmal');
fab()!.click();
ok(!!ask(), 'danach fragt „Beenden“ wieder');
dom.press('Escape');
look();
ok(shown() && game.phase === 'play', 'nach der Mutation steht der Knopf im Kampf');

// ================================================================ the pause
console.log('\n— Pause');
(priv.pauseScreen as () => void).call(hud);
const pause = live()[0];
ok(!!pause && !!pause.querySelector('.pausecard') && game.paused, 'Pause-Karte offen, das Spiel pausiert');
look();
ok(shown(), 'Pause: der Knopf steht (neben ihrem „Zur Lobby“)');
fab()!.click();
ok(!!ask() && game.paused && live().length === 2 && !host.querySelector('[data-lobby-ask]'), 'Beenden zeigt nur seine eigene Rückfrage über der Pause');
ask()!.querySelector('[data-bn="no"]')!.click();
ok(!ask() && game.paused && live()[0] === pause && hud.blocked, '„Weiterspielen“: die Pause-Karte steht weiter, das Spiel bleibt pausiert (wie vorher)');
game.speed = 2; slider.value = '2'; speedOut.textContent = '2×';
fab()!.click();
ask()!.querySelector('[data-bn="yes"]')!.click();
ok(game.lobbies === 1 && game.phase === 'title' && lobbyOpen(), '„Ja, beenden“ aus der Pause: Lobby offen');
ok(!game.paused && game.speed === 1 && slider.value === '1' && speedOut.textContent === '1×', 'nicht pausiert, Tempo 1× (auch der Regler zeigt 1×)');
ok(!ask() && pause.classList.contains('leave'), 'Rückfrage weg, die Pause-Karte geht');
clock.tick(300);
ok(overlays().length === 1 && overlays()[0].classList.contains('lobby'), 'nach dem Ausblenden liegt nur die Lobby da');
look();
ok(!shown(), 'in der Lobby kein Knopf');

// ================================================================ "Ja, beenden" from the level-up choice
console.log('\n— Ja, beenden aus der Level-up-Wahl');
startRun();
clock.tick(700);
game.phase = 'play'; game.speed = 2;
look();
game.phase = 'levelup';
const picked2: Offer[] = [];
hud.levelUp(offers, 3, sim, (o) => { picked2.push(o); });
const sheet2 = live()[0];
clock.tick(800);
fab()!.click();
played.length = 0;
ask()!.querySelector('[data-bn="yes"]')!.click();
ok(played[0] === 'tap', '„Ja, beenden“ klingt „tap“');
ok(game.lobbies === 2 && game.phase === 'title' && lobbyOpen(), 'Lobby offen (das HUD hält nur noch die Lobby)');
ok(sheet2.classList.contains('leave') && !ask(), 'die Wahl blendet aus, die Rückfrage ist weg');
ok(!game.paused && game.speed === 1, 'nicht pausiert, Tempo 1×');
clock.tick(300);
ok(overlays().length === 1 && overlays()[0].classList.contains('lobby') && !host.querySelector('.levelup') && !ask(), 'kein Blatt des Laufs übrig (Wahl und Rückfrage weg)');
ok(!host.contains(sheet2) && /\.overlay\.leave \{[^}]*pointer-events: none/.test(read('src/ui/style.css')), 'die verlassene Wahl ist abgehängt (und nahm schon beim Ausblenden keinen Tipp mehr an)');
clock.tick(600);
ok(picked2.length === 0 && game.phase === 'title', 'nichts wurde gewählt, die Lobby bleibt');
look();
ok(!shown() && dom.windowListeners('keydown') === keysLobby, 'kein Knopf, nur noch die Lobby hört auf Tasten');

// ================================================================ the end screen
console.log('\n— Auswertung');
startRun();
clock.tick(700);
game.phase = 'over';
look();
ok(shown(), 'Ende, bevor die Auswertung kommt: der Knopf steht');
hud.results(sim, true);
look();
ok(!shown() && !!live()[0]?.querySelector('[data-lobby]'), 'über der Auswertung (mit ihrem „Zurück zur Lobby“) ist der Knopf weg');
const result = live()[0];
const leaveResult = result.querySelector('[data-lobby]')!;
ok(leaveResult.textContent === 'Zurück zur Lobby' && !result.querySelector('[data-held]') && result.querySelectorAll('.r-aktionen button').length === 3, 'Ergebnis mit Lobby-Rückweg, ohne Blobwechsel');
const beforeResult = game.lobbies;
const resultStillOpen = () => game.lobbies === beforeResult && game.phase === 'over' && !game.paused
  && hud.blocked && live().length === 1 && live()[0] === result && dom.windowListeners('keydown') === keysBefore;
leaveResult.click();
leaveResult.click();
const question = host.querySelector('[data-lobby-ask]')!;
ok(live().length === 2 && question.querySelector('h2')!.textContent === 'Zurück in die Lobby?' && game.lobbies === beforeResult,
  'Auswertung: zweimal „Zurück zur Lobby“ öffnet nur eine Rückfrage');
question.querySelector('[data-lobby-no]')!.click();
ok(resultStillOpen(), 'Abbrechen lässt genau dieselbe Auswertung offen und entfernt den Tastatur-Listener');
leaveResult.click();
dom.press('Escape');
ok(resultStillOpen(), 'Esc schließt nur die Rückfrage über der Auswertung');
leaveResult.click();
host.querySelector('[data-lobby-ask]')!.click();
ok(resultStillOpen(), 'Tipp daneben lässt die Auswertung offen');
leaveResult.click();
const yes = host.querySelector('[data-lobby-yes]')!;
yes.click();
yes.click();
clock.tick(300);
look();
ok(game.lobbies === beforeResult + 1 && game.phase === 'title' && lobbyOpen() && !shown()
  && dom.windowListeners('keydown') === keysLobby, 'Auswertung: „Ja, zur Lobby“ wechselt genau einmal und räumt die Rückfrage auf');

// ================================================================ Weiter nach einer Einzelmission
game.start();
game.phase = 'over';
const eins = new Sim(7, { station: 'moosmond-1' });
eins.stationErgebnis = stationAbschliessen('moosmond', 1);
hud.results(eins, true);
ok(live()[0].querySelector('[data-weiter]')?.textContent === 'Weiter zu Station 2', 'Eine neu geöffnete Station ist das Weiter-Ziel');
stationAbschliessen('moosmond', 2);
eins.stationErgebnis = stationAbschliessen('moosmond', 1);
hud.results(eins, true);
const zurStation = live()[0].querySelector('[data-weiter]')!;
const vorStation = game.lobbies;
const startsBefore = game.starts;
zurStation.click();
zurStation.click();
clock.tick(700);
ok(game.starts === startsBefore + 1 && aktuelleStartWahl()?.modus === 'einzelmission' && aktuelleStartWahl()?.planet === 'moosmond' && aktuelleStartWahl()?.station === 2 && game.lobbies === vorStation && !lobbyOpen(),
  'Weiter startet Station 2 direkt im Planeten – genau einmal, ohne Lobby');
nimmStart();
game.phase = 'over';
hud.results(eins, false);
const fallback = live()[0].querySelector('[data-weiter]')!;
ok(fallback.textContent === 'Weiter' && fallback.classList.contains('big'), 'Niederlage trotz offener Folgestation: Weiter ohne Stationsziel');
fallback.click();
clock.tick(700);
ok(game.lobbies === vorStation + 1 && lobbyOpen() && !ask() && live()[0].querySelector('.lob-station.sel')?.dataset.nr === '3',
  'Weiter nach Niederlage öffnet die normale Lobby ohne Rückfrage oder alte Vorauswahl');

// ================================================================ Planet abgeschlossen
game.start();
game.phase = 'over';
const weiter = (lauf: InstanceType<typeof Sim>, sieg = true) => {
  hud.results(lauf, sieg);
  return live()[0].querySelector('[data-next-planet]');
};
const boss = new Sim(7, { station: 'moosmond-7' });
ok(!weiter(boss), 'Solange der nächste Planet gesperrt ist, fehlt das Planetenziel');
boss.stationErgebnis = stationAbschliessen('moosmond', 7);
ok(!weiter(boss, false), 'Niederlage beim Boss bietet keinen Planetenwechsel an');
ok(!weiter(new Sim(7, { station: 'moosmond-1' })), 'Normale Station auf abgeschlossenem Planeten bietet keinen Wechsel an');
const letzteStation = stationenVon(planetenAktiv().at(-1)!).at(-1)!;
const letzter = new Sim(7, { station: letzteStation.id });
letzter.stationErgebnis = stationAbschliessen(letzteStation.planet, letzteStation.nr);
ok(letzter.stationErgebnis.planetNeu, 'Die letzte Station schließt den letzten aktiven Planeten ab');
ok(!weiter(letzter) && live()[0].querySelector('[data-weiter]')?.textContent === 'Weiter', 'Nach dem letzten Planeten geht es nicht zum ersten zurück');
const expedition = new Sim(7, { startWahl: { modus: 'expedition', planet: 'moosmond', station: 1 } });
ok(!weiter(expedition), 'Vor dem letzten Expeditionsabschnitt fehlt das Planetenziel');
expedition.stufe = expedition.stufen.gesamt;
ok(weiter(expedition)?.textContent === 'Weiter zu Zuckerfrost', 'Expeditionssieg bietet den nächsten Planeten an');
planetDeaktivieren('zuckerfrost');
// Nach der Änderung der GM-Reihenfolge auch die Freigaben der Lobby aktualisieren.
wendePlanetenAn();
const aktivZiel = weiter(boss)?.textContent;
ok(aktivZiel === 'Weiter zu Glutklumpen', `Aktive Reihenfolge hat Vorrang vor dem gespeicherten Folgeziel (${aktivZiel})`);
planetDeaktivieren('zuckerfrost', false);
wendePlanetenAn();
const zumPlaneten = weiter(boss)!;
ok(zumPlaneten?.classList.contains('big') && zumPlaneten.textContent === 'Weiter zu Zuckerfrost', 'Boss-Sieg zeigt den hervorgehobenen Knopf mit Planetennamen');
const vorher = game.lobbies;
zumPlaneten.click();
zumPlaneten.click();
clock.tick(700);
ok(game.lobbies === vorher + 1 && game.phase === 'title' && lobbyOpen() && overlays().length === 1
  && hud.lobby.planet.id === 'zuckerfrost' && live()[0].querySelector('[data-stage]')?.dataset.planet === 'zuckerfrost'
  && !ask() && dom.windowListeners('keydown') === keysLobby, 'Doppeltipp öffnet nur die Lobby mit Zuckerfrost, ohne Rückfrage oder weitere Listener');
hud.lobby.zeigePlanet('moosmond');
hud.lobby.zeigePlanet('unbekannt');
ok(hud.lobby.planet.id === 'moosmond' && live()[0].querySelector('[data-stage]')?.dataset.planet === 'moosmond',
  'zeigePlanet aktualisiert die offene Lobby und ignoriert unbekannte IDs');

// ================================================================ a GM test run with the live bar
console.log('\n— GM-Testlauf mit Live-Leiste');
const stopLive = mountGmLive(game as never, host as never, { ground: () => [0, 0] });
game.start(true);
clock.tick(700);
game.phase = 'play';
clock.tick(GMLIVE_POLL + 10);
const bar = host.querySelector('.gml');
ok(!!bar && !(bar as unknown as { hidden: boolean }).hidden, 'die Live-Leiste steht im Testlauf');
ok(shown() && fab()!.getAttribute('aria-label') === 'Testlauf beenden', 'der Knopf steht und heißt „Testlauf beenden“');
host.querySelector('.gml [data-gml="open"]')?.click();
{ // das Tempo ist ein Regler (src/ui/gmregler.ts): 3 ins Zahlenfeld tippen
  const f = host.querySelector('.gml [data-rg-feld="tempo"]') as unknown as { value: string; dispatchEvent(e: unknown): void } | null;
  if (f) { f.value = '3'; f.dispatchEvent(new FakeEvent('change')); }
}
ok(game.speed === 3, 'die Leiste stellt 3×');
game.phase = 'levelup';
hud.levelUp(offers, 2, sim, () => {});
clock.tick(800);
fab()!.click();
ok(ask()!.querySelector('h2')!.textContent === 'Testlauf beenden?' && game.paused, 'Rückfrage „Testlauf beenden?“, das Spiel steht');
ask()!.querySelector('[data-bn="no"]')!.click();
ok(!ask() && !game.paused && game.phase === 'levelup' && hud.blocked && !!game.gmRun, '„Weiterspielen“: zurück in der Wahl, der Testlauf läuft weiter');
fab()!.click();
ask()!.querySelector('[data-bn="yes"]')!.click();
ok(game.phase === 'title' && !game.gmRun && lobbyOpen() && !game.paused && game.speed === 1, 'Ja: Lobby, Testlauf zu Ende, nicht pausiert, 1×');
ok(!bar!.parent || (bar as unknown as { hidden: boolean }).hidden, 'die Live-Leiste ist sofort unsichtbar');
clock.tick(GMLIVE_POLL + 10);
ok(!host.querySelector('.gml') && game.speed === 1, 'nach ihrem nächsten Blick hat sie sich ganz abgenommen');
clock.tick(300);
ok(overlays().length === 1 && overlays()[0].classList.contains('lobby') && !shown(), 'nur die Lobby, kein Knopf');
stopLive();

// ================================================================ nothing keeps running
console.log('\n— Abbau');
// the lobby that is open has its own keys and timers; the button takes away exactly its one look-timer
const before = clock.pending, keysOpen = dom.windowListeners('keydown');
stop();
ok(!fab() && !ask() && clock.pending === before - 1 && dom.windowListeners('keydown') === keysOpen, 'abgenommen: kein Knopf, sein Zeitgeber weg, keine Taste mehr von ihm');

// ================================================================ wiring and look
console.log('\n— Einbau und Ebenen');
const css = read('src/ui/beenden.css'), style = read('src/ui/style.css'), main = read('src/main.ts');
const z = (src: string, sel: RegExp) => Number(new RegExp(`${sel.source}\\s*\\{[^}]*?z-index:\\s*(\\d+)`).exec(src)?.[1] ?? NaN);
const zFab = z(css, /\.bn-fab/), zAsk = z(css, /\.overlay\.bn-ask/), zSheet = z(style, /\n\.overlay/);
const zGmt = z(read('src/ui/gmtest.css'), /\.gmt/), zGml = z(read('src/ui/gmlive.css'), /\.gml/);
ok(zFab > zSheet && zFab > zGmt && zFab > zGml && zAsk > zFab, `Ebenen: Knopf ${zFab} über Blättern ${zSheet} und GM-Leisten ${zGmt}/${zGml}, Rückfrage ${zAsk} darüber`);
ok(/\.bn-fab\[hidden\]\s*\{\s*display:\s*none/.test(css) && /\.bn-word\s*\{[^}]*display:\s*none/.test(css) && /@media \(min-width: 560px\)[^@]*\.bn-word\s*\{\s*display:\s*inline/.test(css),
  'Handy: nur die Tür, ab 560 px mit Wort; verborgen heißt wirklich weg');
// Gespräch 10, Schritt 4: oben links steht nur noch die Einstellungs-Kugel; „Beenden“ hat seinen Platz (.bn-platz) gleich daneben in der Leiste oben
ok(/#app \.bn-fab \{ left: calc\(env\(safe-area-inset-left, 0px\) \+ 60px\); top: calc\(var\(--safe-t\) \+ 12px\); \}/.test(style) && /\.top \{ position: absolute; left: calc\(env\(safe-area-inset-left, 0px\) \+ 10px\)/.test(style)
  && /\.top-main \{[^}]*gap: 6px/.test(style) && /\.orb \{ width: 44px; height: 44px;/.test(style) && /\.bn-platz \{[^}]*width: 40px; height: 40px/.test(style)
  && /@media \(min-width: 560px\) \{\s*\.bn-platz \{ width: 116px; \}/.test(style) && /data-a="settings"[^\n]*\n\s*<span class="bn-platz"/.test(read('src/ui/hud.ts')),
  'Platz: in der Leiste oben gleich rechts neben der Einstellungs-Kugel (10 + 44 + 6 = 60 px), die Lücke dort hält ihn frei (ab 560 px breiter fürs Wort)');
ok(/import \{ mountBeenden \} from '\.\/ui\/beenden\.ts'/.test(main) && /mountBeenden\(game, host\)/.test(main), 'main.ts hängt den Knopf ein');
ok(/toLobby\(planet\?: string\) \{\s*this\.gmRun = null;\s*if \(planet\) this\.hud\.lobby\.zeigePlanet\(planet\);\s*this\.newSim\(this\.lobbyPlanet\(\)\);[\s\S]{0,200}this\.phase = 'title'/.test(read('src/game/game.ts')), 'game.ts: toLobby beendet den Testlauf und geht in die Phase der Lobby');

console.log(bad ? `\n${bad} von ${good + bad} Prüfungen fehlgeschlagen` : `\nBeenden: alle ${good} Prüfungen in Ordnung`);
process.exit(bad ? 1 : 0);
