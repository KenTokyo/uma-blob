/** Prüfung „Vollzugriff“ (Gespräch 6, Schritt 1: src/game/gmrechte.ts, Haken in src/game/freischalt.ts, src/ui/gm.ts, src/ui/gmfreischalt.ts).
 * Ohne Browser, auf dem kleinen Ersatz-DOM (tools/minidom.mts) mit einem Speicher, der behält, was geschrieben wird.
 *  - Spieler (nicht entsperrt): nichts ändert sich – Werk-Planeten wie vorher, ein gespeicherter Freischalt-Stand wirkt wie vorher, auch mit Schalter an
 *  - GM + Vollzugriff an (Standard): alle Planeten offen, `canStart` überall, die echte Lobby zeigt kein Schloss; der Freischalt-Satz und sein Speicher
 *    bleiben unberührt, `planetOffen` bleibt der Spieler-Stand
 *  - GM + aus: der Freischalt-Stand; wieder an: alle offen; der Schalter steht in `ab.gmrechte.v1` (nur „aus“ wird gespeichert)
 *  - Abmelden: sofort Spieler-Stand; wieder anmelden: sofort alles offen
 *  - kaputter / fremder / verweigerter Speicher → Standard an (bzw. hält für diesen Besuch)
 *  - GM-Bereich: Schalter „Vollzugriff“ da, Tippen schaltet um (aria-checked, Speicher, Planeten); gm.css gestaltet ihn
 *  - Seite „Freischaltungen“: Hinweis nur bei Vollzugriff, ihre Planeten-Schalter zeigen und ändern den Spieler-Stand
 *  - kein Import-Kreis: gmrechte.ts importiert nichts. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { FakeEl, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { store } = dom;
const settle = async (cond: () => boolean) => { for (let i = 0; i < 400 && !cond(); i++) await new Promise((r) => setImmediate(r)); return cond(); };

// ---------------------------------------------------------------- ohne Anmeldung, ohne gm.ts: gmrechte allein
const R = await import('../src/game/gmrechte.ts');
const F = await import('../src/game/freischalt.ts');
const L = await import('../src/ui/lobbydata.ts');
ok(!/^\s*import\s/m.test(read('src/game/gmrechte.ts')), 'gmrechte.ts importiert nichts (kein Kreis mit freischalt.ts / gm.ts / lobbydata.ts)');
ok(R.GMRECHTE_KEY === 'ab.gmrechte.v1' && R.vollzugriffSchalter() && !R.gmVollzugriff(), 'Standard: Schalter an, aber ohne Anmeldung kein Vollzugriff');

const WERK = L.PLANETS.map((p) => p.open);
const stand = () => L.PLANETS.map((p) => p.open);
const gleich = (a: boolean[], b: boolean[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const spieler = () => L.PLANETS.map((p) => F.planetOffen(p.id));
const alleOffen = () => L.PLANETS.every((p) => p.open && L.canStart(p));
ok(WERK.some((o) => !o) && WERK.some((o) => o), `ab Werk: ${WERK.filter(Boolean).length} von ${WERK.length} Planeten offen (die Prüfung hat Gesperrte zu öffnen)`);

F.ladeFreischalt(globalThis.localStorage);
ok(gleich(stand(), WERK) && gleich(spieler(), WERK), 'Spieler, nichts gespeichert: die Lobby-Planeten wie ab Werk');

// ---------------------------------------------------------------- jetzt mit dem echten gm.ts
const gm = await import('../src/ui/gm.ts');
ok(!gm.gmUnlocked() && !R.gmVollzugriff() && gleich(stand(), WERK), 'gm.ts geladen, Gerät gesperrt: kein Vollzugriff, Planeten wie ab Werk');

// ein Spieler mit Fortschritt (Vorlage „Mitte“: drei Planeten offen)
F.speichereFreischalt(F.vorlage('mitte'));
const MITTE = spieler();
const setText = () => JSON.stringify(F.freischalt());
const SATZ = setText(), GESPEICHERT = store.get(F.FREISCHALT_KEY);
ok(!gleich(MITTE, WERK) && MITTE.some((o) => !o) && gleich(stand(), MITTE), 'Spieler mit Freischalt-Stand „Mitte“: die Lobby zeigt genau diesen Stand');
R.setzeVollzugriff(true);
ok(gleich(stand(), MITTE) && !R.gmVollzugriff(), 'Spieler: der Schalter allein öffnet nichts');

// ---------------------------------------------------------------- anmelden
ok(await gm.gmTry('2580') === 'ok' && gm.gmUnlocked(), 'Anmelden mit 2580');
ok(R.gmVollzugriff() && alleOffen(), 'GM + Vollzugriff (Standard an): alle Planeten offen, „Starten“ überall');
ok(setText() === SATZ && store.get(F.FREISCHALT_KEY) === GESPEICHERT && gleich(spieler(), MITTE), 'der Freischalt-Satz und sein Speicher bleiben unberührt, planetOffen = Spieler-Stand');
ok(store.get(R.GMRECHTE_KEY) === undefined, 'Schalter an: nichts gespeichert');

// eine Änderung am Freischalt-Stand während Vollzugriff: wirkt auf den Satz, die Lobby bleibt ganz offen
const zu = L.PLANETS.find((p, i) => MITTE[i] && i > 0)!;
F.aendereFreischalt((d) => { d.planeten[zu.id] = false; });
ok(!F.planetOffen(zu.id) && alleOffen(), `GM sperrt „${zu.id}“ für Spieler: im Satz gesperrt, in der Lobby trotzdem offen`);
F.speichereFreischalt(JSON.parse(SATZ));

// ---------------------------------------------------------------- umschalten
R.setzeVollzugriff(false);
ok(!R.gmVollzugriff() && gleich(stand(), MITTE), 'GM + Vollzugriff aus: die Lobby zeigt den Freischalt-Stand');
ok(store.get(R.GMRECHTE_KEY) === JSON.stringify({ v: 1, voll: false }), 'aus steht im Speicher (ab.gmrechte.v1)');
R.setzeVollzugriff(true);
ok(alleOffen() && store.get(R.GMRECHTE_KEY) === undefined, 'wieder an: alle offen, Eintrag weg');

// ---------------------------------------------------------------- die echte Lobby
const { Lobby } = await import('../src/ui/lobby.ts');
const audio = { sfxOn: false, musicOn: false, volume: 0.8, context: null, play() {}, setSfx() {}, setMusic() {}, setVolume() {}, unlock() {} };
const fx = new Proxy({}, { get: () => () => {} });
const art = { hero: 'h.png', heroWith: () => 'h2.png', speciesWith: () => 's.png', species: {} };
const lobbyZeigt = () => {
  const root = new FakeEl('div'); root.className = 'overlay lobby'; dom.body.appendChild(root);
  const lob = new Lobby({ audio: audio as never, fx: fx as never, art: art as never, hooks: { start() {}, gm() {}, settings() {}, help() {}, page() {} } });
  const warn = console.warn; console.warn = () => {};
  let stop = () => {};
  try { stop = lob.mount(root, true); } finally { console.warn = warn; }
  const shut = root.querySelectorAll('.lob-dot.shut').length, dots = root.querySelectorAll('.lob-dot').length;
  stop(); root.remove();
  return { shut, dots };
};
{ const z = lobbyZeigt(); ok(z.dots === L.PLANETS.length && z.shut === 0, `die echte Lobby (GM, Vollzugriff): ${z.dots} Punkte, keiner gesperrt`); }

// ---------------------------------------------------------------- abmelden / anmelden
gm.gmLogout();
ok(!gm.gmUnlocked() && !R.gmVollzugriff() && gleich(stand(), MITTE), 'Abmelden: sofort der Spieler-Stand');
{ const z = lobbyZeigt(); ok(z.shut === MITTE.filter((o) => !o).length, `die echte Lobby nach dem Abmelden: ${z.shut} gesperrt wie im Freischalt-Stand`); }
ok(R.vollzugriffSchalter(), 'der Schalter bleibt dabei an (gilt beim nächsten Anmelden)');
ok(await gm.gmTry('2580') === 'ok' && alleOffen(), 'wieder anmelden: sofort alles offen');

// ---------------------------------------------------------------- kaputter Speicher
for (const [name, text] of [['kaputt', '{voll:'], ['Text', '"aus"'], ['null', 'null'], ['Zahl statt false', '{"v":1,"voll":0}'], ['Liste', '[false]'], ['leer', '']] as const) {
  store.set(R.GMRECHTE_KEY, text);
  ok(R.vollzugriffSchalter() && R.gmVollzugriff(), `Speicher „${name}“: Standard an`);
}
store.delete(R.GMRECHTE_KEY);
{
  const echt = globalThis.localStorage;
  const nein = () => { throw new Error('gesperrt'); };
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: nein, setItem: nein, removeItem: nein }, configurable: true, writable: true });
  ok(R.vollzugriffSchalter(), 'Speicher verweigert: an');
  R.setzeVollzugriff(false);
  ok(!R.vollzugriffSchalter(), 'Speicher verweigert: „aus“ hält für diesen Besuch');
  R.setzeVollzugriff(true);
  Object.defineProperty(globalThis, 'localStorage', { value: echt, configurable: true, writable: true });
  ok(R.vollzugriffSchalter() && gm.gmUnlocked() && alleOffen(), 'Speicher wieder da: an, angemeldet, alles offen');
}
// ein Zuhörer, der wirft, hält die anderen nicht auf
{ let n = 0; const a = R.onVollzugriff(() => { throw new Error('x'); }), b = R.onVollzugriff(() => { n++; }); R.gmRechteGeaendert(); a(); b(); ok(n === 1, 'ein werfender Zuhörer hält die anderen nicht auf'); }

// ---------------------------------------------------------------- GM-Bereich: der Schalter
{
  const html = gm.gmAreaHtml();
  ok(/data-gm="voll"/.test(html) && /role="switch"/.test(html) && /aria-checked="true"/.test(html) && html.includes('Vollzugriff') && html.includes('Alle Planeten offen, solange du angemeldet bist.'), 'GM-Bereich: Schalter „Vollzugriff“ mit Satz, an');
  const root = new FakeEl('div'); root.className = 'overlay gm gm-area'; dom.body.appendChild(root);
  let logout = 0;
  const stop = gm.mountGmArea(root as never, { audio: audio as never, fx: fx as never, back() {}, monster() {}, encounters() {}, character() {}, logout() { logout++; } });
  const sw = () => root.querySelector('[data-gm="voll"]')!;
  sw().click();
  ok(sw().getAttribute('aria-checked') === 'false' && !sw().classList.contains('on') && !R.vollzugriffSchalter() && gleich(stand(), MITTE), 'Tippen: aus – Knopf, Speicher und Planeten (Spieler-Stand)');
  sw().click();
  ok(sw().getAttribute('aria-checked') === 'true' && sw().classList.contains('on') && alleOffen(), 'nochmal Tippen: an – alles offen');
  stop(); root.remove();
  const css = read('src/ui/gm.css');
  ok(/\.gm-voll\b/.test(css) && /\.gm-knob\b/.test(css), 'gm.css gestaltet .gm-voll und .gm-knob');
}

// ---------------------------------------------------------------- Seite „Freischaltungen“: der Hinweis
{
  const { mountGmFreischalt } = await import('../src/ui/gmfreischalt.ts');
  const seite = () => {
    const root = new FakeEl('div'); root.className = 'overlay gm gm-beg gm-freischalt'; dom.body.appendChild(root);
    const stop = mountGmFreischalt(root as never, { audio: audio as never, fx: fx as never, back() {} });
    return { root, stop: () => { stop(); root.remove(); } };
  };
  let s = seite();
  const tab = s.root.querySelector('.gb-tab[data-v="planeten"]');
  if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
  ok(!!s.root.querySelector('[data-vollzugriff]'), 'Freischaltungen (GM, an): Hinweis „Vollzugriff ist an“ steht da');
  const sw = s.root.querySelector(`.gb-switch[data-t="${zu.id}"]`);
  ok(!!sw && sw.getAttribute('aria-checked') === String(F.planetOffen(zu.id)), 'die Planeten-Schalter zeigen den Spieler-Stand (nicht „alles offen“)');
  sw?.click();
  ok(!F.planetOffen(zu.id) && alleOffen(), 'ein Schalter dort ändert den Spieler-Stand, die Lobby bleibt unter Vollzugriff offen');
  s.stop();
  F.speichereFreischalt(JSON.parse(SATZ));
  R.setzeVollzugriff(false);
  s = seite();
  ok(!s.root.querySelector('[data-vollzugriff]'), 'Vollzugriff aus: kein Hinweis');
  s.stop();
  R.setzeVollzugriff(true);
  gm.gmLogout();
  s = seite();
  ok(!s.root.querySelector('[data-vollzugriff]'), 'abgemeldet: kein Hinweis');
  s.stop();
}

// ---------------------------------------------------------------- aufräumen: wie ein frisches Spieler-Gerät
F.freischaltZurueck();
ok(!gm.gmUnlocked() && gleich(stand(), WERK) && store.get(F.FREISCHALT_KEY) === undefined && store.get(R.GMRECHTE_KEY) === undefined, 'am Ende: Spieler, Werk, nichts gespeichert');
await settle(() => true);

console.log(bad ? `\n${bad} Prüfung(en) rot` : '\nalles grün');
process.exit(bad ? 1 : 0);
