/** Die GM-Seiten „Planeten“, „Artefakte“, „Testprofile & Seed“ und „Freischaltungen“ (Gespräch 1, Welle 2) echt in Node, auf dem kleinen
 * Browser-Ersatz (tools/minidom.mts) mit einem Speicher, der behält, was geschrieben wird. Je Seite ein Teil in tools/gmseiten/<name>.mts
 * (`pruefe(c)`): öffnen, bedienen (Werte ändern → die Daten ändern sich, bereinigt und gespeichert), schließen (danach lauscht nichts mehr).
 * Dazu der Baukasten (src/ui/gmseite.ts) und die neuen Kacheln im GM-Bereich (src/ui/gm.ts).
 * Die HUD (src/ui/hud.ts) wird hier nicht geladen: sie zieht spiel-kit und three mit; die Wege hinein prüft der Bereich selbst (Kacheln, Rückrufe). */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    // falls doch etwas das geteilte spiel-kit (TypeScript in node_modules) lädt: Node entfernt dort die Typen nicht von selbst
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock, store } = dom;
// three meldet sich vielleicht einmal wegen WebGL; das ist hier erwartet
const warn = console.warn;
console.warn = () => {};

const winOn = new Map<string, ((ev: unknown) => void)[]>();
{
  const w = (globalThis as Record<string, unknown>).window as { addEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void; removeEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void };
  const add = w.addEventListener, rem = w.removeEventListener;
  w.addEventListener = (t, f, o) => { winOn.set(t, [...(winOn.get(t) ?? []), f]); add(t, f, o); };
  w.removeEventListener = (t, f, o) => { winOn.set(t, (winOn.get(t) ?? []).filter((x) => x !== f)); rem(t, f, o); };
}
const letGo = () => { for (const f of [...(winOn.get('pointerup') ?? [])]) f(new FakeEvent('pointerup')); };

const audio = {
  sfxOn: true, musicOn: false, volume: 0.8, context: null as null | { state: string },
  played: [] as (string | number)[][],
  play(name: string, ...r: number[]) { this.played.push([name, ...r]); },
  setSfx(v: boolean) { this.sfxOn = v; }, setMusic(v: boolean) { this.musicOn = v; }, setVolume(v: number) { this.volume = v; },
  unlock() { this.context = { state: 'running' }; },
};
const fx = new Proxy({}, { get: () => () => {} });
const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: () => 'sp.png',
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png', schimmerfalter: 'sf.png', schimmerlaeufer: 'sl.png', schimmerkriecher: 'sk.png' },
};
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nichts für ${sel}`); return e; };
const off = (el: FakeEl) => el.hasAttribute('disabled') || el.disabled;

// die Speicher frisch laden (mit dem Ersatz-Speicher)
const P = await import('../src/game/planetprofile.ts');
const E = await import('../src/game/encounters.ts');
const F = await import('../src/game/freischalt.ts');
P.loadPlanets(globalThis.localStorage as Storage);
E.loadEncounters(globalThis.localStorage as Storage);
F.ladeFreischalt(globalThis.localStorage as Storage);

/** eine Seite in ein neues Overlay bauen; `backs` zählt die Wege zurück */
function mount(cls: string, fn: (root: HTMLElement, back: () => void) => () => void) {
  const root = new FakeEl('div');
  root.className = `overlay gm gm-beg ${cls}`;
  dom.body.appendChild(root);
  let backs = 0, stop: () => void = () => {}, built = true;
  try { stop = fn(root as unknown as HTMLElement, () => { backs++; }); } catch (e) { built = false; console.error(e); }
  return {
    root, built, get backs() { return backs; },
    stop() { stop(); root.remove(); },
    tap(sel: string) { const e = q(root, sel); e.click(); return e; },
    hold(sel: string, ms: number) { q(root, sel).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 })); clock.tick(ms); letGo(); },
    type(sel: string, v: string, commit = true) { const i = q(root, sel); (i as unknown as { value: string }).value = v; i.dispatchEvent(new FakeEvent('input')); if (commit) i.dispatchEvent(new FakeEvent('change')); },
    key(k: string, target?: FakeEl) { dom.press(k, target ?? (dom.body as FakeEl)); },
  };
}
export type Mounted = ReturnType<typeof mount>;
export interface Ctx {
  ok: typeof ok; read: typeof read; q: typeof q; off: typeof off; letGo: typeof letGo;
  dom: typeof dom; clock: typeof clock; store: typeof store; audio: typeof audio; fx: typeof fx; art: typeof art;
  FakeEl: typeof FakeEl; FakeEvent: typeof FakeEvent; mount: typeof mount;
  /** Fenster-Zuhörer je Art (nach dem Schließen dürfen keine übrig sein) */
  winCount(t: string): number;
  /** ein Ereignis an alle Fenster-Zuhörer dieser Art (Ziehen: pointermove / pointerup mit clientX) */
  winFire(t: string, ev: InstanceType<typeof FakeEvent>): void;
}
const c: Ctx = { ok, read, q, off, letGo, dom, clock, store, audio, fx, art, FakeEl, FakeEvent, mount, winCount: (t) => (winOn.get(t) ?? []).length,
  winFire: (t, ev) => { for (const f of [...(winOn.get(t) ?? [])]) f(ev); } };

// ---------------------------------------------------------------- der Baukasten und die Kacheln im GM-Bereich
{
  const gm = await import('../src/ui/gm.ts');
  const calls: string[] = [];
  const m = mount('gm-area', (root, back) => gm.mountGmArea(root, {
    audio: audio as never, fx: fx as never, back,
    monster: () => calls.push('monster'), encounters: () => calls.push('enc'), pois: () => calls.push('pois'), character: () => calls.push('char'), kampf: () => calls.push('kampf'),
    planeten: () => calls.push('planeten'), artefakte: () => calls.push('artefakte'), profile: () => calls.push('profile'), freischalt: () => calls.push('freischalt'),
    logout: () => calls.push('logout'),
  }));
  ok(m.built && !m.root.querySelector('.gm-later'), 'GM-Bereich baut sich; der Platzhalter „Weitere Balance-Regler – kommen bald“ ist weg');
  for (const k of ['planeten', 'artefakte', 'profile', 'freischalt', 'pois']) { m.tap(`[data-gm="${k}"]`); }
  ok(calls.join(',') === 'planeten,artefakte,profile,freischalt,pois', `die fünf Kacheln öffnen ihre Seite (${calls.join(', ')})`);
  // andere Gespräche ergänzen hier auch Kacheln: nur prüfen, dass alle Kacheln Knöpfe sind und die fünf geprüften dabei
  ok(m.root.querySelectorAll('.gm-tile').length >= 9 && m.root.querySelectorAll('.gm-tile').every((t) => t.tag === 'button'), `${m.root.querySelectorAll('.gm-tile').length} Kacheln, alle sind Knöpfe`);
  m.stop();
}

for (const name of ['planeten', 'artefakte', 'profile', 'freischalt', 'namen']) {
  console.log(`\n—— ${name}`);
  let mod: { pruefe(c: Ctx): Promise<void> | void } | null = null;
  try { mod = await import(`./gmseiten/${name}.mts`); } catch (e) { console.error(e); }
  if (!mod) { ok(false, `tools/gmseiten/${name}.mts fehlt oder lädt nicht`); continue; }
  try { await mod.pruefe(c); } catch (e) { console.error(e); ok(false, `${name}: die Prüfung brach mit einem Fehler ab`); }
  // nach jeder Seite: nichts lauscht mehr am Fenster, keine Uhr läuft
  ok(['pointerup', 'pointermove', 'pointercancel', 'keydown', 'resize'].every((t) => c.winCount(t) === 0) && dom.windowListeners('keydown') === 0 && !dom.body.querySelector('.al-lage'), `${name}: geschlossen, nichts lauscht mehr am Fenster, keine Auswahlliste offen`);
  clock.tick(10_000);
  ok(clock.pending === 0, `${name}: geschlossen, keine Uhr läuft mehr (${clock.pending})`);
}

// ---------------------------------------------------------------- die Wege über die echte HUD (src/ui/hud.ts; spiel-kit wird oben entschärft)
{
  console.log('\n—— Wege über die HUD');
  const err = console.error;
  const quiet = <T,>(fn: () => T): T => { console.error = () => {}; try { return fn(); } finally { console.error = err; } };
  try {
    const gm = await import('../src/ui/gm.ts');
    const { Lobby } = await import('../src/ui/lobby.ts');
    const { Hud } = await import('../src/ui/hud.ts');
    const app = new FakeEl('div'); dom.body.appendChild(app);
    const hudRoot = new FakeEl('div'); app.appendChild(hudRoot);
    let starts = 0;
    const handlers = { start() { starts++; }, heal() {}, split() {}, command() {}, pause() {}, speed() {}, restart() {}, quality() {}, lobby() {} };
    const hud = Object.create(Hud.prototype) as Record<string, unknown> & InstanceType<typeof Hud>;
    const priv = hud as unknown as Record<string, unknown>;
    Object.assign(priv, { root: hudRoot, fx, audio, art, h: handlers, overlay: null, unmount: null, sim: undefined, refs: {}, buildKey: '' });
    priv.lobby = new Lobby({ audio: audio as never, fx: fx as never, art: art as never, hooks: { start() {}, gm() {}, settings() {}, help() {}, page() {} } });
    const live = () => app.children.filter((x) => x.classList.contains('overlay') && !x.classList.contains('leave'));
    const find = (cls: string) => live().find((x) => x.classList.contains(cls));
    const btn = (root: FakeEl | undefined, text: string) => root?.querySelectorAll('button').find((b) => b.textContent.includes(text));
    ok(await gm.gmTry('2580') === 'ok', 'Gerät entsperrt (Code 2580)');
    quiet(() => (priv.gmArea as () => void).call(hud));
    const kacheln: [string, string][] = [['planeten', 'gm-pla'], ['artefakte', 'gm-artefakte'], ['profile', 'gm-profile'], ['freischalt', 'gm-freischalt'], ['pois', 'gm-pois']];
    for (const [k, cls] of kacheln) {
      quiet(() => q(find('gm-area')!, `[data-gm="${k}"]`).click());
      const p = find(cls);
      ok(!!p && !find('gm-area') && p.dataset.fromLobby === 'gm' && dom.windowListeners('keydown') === 1, `Kachel „${k}“ öffnet ihre Seite (nur ein Tasten-Zuhörer)`);
      dom.press('Escape');
      ok(!!find('gm-area') && !find(cls), `„${k}“: Esc führt zurück in den GM-Bereich`);
    }
    // Planeten → „Werte bearbeiten“ → Werkstatt auf dieser Art → „Zurück“ → wieder der Planet
    quiet(() => q(find('gm-area')!, '[data-gm="planeten"]').click());
    let pla = find('gm-pla');
    const karte = pla?.querySelectorAll('[data-act]').find((b) => b.textContent.includes('Glutklumpen'));
    if (karte) quiet(() => karte.click());
    pla = find('gm-pla');
    const reiter = pla?.querySelectorAll('[data-act="tab"], [data-act]').find((b) => /^Gegner/.test(b.textContent.trim()));
    if (reiter) quiet(() => reiter.click());
    const werte = btn(find('gm-pla'), 'Werte bearbeiten');
    ok(!!werte, 'Planeten: Glutklumpen offen, Knopf „Werte bearbeiten“ da');
    if (werte) {
      quiet(() => werte.click());
      const w = live().find((x) => !!x.querySelector('.werk'));
      ok(!!w && w.dataset.fromLobby === 'gm-planeten' && w.dataset.planet === 'glutklumpen' && q(w, '.werk').classList.contains('detail'), '„Werte bearbeiten“ öffnet die Alien-Werkstatt gleich auf der Art (Ansicht „Genauer“)');
      const det = w ? q(w, '.werk') : null;
      { const miss = ['Tempo', 'Reichweite', 'Angriffspause', 'Kampfart', 'Leben', 'Schaden'].filter((s) => !det?.textContent.includes(s)); if (miss.length) console.log('   fehlt:', miss.join(', '), '| Text:', det?.textContent.slice(0, 600));
      ok(!!det && !miss.length, 'Werkstatt: Leben, Schaden, Tempo, Reichweite, Angriffspause und Kampfart einstellbar'); }
      if (w) quiet(() => q(w, '[data-back]').click());
      const back = find('gm-pla');
      ok(!!back && !live().some((x) => !!x.querySelector('.werk')) && back.textContent.includes('Glutklumpen'), '„Zurück“ in der Werkstatt (Ansicht „Genauer“) führt mit einem Tipp zurück zu Glutklumpen');
    }
    // Testlauf: die HUD schließt die Seite und startet das Spiel
    const P2 = await import('../src/game/planetprofile.ts');
    const test = btn(find('gm-pla'), 'Testlauf');
    ok(!!test, 'Planeten: Knopf „Testlauf starten“ da');
    if (test) {
      quiet(() => test.click());
      ok(starts === 1 && !find('gm-pla') && !find('gm-area') && P2.peekTestRun()?.planet === 'glutklumpen', `„Testlauf starten“: Seite zu, Spiel gestartet, Testlauf Glutklumpen (${JSON.stringify(P2.peekTestRun())})`);
    }
    P2.clearTestRun();
    quiet(() => (priv.close as (r: boolean, b: boolean) => void).call(hud, false, false));
    clock.tick(2000);
    ok(live().length === 0 && dom.windowListeners('keydown') === 0, 'HUD: am Ende ist nichts offen und nichts lauscht');
    gm.gmLogout();
    P2.resetPlanets();
  } catch (e) { console.error(e); ok(false, 'Wege über die HUD: Abbruch mit Fehler'); }
}

// ---------------------------------------------------------------- gmseite.css
{
  const css = read('src/ui/gmseite.css').replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of css) { if (ch === '{') depth++; else if (ch === '}') depth--; if (depth < 0) break; }
  ok(depth === 0, 'gmseite.css: Klammern gehen auf');
}

console.warn = warn;
console.log(`\n${bad ? '✗' : '✓'} gmseiten-check: ${good} von ${good + bad} Prüfungen gut`);
if (bad) process.exit(1);
