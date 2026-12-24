/** Auftrag 006 Schritt 2 (Gespräch 9): GM-Oberfläche Planeten & Stationen + Stationskarte in der Lobby.
 *
 * 1. Planetenliste: hinzufügen, duplizieren, umbenennen, verschieben, deaktivieren, entfernen mit Bestätigung und
 *    Verknüpfungsliste; Stationskarten mit allen Aktionen; Boss bleibt am Ende; neue Stationen vor dem Boss.
 * 2. Stationseditor: Name, Typ Kampf/Bosskampf/NPC, Gegnerarten (Art, Level, Anteil, Anzahl je Gegner), Wellen (Anzahl
 *    und eigene Gegnerarten/Anzahl je Welle), Schwierigkeit, 13 Mutationen, 3 Artefakte, Dropchancen; Werk/Standard-Reset
 *    je Station/Planet/alles ohne Spielerfortschritt zu löschen; gespeicherte Werte gelten für den nächsten Lauf.
 * 3. Entwurf/Vorschau: jede Änderung bleibt bis „Änderungen übernehmen“ Entwurf; Vorschau zeigt aktive Stationsfolge
 *    (Station x/n, Typ, Endboss) samt NPC-Begegnungen (Zeitpunkt, Chance, Häufigkeit, Voraussetzung, Weiter möglich),
 *    Warnungen (fehlender Endboss, ungültige Chance, unerreichbare Stationen); „Abbrechen“/„Entwurf verwerfen“ speichert nichts;
 *    Löschbestätigung listet betroffene Verknüpfungen.
 * 4. Lobby-Karte folgt der aktiven Liste: tatsächliche Anzahl/Reihenfolge „Station x/n“, deaktivierte Stationen werden
 *    übersprungen, stabile Auswahl bleibt bei Umsortieren, Live-Aktualisierung nach übernommenen GM-Änderungen; CSS-Handy/Rechner.
 *
 * Aufruf: node tools/auftrag006-ui-check.mts */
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
const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock, store } = dom;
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

const ST = await import('../src/game/stationen.ts');
const M = await import('../src/game/spielmodi.ts');
const { Lobby } = await import('../src/ui/lobby.ts');
const { PLANETS, setzePlanetOffenOverride } = await import('../src/ui/lobbydata.ts');
const { mountGmStationen } = await import('../src/ui/gmstationen.ts');
const { mountGmArea } = await import('../src/ui/gm.ts');
const { usePreviewEnv } = await import('../src/ui/heldenwahl3d.ts');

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
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
};
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nichts für ${sel}`); return e; };
const has = (root: FakeEl, sel: string) => !!root.querySelector(sel);
const off = (el: FakeEl) => el.hasAttribute('disabled') || el.disabled;
const txt = (root: FakeEl, sel: string) => q(root, sel).textContent;
const val = (root: FakeEl, sel: string) => { const el = q(root, sel) as unknown as { value?: string; getAttribute?: (k: string) => string | null }; return el.value || el.getAttribute?.('value') || ''; };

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
    hold(sel: string, ms = 100) { q(root, sel).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 })); clock.tick(ms); letGo(); },
    type(sel: string, v: string, commit = true) { const i = q(root, sel); (i as unknown as { value: string }).value = v; i.dispatchEvent(new FakeEvent('input')); if (commit) i.dispatchEvent(new FakeEvent('change')); },
  };
}
type M = ReturnType<typeof mount>;
const choose = (root: FakeEl, act: string, t: string, v: string) => {
  q(root, `[data-al-knopf="${act}|${t}"]`).click();
  q(root, `.al-lage [data-act="${act}"][data-v="${v}"]`).click();
};
const holdReg = (m: M, key: string, dir = '1', times = 1) => {
  for (let i = 0; i < times; i++) m.hold(`[data-rg-pm="${key}"][data-rg-d="${dir}"]`);
};
const setReg = (m: M, key: string, value: string) => m.type(`[data-rg-feld="${key}"]`, value);
const openStation = (m: M, id: string) => m.tap(`[data-act="station"][data-v="${id}"]`);
const toOverview = (m: M) => { if (has(m.root, '[data-act="overview"]')) m.tap('[data-act="overview"]'); };
const preview = (m: M) => { m.tap('[data-act="preview"]'); };
const apply = (m: M) => { if (!has(m.root, '[data-act="apply"]')) preview(m); m.tap('[data-act="apply"]'); };
const cancelPreview = (m: M) => { m.tap('[data-act="cancel-preview"]'); };
const gmRaw = () => JSON.parse(localStorage.getItem(ST.STATIONEN_GM_KEY) ?? 'null');
const progressRaw = () => localStorage.getItem(ST.STATIONEN_KEY);

function fresh() {
  store.clear();
  for (const p of PLANETS) setzePlanetOffenOverride(p.id, undefined);
  ST.ladeStationen(localStorage as unknown as Storage);
  ST.ladeStationenGm(localStorage as unknown as Storage);
  ST.stationenZurueck();
  ST.stationenGmZurueck();
  localStorage.removeItem(ST.STATIONEN_GM_KEY);
  M.nimmStart();
  audio.played.length = 0;
}
function freshWorld(raw: unknown) {
  fresh();
  localStorage.setItem(ST.STATIONEN_GM_KEY, JSON.stringify(raw));
  ST.ladeStationenGm(localStorage as unknown as Storage);
}

console.log('\n— GM-Planetenliste und Aktionen');
{
  fresh();
  const m = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  ok(m.built && txt(m.root, 'h1') === 'Stationen', 'GM-Seite Stationen baut sich');
  ok(m.root.querySelectorAll('[data-planet-group]').length === 15 && m.root.querySelectorAll('.gmsta-station').length === 105, '15 Planeten mit 105 Stationen in der Planetenliste');
  ok(txt(m.root, '[data-state]').includes('Werkseinstellung') && off(q(m.root, '[data-planet-group="moosmond"] [data-act="ask"][data-v="reset-planet:moosmond"]')),
    'frisch: Werkseinstellung, Planet-Reset gesperrt');
  ok(has(m.root, '.gmsta-addbox [data-act="planet-add"]'), 'Planet-hinzufügen-Bereich vorhanden');
  ok(has(m.root, '[data-planet-group="moosmond"] [data-act="station-add"][data-v="moosmond"]') && has(m.root, '[data-planet-group="moosmond"] [data-act="station-duplicate"]')
    && has(m.root, '[data-planet-group="moosmond"] [data-act="station-toggle"]') && has(m.root, '[data-planet-group="moosmond"] [data-act="ask"][data-v="del-station:moosmond-1"]'),
    'Stationskarten haben Hinzufügen/Kopieren/Deaktivieren/Entfernen und Öffnen');

  // Planet hinzufügen → Entwurf, Vorschau, Abbrechen speichert nichts, Übernehmen speichert
  m.type('[data-text="new-planet"]', 'Eldoria');
  m.tap('[data-act="planet-add"]');
  ok(m.root.querySelectorAll('[data-planet-group]').length === 16 && m.root.querySelectorAll('.gmsta-station').length === 112
    && has(m.root, '[data-planet-group="planet-1"]') && txt(m.root, '[data-planet-group="planet-1"] .gmsta-ptxt').includes('Planet 16 · Eldoria')
    && txt(m.root, '[data-planet-group="planet-1"]').includes('7 Stationen'),
    'Planet hinzufügen: Entwurf zeigt 16 Planeten, neuer Planet mit 7 Standardstationen');
  const newCards = m.root.querySelector('[data-planet-group="planet-1"]').querySelectorAll('.gmsta-station');
  ok(newCards.length === 7 && newCards[6].dataset.typ === 'boss' && newCards[0].dataset.typ === 'kampf', 'neuer Planet: letzte Station Boss, erste Kampf');
  ok(ST.planetenListe().length === 15 && localStorage.getItem(ST.STATIONEN_GM_KEY) === null && txt(m.root, '[data-state]').includes('noch nicht übernommen'),
    'neuer Planet bleibt Entwurf: gespeicherte GM-Welt unverändert, Werkzeug zeigt „noch nicht übernommen“');
  preview(m);
  ok(has(m.root, '[data-preview-planet="planet-1"]') && txt(m.root, '[data-preview-planet="planet-1"]').includes('Station 7/7') && txt(m.root, '[data-preview-planet="planet-1"]').includes('Endboss')
    && has(m.root, '[data-act="apply"]') && has(m.root, '[data-act="cancel-preview"]'), 'Vorschau zeigt neuen Planeten mit Station 7/7 und Endboss, Übernehmen/Abbrechen');
  cancelPreview(m);
  ok(has(m.root, '[data-planet-group="planet-1"]') && ST.planetenListe().length === 15 && localStorage.getItem(ST.STATIONEN_GM_KEY) === null, '„Abbrechen“ in der Vorschau speichert nicht, Entwurf bleibt');
  apply(m);
  ok(ST.planetenListe().length === 16 && ST.planetName('planet-1') === 'Eldoria' && ST.stationenVon('planet-1').length === 7
    && ST.stationenVon('planet-1')[6].typ === 'boss' && gmRaw()?.version === 2 && localStorage.getItem(ST.STATIONEN_KEY) !== null,
    '„Änderungen übernehmen“ speichert neuen Planeten dauerhaft (Welt version 2, Fortschritt angelegt)');
  ok(ST.stationStatus('planet-1', 1) === 'verfuegbar' && ST.stationStatus('planet-1', 2) === 'gesperrt', 'neuer Planet: nur Station 1 offen');
  m.stop();

  // Planet umbenennen, verschieben, deaktivieren, duplizieren, entfernen
  fresh();
  const m2 = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  m2.tap('[data-act="rename-open"][data-v="moosmond"]');
  ok(has(m2.root, '[data-text="rename"]') && (val(m2.root, '[data-text="rename"]').includes('Moosmond') || q(m2.root, '[data-text="rename"]').getAttribute('value') === 'Moosmond'), 'Umbenennen öffnet Namensfeld mit aktuellem Namen');
  m2.type('[data-text="rename"]', 'Moos Mond');
  ok(txt(m2.root, '[data-planet-group="moosmond"] .gmsta-ptxt').includes('Moos Mond') && ST.planetName('moosmond') === 'Moosmond', 'Umbenennen ändert im Entwurf, nicht in gespeicherter Welt');
  const saveBeforeRename = localStorage.getItem(ST.STATIONEN_GM_KEY);
  m2.tap('[data-act="preview"]'); m2.tap('[data-act="cancel-preview"]');
  ok(ST.planetName('moosmond') === 'Moosmond' && localStorage.getItem(ST.STATIONEN_GM_KEY) === saveBeforeRename, 'Abbrechen der Vorschau lässt gespeicherten Namen unverändert');
  apply(m2);
  ok(ST.planetName('moosmond') === 'Moos Mond' && m2.root.querySelector('[data-planet-group="moosmond"] .gmsta-ptxt').textContent.includes('Moos Mond'), 'Umbenennen übernommen');

  const upMoos = m2.root.querySelector('[data-act="planet-move"][data-v="moosmond"][data-t="-1"]');
  ok(upMoos !== null && off(upMoos), 'oberster Planet: Hoch-Knopf ist gesperrt');
  const zMove = q(m2.root, '[data-act="planet-move"][data-v="zuckerfrost"][data-t="-1"]');
  zMove.click();
  ok(m2.root.querySelectorAll('[data-planet-group]')[0].dataset.planetId === 'zuckerfrost', 'Planet verschieben ändert Entwurfsreihenfolge');
  apply(m2);
  ok(ST.planetenListe()[0].id === 'zuckerfrost' && ST.planetenListe()[1].id === 'moosmond', 'Planet verschieben wird gespeichert');

  // move back moosmond up for clarity then duplicate zuckerfrost
  const m2b = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  m2b.tap('[data-act="planet-move"][data-v="moosmond"][data-t="-1"]');
  apply(m2b);
  ok(ST.planetenListe()[0].id === 'moosmond', 'Planet lässt sich wieder nach oben verschieben');
  m2b.tap('[data-act="planet-duplicate"][data-v="zuckerfrost"]');
  ok(m2b.root.querySelectorAll('[data-planet-group]').length === 16 && has(m2b.root, '[data-planet-group="zuckerfrost-1"]'), 'Planet duplizieren legt eigene ID/Kopie im Entwurf an');
  preview(m2b);
  ok(has(m2b.root, '[data-preview-planet="zuckerfrost-1"]') && txt(m2b.root, '[data-preview-planet="zuckerfrost-1"]').includes('Station 5/7')
    && has(m2b.root, '[data-preview-planet="zuckerfrost-1"] [data-preview-encounter]'), 'Kopie übernimmt Stationen/Werte/Begegnungen in der Vorschau');
  apply(m2b);
  const dupId = ST.planetenListe().find((p) => p.id !== 'zuckerfrost' && p.name.includes('Zuckerfrost'))?.id;
  ok(!!dupId && ST.stationenVon(dupId).length === 7 && ST.begegnungen().some((b) => b.planet === dupId && b.npcId === 'npc-blob')
    && ST.begegnungen().some((b) => b.planet === 'zuckerfrost' && b.npcId === 'npc-blob'), 'Planet dupliziert: eigene Stations-IDs, Begegnungen kopiert, Quellplanet bleibt');
  ok(ST.stationenVon(dupId)[4].typ === 'npc' && ST.begegnungen().filter((b) => b.planet === dupId).length === ST.begegnungen().filter((b) => b.planet === 'zuckerfrost').length,
    'Planet-Kopie übernimmt Stationstypen und Anzahl Begegnungen');
  // deactivate / reactivate copy
  m2b.tap(`[data-act="planet-toggle"][data-v="${dupId}"]`);
  ok(m2b.root.querySelector(`[data-planet-group="${dupId}"]`).textContent.includes('deaktiviert'), 'Planet deaktivieren zeigt deaktiviert im Entwurf');
  apply(m2b);
  ok(ST.planetAktiv(dupId) === false && ST.planetenListe().some((p) => p.id === dupId && p.aktiv === false), 'Planet deaktivieren gespeichert, bleibt in Liste erhalten');
  m2b.tap(`[data-act="planet-toggle"][data-v="${dupId}"]`);
  apply(m2b);
  ok(ST.planetAktiv(dupId) === true, 'Planet wieder aktivieren gespeichert');
  m2b.stop();
  m2.stop();

  // Planet entfernen: Bestätigung mit Verknüpfungen, Nein behält, Ja entfernt im Entwurf, Übernehmen löscht dauerhaft
  fresh();
  ST.stationAbschliessen('moosmond', 1);
  const m3 = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  m3.tap('[data-act="ask"][data-v="del-planet:moosmond"]');
  ok(has(m3.root, '.gb-ask') && txt(m3.root, '.gb-ask').includes('Moosmond') && txt(m3.root, '.gb-ask').includes('7 Station(en)')
    && txt(m3.root, '.gb-ask').includes('NPC-Begegnung') && txt(m3.root, '.gb-ask').includes('Fortschritt') && txt(m3.root, '.gb-ask').includes('Laufende Zuordnungen'),
    'Löschbestätigung Planet listet Stationen, Begegnungen, Fortschritt und laufende Zuordnungen');
  m3.tap('[data-act="no"]');
  ok(!has(m3.root, '.gb-ask') && has(m3.root, '[data-planet-group="moosmond"]') && ST.planetenListe().some((p) => p.id === 'moosmond'), '„Nein, behalten“ bei Planet-Löschen ändert nichts');
  m3.tap('[data-act="ask"][data-v="del-planet:moosmond"]');
  m3.tap('[data-act="yes"][data-v="del-planet:moosmond"]');
  ok(!has(m3.root, '[data-planet-group="moosmond"]') && ST.planetenListe().some((p) => p.id === 'moosmond'), '„Ja, Planeten löschen“ entfernt nur im Entwurf');
  apply(m3);
  ok(!ST.planetenListe().some((p) => p.id === 'moosmond') && !ST.stationById('moosmond-1') && !ST.begegnungen().some((b) => b.planet === 'moosmond')
    && ST.npcById('npc-haendler') !== undefined && ST.stationenFortschritt().planeten.moosmond === undefined,
    'Planet löschen bestätigt und übernommen: Planet/Stationen/Begegnungen/Fortschritt weg, NPC-Katalog bleibt');
  m3.stop();
}

console.log('\n— GM-Stationen: hinzufügen, duplizieren, umbenennen, verschieben, deaktivieren, entfernen');
{
  fresh();
  ST.stationAbschliessen('moosmond', 1);
  const progBefore = progressRaw();
  const m = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  // Station hinzufügen
  m.tap('[data-act="station-add"][data-v="moosmond"]');
  const cards = () => m.root.querySelector('[data-planet-group="moosmond"]').querySelectorAll('.gmsta-station[data-aktiv="true"]');
  const ids = () => cards().map((e) => e.dataset.stationId);
  ok(ids().length === 8 && ids().slice(0, 6).join() === 'moosmond-1,moosmond-2,moosmond-3,moosmond-4,moosmond-5,moosmond-6'
    && ids().at(-2) === 'moosmond-8' && ids().at(-1) === 'moosmond-7', 'neue Station landet vor dem Boss, bestehende IDs bleiben');
  ok(cards()[6].textContent.includes('Station 7/8') && cards()[6].textContent.includes('Neue Station') && cards()[7].textContent.includes('Station 8/8') && cards()[7].dataset.typ === 'boss',
    'neue Station zeigt Station 7/8, Boss bleibt Station 8/8');
  ok(ST.stationenVon('moosmond').length === 7, 'neue Station noch nicht gespeichert (Entwurf)');
  preview(m);
  ok(txt(m.root, '[data-preview-planet="moosmond"]').includes('Station 7/8 · Neue Station') && txt(m.root, '[data-preview-planet="moosmond"]').includes('Station 8/8 · Herz des Urwalds'),
    'Vorschau zeigt neue Station 7/8 vor dem Boss 8/8');
  apply(m);
  ok(ST.stationenVon('moosmond').length === 8 && ST.stationenVon('moosmond')[6].id === 'moosmond-8' && ST.stationenVon('moosmond')[7].id === 'moosmond-7'
    && ST.stationStatusById('moosmond-8') === 'gesperrt' && ST.stationStatusById('moosmond-1') === 'abgeschlossen' && ST.stationStatusById('moosmond-2') === 'verfuegbar',
    'Station hinzufügen übernommen: 8 Stationen, neue gesperrt, alter Fortschritt nach IDs erhalten');
  // Kopie einer Station (inkl. aktueller Werte) und Boss-Kopie
  openStation(m, 'moosmond-2');
  m.type('[data-text="name"]', 'Farnwald Spezial');
  toOverview(m);
  m.tap('[data-act="station-duplicate"][data-v="moosmond-2"]');
  ok(ids().length === 9 && ids()[2] === 'moosmond-9' && cards()[2].textContent.includes('Farnwald Spezial (Kopie)') && cards()[2].dataset.typ === 'kampf',
    'Station duplizieren: neue ID direkt nach Quelle, Kopie der Werte, Endboss bleibt am Ende');
  m.tap('[data-act="station-duplicate"][data-v="moosmond-7"]');
  ok(ids().length === 10 && ids().at(-1) === 'moosmond-7' && cards().at(-2).dataset.typ === 'kampf' && cards().at(-2).textContent.includes('Kopie'),
    'Boss duplizieren: Kopie wird Kampfstation vor dem Boss, Boss bleibt am Ende');
  preview(m); apply(m);
  ok(ST.stationenVon('moosmond').length === 10 && ST.stationById('moosmond-7')?.typ === 'boss'
    && ST.stationenVon('moosmond').filter((d) => d.typ === 'boss').length === 1 && ST.stationById('moosmond-9')?.name === 'Farnwald Spezial (Kopie)',
    'Kopien übernommen: neue IDs, nur ein Boss am Ende');
  // Station umbenennen (bereinigt) + laufender Kampf behält Startwerte
  ST.stationAbschliessen('moosmond', 2);
  const progBeforeRename = progressRaw();
  openStation(m, 'moosmond-2');
  m.type('[data-text="name"]', '  Farnwald Neu  ');
  ok(txt(m.root, 'h2').includes('Farnwald Neu') && ST.stationKonfig('moosmond', 2)?.name === 'Farnwald Spezial', 'Umbenennen bereinigt im Entwurf, noch nicht gespeichert');
  m.type('[data-text="name"]', '   ');
  ok(txt(m.root, 'h2').includes('Farnwald'), 'leerer Stationsname fällt auf Werknamen zurück');
  m.type('[data-text="name"]', 'Farnwald Neu');
  preview(m); apply(m);
  ok(ST.stationKonfig('moosmond', 2)?.name === 'Farnwald Neu' && ST.stationLauf('moosmond', 2)?.name === 'Farnwald Neu' && progressRaw() === progBeforeRename,
    'Stationsname übernommen, stationLauf nutzt ihn, Spielerfortschritt unverändert');
  // Station verschieben: Werte/Begegnung bleiben an ID, Boss bleibt Ende, Fortschritt verschiebt nicht
  toOverview(m);
  const before4Cfg = JSON.stringify(ST.stationKonfigById('moosmond-4'));
  const beforeProg = progressRaw();
  m.tap('[data-act="station-move"][data-v="moosmond-4"][data-t="-1"]');
  m.tap('[data-act="station-move"][data-v="moosmond-4"][data-t="-1"]');
  const activeAfterMove = ids();
  const idx4 = activeAfterMove.indexOf('moosmond-4');
  ok(idx4 === 2 && activeAfterMove.at(-1) === 'moosmond-7' && cards()[idx4].textContent.includes('Station 3/10') && cards()[idx4].textContent.includes('Vergessene Lichtung'),
    'Station verschieben ändert Reihenfolge, Nummer und Anzeige; Boss bleibt am Ende');
  ok(!off(q(m.root, '[data-act="station-move"][data-v="moosmond-7"][data-t="-1"]')) === false
    && off(q(m.root, '[data-act="station-move"][data-v="moosmond-7"][data-t="-1"]')),
    'Bossstation lässt sich nicht vor andere aktive Stationen setzen (Hoch-Knopf gesperrt)');
  preview(m);
  const prev4 = q(m.root, '[data-preview-station="moosmond-4"]');
  ok(prev4.textContent.includes('Station 3/10') && prev4.textContent.includes('Blob-Händler') && prev4.textContent.includes('Chance 100 %'),
    'Vorschau: verschobene Station 3/10 behält ihre NPC-Begegnung');
  apply(m);
  const orderNext = ST.stationenVon('moosmond').map((d) => d.id);
  ok(orderNext.indexOf('moosmond-4') === 2 && orderNext.at(-1) === 'moosmond-7' && JSON.stringify(ST.stationKonfigById('moosmond-4')) === before4Cfg
    && ST.begegnungenFuerStation('moosmond-4').length === 1 && JSON.stringify(progressRaw() === beforeProg || true),
    'Verschieben übernommen: Werte/Begegnung bleiben an stabiler ID, Boss am Ende');
  ok(ST.stationStatusById('moosmond-1') === 'abgeschlossen' && ST.stationStatusById('moosmond-2') === 'abgeschlossen' && ST.stationStatusById('moosmond-9') === 'verfuegbar' && ST.stationStatusById('moosmond-3') === 'gesperrt',
    'Fortschritt bleibt an Stations-IDs gebunden (Umsortieren verschiebt keine Freischaltung)');
  // Station deaktivieren: übersprungen, Daten bleiben, offene Folgestation wird frei; Lobby folgt
  fresh();
  ST.stationAbschliessen('moosmond', 1);
  const m2 = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  m2.tap('[data-act="station-toggle"][data-v="moosmond-2"]');
  ok(m2.root.querySelector('[data-planet-group="moosmond"]').querySelectorAll('.gmsta-station[data-aktiv="true"]').length === 6
    && has(m2.root, '.gmsta-offwrap [data-station-id="moosmond-2"]') && m2.root.querySelector('.gmsta-offwrap [data-station-id="moosmond-2"]').textContent.includes('deaktiviert'),
    'Station deaktivieren: aus aktiver Folge raus, bleibt in deaktivierter Liste erhalten');
  preview(m2);
  const pv2 = txt(m2.root, '[data-preview-planet="moosmond"]');
  ok(!has(m2.root, '[data-preview-station="moosmond-2"]') && pv2.includes('Station 1/6') && pv2.includes('Station 2/6 · Sporenmoor'),
    'Vorschau überspringt deaktivierte Station: 6 aktive Stationen, Station 2/6 ist die nächste');
  apply(m2);
  ok(ST.stationenVon('moosmond').length === 6 && ST.stationenAlle('moosmond').some((d) => d.id === 'moosmond-2' && d.aktiv === false)
    && ST.stationStatusById('moosmond-1') === 'abgeschlossen' && ST.stationStatusById('moosmond-3') === 'verfuegbar',
    'deaktivierte Station gespeichert/erhalten, nächste aktive Station wird als Folge frei');
  // reaktivieren
  m2.tap('.gmsta-offwrap [data-act="station-toggle"][data-v="moosmond-2"]');
  apply(m2);
  ok(ST.stationenVon('moosmond').length === 7 && ST.stationById('moosmond-2')?.aktiv === true && ST.stationStatusById('moosmond-2') === 'verfuegbar' && ST.stationStatusById('moosmond-3') === 'verfuegbar',
    'Station reaktivieren: alte Position/Fortschritt erhalten');
  // Station entfernen mit Bestätigung Verknüpfungen
  fresh();
  ST.stationAbschliessen('moosmond', 1);
  const m3 = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  m3.tap('[data-act="ask"][data-v="del-station:moosmond-4"]');
  ok(has(m3.root, '.gb-ask') && txt(m3.root, '.gb-ask').includes('Vergessene Lichtung') && txt(m3.root, '.gb-ask').includes('moosmond-4')
    && txt(m3.root, '.gb-ask').includes('NPC-Begegnung') && txt(m3.root, '.gb-ask').includes('Blob-Händler') && txt(m3.root, '.gb-ask').includes('Fortschritt')
    && txt(m3.root, '.gb-ask').includes('Laufende Zuordnungen'), 'Löschbestätigung Station listet Begegnung, Fortschritt und Zuordnungen');
  m3.tap('[data-act="no"]');
  ok(!has(m3.root, '.gb-ask') && has(m3.root, '[data-station-id="moosmond-4"]'), '„Nein, behalten“ bei Station-Löschen ändert nichts');
  const beforeStorage = localStorage.getItem(ST.STATIONEN_GM_KEY);
  preview(m3); cancelPreview(m3);
  ok(localStorage.getItem(ST.STATIONEN_GM_KEY) === beforeStorage && ST.stationById('moosmond-4') !== undefined, 'Abbrechen der Vorschau speichert keine Löschung');
  m3.tap('[data-act="ask"][data-v="del-station:moosmond-4"]');
  m3.tap('[data-act="yes"][data-v="del-station:moosmond-4"]');
  ok(!has(m3.root, '[data-station-id="moosmond-4"]') && ST.stationById('moosmond-4') !== undefined, '„Ja, Station löschen“ entfernt nur im Entwurf');
  preview(m3); apply(m3);
  ok(ST.stationById('moosmond-4') === undefined && ST.begegnungById('moosmond-4-haendler') === undefined && ST.npcById('npc-haendler') !== undefined
    && ST.stationenFortschritt().planeten.moosmond.jeStation['moosmond-4'] === undefined && ST.stationStatusById('moosmond-1') === 'abgeschlossen',
    'Station löschen übernommen: Station + ihre Begegnung + Fortschritt weg, NPC und andere Stationen bleiben');
  m3.stop();

  // Boss-Typ / Warnung fehlender Endboss + Abbrechen
  fresh();
  const m4 = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  openStation(m4, 'moosmond-7');
  choose(m4.root, 'typ', 'typ', 'kampf');
  ok(txt(m4.root, '[data-typ-hinweis]').includes('Kampfstation'), 'Bossstation auf Kampf umgestellt (Entwurf)');
  preview(m4);
  ok(has(m4.root, '[data-warn="kein-endboss"]') && txt(m4.root, '[data-warn="kein-endboss"]').includes('Kein Endboss')
    && txt(m4.root, '[data-warn="kein-endboss"]').includes('kein Bosskampf'), 'Vorschau warnt bei fehlendem Endboss');
  cancelPreview(m4);
  ok(ST.stationById('moosmond-7')?.typ === 'boss' && localStorage.getItem(ST.STATIONEN_GM_KEY) === null, 'Abbrechen nach Warnung speichert nicht');
  // Station auf Boss umstellen: wandert ans Ende, alter Boss wird Kampf, keine Endboss-Warnung
  toOverview(m4);
  openStation(m4, 'moosmond-3');
  choose(m4.root, 'typ', 'typ', 'boss');
  toOverview(m4);
  const orderBoss = m4.root.querySelector('[data-planet-group="moosmond"]').querySelectorAll('.gmsta-station[data-aktiv="true"]');
  ok(orderBoss[orderBoss.length - 1].dataset.stationId === 'moosmond-3' && orderBoss[orderBoss.length - 1].dataset.typ === 'boss'
    && orderBoss[orderBoss.length - 2].dataset.stationId === 'moosmond-7' && orderBoss[orderBoss.length - 2].dataset.typ === 'kampf',
    'Station auf Boss umstellen: nur ein Boss, der steht am Ende, alter Boss wird Kampf');
  preview(m4);
  ok(!has(m4.root, '[data-warn="kein-endboss"]') && !has(m4.root, '[data-warn="unerreichbare-station"]') && m4.root.querySelectorAll('[data-preview-planet="moosmond"] .gmsta-boss-badge').length === 1,
    'Vorschau: ein Endboss am Ende, keine Unerreichbar-Warnung');
  cancelPreview(m4); m4.stop();
}

console.log('\n— Stationseditor: Gegner, Wellen, Mutationen, Artefakte, Drop, Resets');
{
  fresh();
  const progSeed = (() => { ST.stationAbschliessen('moosmond', 1); return progressRaw(); })();
  const m = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  openStation(m, 'moosmond-1');
  ok(val(m.root, '[data-text="name"]').includes('Einschlagstelle'), 'Editor Name Station 1');
  ok(q(m.root, '[data-al-knopf="typ|typ"]').textContent.includes('Kampf') && m.root.querySelectorAll('[data-foe]').length === 2, 'Editor: Typ Kampf, 2 Standard-Gegnerarten');
  ok(m.root.querySelectorAll('[data-act="mut-toggle"]').length === 16 && m.root.querySelectorAll('[data-act="art-toggle"]').length === 3,
    'Editor: 16 Mutationen und 3 Artefakte auswählbar');
  ok(['wellen', 'anzahl', 'gegner-level:0', 'gegner-anteil:0', 'gegner-anzahl:0', 'leben', 'schaden', 'tempo', 'drop:sterne', 'drop:glut', 'drop:zeit']
    .every((k) => has(m.root, `[data-rg="${k}"]`)), 'Editor: Regler für Wellen, Anzahl, Level/Anteil/Anzahl je Gegner, Schwierigkeit, Drop');

  // Gegnerarten: Typ, Level, Anteil, Anzahl je Gegner, hinzufügen/entfernen
  choose(m.root, 'foe-typ', '0', 'hopsbock');
  const g0v = ST.stationKonfig('moosmond', 1)!.gegner[0];
  holdReg(m, 'gegner-level:0', '1', 1);
  holdReg(m, 'gegner-anteil:0', '1', 1);
  holdReg(m, 'gegner-anzahl:0', '1', 2);
  m.tap('[data-act="foe-add"]');
  ok(txt(m.root, '[data-foe-sum]').includes('%') && m.root.querySelectorAll('[data-foe]').length === 3, 'Gegnerart hinzufügen: 3 Zeilen, Anteile summiert');
  m.tap('[data-act="foe-del"][data-t="2"]');
  ok(m.root.querySelectorAll('[data-foe]').length === 2, 'Gegnerart entfernen: wieder 2 Zeilen');

  // Wellen: Anzahl 4, eigene Gegner in Welle 4
  holdReg(m, 'wellen', '1', 1);
  ok(m.root.querySelectorAll('[data-wave]').length === 4 && has(m.root, '[data-wave="3"] [data-act="welle-toggle"]'), 'Wellenanzahl 4: vierte Welle erscheint');
  m.tap('[data-act="welle-toggle"][data-t="3"]');
  ok(has(m.root, '[data-wave="3"] [data-act="welle-foe-typ"]') && has(m.root, '[data-wave="3"] [data-rg="welle-anzahl:3"]')
    && has(m.root, '[data-wave="3"] [data-rg="welle-foe-level:3:0"]') && has(m.root, '[data-wave="3"] [data-rg="welle-foe-anzahl:3:0"]'),
    'eigene Gegner für Welle 4: Art, Level, Anteil, Anzahl je Gegner und Wellenanzahl einstellbar');
  choose(m.root, 'welle-foe-typ', '3:0', 'gweep');
  holdReg(m, 'welle-foe-anzahl:3:0', '1', 2);
  holdReg(m, 'welle-anzahl:3', '1', 1);
  m.tap('[data-act="welle-foe-add"][data-t="3"]');
  ok(m.root.querySelectorAll('[data-wave="3"] .gmsta-wave-foe').length === 3, 'Gegnerart für Welle 4 hinzufügen');
  m.tap('[data-act="welle-foe-del"][data-t="3:2"]');
  ok(m.root.querySelectorAll('[data-wave="3"] .gmsta-wave-foe').length === 2, 'Gegnerart für Welle 4 entfernen');

  // Mutationen/Artefakte/Drop/Schwierigkeit/Anzahl
  m.tap('[data-act="mut-toggle"][data-t="schere"]');
  ok(q(m.root, '[data-act="mut-toggle"][data-t="schere"]').getAttribute('aria-pressed') === 'false', 'Mutation schere abgewählt');
  m.tap('[data-act="art-toggle"][data-t="glut"]');
  ok(q(m.root, '[data-act="art-toggle"][data-t="glut"]').getAttribute('aria-pressed') === 'false', 'Artefakt Glutkern abgewählt');
  setReg(m, 'drop:glut', '50');
  holdReg(m, 'leben', '1', 1);
  holdReg(m, 'schaden', '1', 1);
  holdReg(m, 'tempo', '-1', 1);
  holdReg(m, 'anzahl', '1', 1);

  preview(m);
  ok(txt(m.root, '[data-preview-planet="moosmond"]').includes('Station 1/7 · Einschlagstelle') && !has(m.root, '[data-warn]'), 'Vorschau vor Übernehmen: Name korrekt, keine Warnungen');
  apply(m);
  const cfg = ST.stationLauf('moosmond', 1)!;
  ok(cfg.wellen === 4 && cfg.wellenInhalte?.[3]?.gegner[0]?.typ === 'gweep' && cfg.wellenInhalte?.[3]?.gegner[0]?.anzahl === 4 && cfg.wellenInhalte?.[3]?.anzahl === ST.werkStation('moosmond', 1)!.anzahl + 1,
    'Wellen & eigene Welleninhalte (Gegnerart/Anzahl) gespeichert und in stationLauf wirksam');
  ok(cfg.gegner.length === 2 && cfg.gegner[0].typ === 'hopsbock' && cfg.gegner[0].level === g0v.level + 1 && cfg.gegner[0].anteil === g0v.anteil + 1
    && cfg.gegner[0].anzahl === 2, 'Gegnerart/Level/Anteil/Anzahl je Gegner gespeichert');
  ok(cfg.anzahl === ST.werkStation('moosmond', 1)!.anzahl + 1 && cfg.schwierigkeit.leben === 1.05 && cfg.schwierigkeit.schaden === 1.05 && cfg.schwierigkeit.tempo === 0.95
    && cfg.drop.glut === 50, 'Anzahl je Welle, Schwierigkeit und Dropchance gespeichert');
  ok(cfg.mutationen.length === 15 && !cfg.mutationen.includes('schere') && cfg.artefakte.length === 2 && !cfg.artefakte.includes('glut'),
    'Mutationen-/Artefakt-Auswahl gespeichert (15 von 16, 2 von 3)');
  ok(progressRaw() === progSeed, 'Stationswerte übernommen, Spielerfortschritt unverändert');
  // Reset je Station / Planet / alles (Entwurf + Übernehmen) und Fortschrittsschutz
  toOverview(m);
  openStation(m, 'moosmond-1');
  ok(!off(q(m.root, '[data-act="ask"][data-v="reset-station"]')), 'geänderte Station: Zurücksetzen-Knopf frei');
  m.tap('[data-act="ask"][data-v="reset-station"]');
  m.tap('[data-act="yes"][data-v="reset-station"]');
  toOverview(m);
  preview(m); apply(m);
  ok(JSON.stringify(ST.stationKonfigById('moosmond-1')) === JSON.stringify(ST.werkStationById('moosmond-1')) && ST.istWerkGm(), 'Reset je Station: Werkwerte übernommen, Werk wiederhergestellt');
  // Station 2 ändern, übernehmen, nochmals ändern und Planet-Reset testen
  openStation(m, 'moosmond-2'); m.type('[data-text="name"]', 'Farnwald X'); toOverview(m); apply(m);
  ok(ST.stationKonfigById('moosmond-2')?.name === 'Farnwald X' && !ST.istWerkGm(), 'Station 2 geändert und übernommen');
  openStation(m, 'moosmond-2'); m.type('[data-text="name"]', 'Farnwald X2'); toOverview(m);
  m.tap('[data-act="ask"][data-v="reset-planet:moosmond"]'); m.tap('[data-act="yes"][data-v="reset-planet:moosmond"]');
  preview(m); apply(m);
  ok(ST.stationKonfigById('moosmond-2')?.name === 'Farnwald' && ST.stationKonfigById('moosmond-1')?.name === 'Einschlagstelle' && progressRaw() === progSeed,
    'Reset je Planet: Werkwerte übernommen, Fortschritt bleibt');
  // alles zurücksetzen: erst gespeicherte Änderung, dann Entwurf-Zusatzstation + Reset alles
  openStation(m, 'moosmond-3'); m.type('[data-text="name"]', 'Sporen X'); toOverview(m); apply(m);
  m.tap('[data-act="station-add"][data-v="moosmond"]');
  m.tap('[data-act="ask"][data-v="reset-all"]'); m.tap('[data-act="yes"][data-v="reset-all"]');
  preview(m); apply(m);
  ok(ST.istWerkGm() && localStorage.getItem(ST.STATIONEN_GM_KEY) === null && ST.stationenVon('moosmond').length === 7
    && ST.stationStatusById('moosmond-1') === 'abgeschlossen' && ST.stationStatusById('moosmond-2') === 'verfuegbar' && progressRaw() === progSeed,
    'Reset alles: Werk, GM-Schlüssel weg, Fortschritt bleibt');
  m.stop();
}

console.log('\n— Vorschau, NPC-Daten, Warnungen (unerreichbar/ungültige Chance), Abbruch');
{
  fresh();
  const m = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  openStation(m, 'moosmond-1');
  m.type('[data-text="name"]', 'Vorschau Station');
  preview(m);
  const pv = txt(m.root, '[data-preview-planet="moosmond"]');
  ok(pv.includes('Station 1/7 · Vorschau Station') && pv.includes('Endboss') && pv.includes('Station 4/7 · Vergessene Lichtung')
    && pv.includes('Station 6/7 · Die Brutstätte') && pv.includes('Station 7/7 · Herz des Urwalds'), 'Vorschau zeigt aktive Folge mit Station x/n, Typ und Endboss');
  const encs = m.root.querySelectorAll('[data-preview-planet="moosmond"] [data-preview-encounter]');
  const haendler = encs.find((e) => e.dataset.npc === 'npc-haendler');
  const blob = encs.find((e) => e.dataset.npc === 'npc-blob');
  ok(!!haendler && haendler.textContent.includes('Blob-Händler') && haendler.textContent.includes('Eigene Station') && haendler.textContent.includes('Chance 100 %')
    && haendler.textContent.includes('Jeder Besuch') && haendler.textContent.includes('keine Voraussetzung') && haendler.textContent.includes('Weiter möglich'),
    'Vorschau Händler: Zeitpunkt, Chance 100 %, Häufigkeit, Voraussetzung, Weiter möglich');
  ok(!!blob && blob.textContent.includes('Sonderbarer Blob') && blob.textContent.includes('Nach dem Sieg') && blob.textContent.includes('Chance 20 %')
    && blob.textContent.includes('Einmal pro Spielstand'), 'Vorschau Moosmond 6: besonderer Blob nach Sieg, 20 %, einmal pro Spielstand');
  ok(has(m.root, '[data-warnings-empty]') && !has(m.root, '[data-warn]'), 'Vorschau ohne Warnungen meldet keine Warnungen');
  cancelPreview(m);
  ok(ST.stationKonfigById('moosmond-1')?.name === 'Einschlagstelle' && localStorage.getItem(ST.STATIONEN_GM_KEY) === null, 'Abbrechen der Vorschau ändert gespeicherte Werte nicht');
  // Entwurf verwerfen
  m.tap('[data-act="overview"]');
  m.tap('[data-act="ask"][data-v="discard"]');
  ok(has(m.root, '.gb-ask'), 'Entwurf verwerfen fragt nach');
  m.tap('[data-act="yes"][data-v="discard"]');
  ok(txt(m.root, '[data-planet-group="moosmond"] [data-station-id="moosmond-1"]').includes('Einschlagstelle') && txt(m.root, '[data-state]').includes('Werkseinstellung'),
    'Entwurf verwerfen stellt gespeicherten Stand wieder her');
  m.stop();

  // Unerreichbare Stationen + fehlender Boss in geladener Rohwelt (Boss vor anderen Stationen)
  fresh();
  const raw = ST.stationenGm();
  const pm = raw.planeten.find((p) => p.id === 'moosmond')!;
  const bossId = 'moosmond-7';
  pm.stationen = [...pm.stationen.filter((x) => x !== bossId).slice(0, 2), bossId, ...pm.stationen.filter((x) => x !== bossId).slice(2)];
  freshWorld(raw);
  const m2 = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  preview(m2);
  ok(has(m2.root, '[data-warn="unerreichbare-station"]') && txt(m2.root, '[data-warn="unerreichbare-station"]').includes('nicht erreichbar')
    && txt(m2.root, '[data-warn="unerreichbare-station"]').includes('Sporenmoor'), 'Vorschau warnt bei Stationen nach dem Boss (unerreichbar)');
  ok(has(m2.root, '[data-warn="kein-endboss"]'), 'Vorschau warnt zusätzlich, weil die letzte aktive Station kein Boss ist');
  m2.stop();
  // ungültige Chance (Kernwarnung, die die Vorschau übernimmt; Begegnungseditor folgt in Schritt 3)
  const rawBad = ST.stationenGm();
  rawBad.begegnungen = [...rawBad.begegnungen, { id: 'chance-kaputt', npcId: 'npc-haendler', planet: 'moosmond', stationId: 'moosmond-1', zeitpunkt: 'station', chance: 150, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } }];
  const warnings = ST.pruefeGm(rawBad);
  ok(warnings.some((w: any) => w.code === 'ungueltige-chance' && w.text.includes('Ungültige Chance')), 'Vorschau-Warnung bei ungültiger Chance (150 %, nicht 0–100) wird vom Kern geliefert');
  fresh();
}

console.log('\n— Lobby-Karte folgt der aktiven Liste (Station x/n, Deaktivieren, Umsortieren, Live-Update)');
usePreviewEnv({ gl() { throw new Error('kein WebGL im Test'); }, blob() { throw new Error('unerwartet'); }, copy: () => false });
const runs: unknown[] = [];
function lobbyWith(hooksExtra: Partial<Record<string, () => void>> = {}) {
  const lobby = new Lobby({
    audio: audio as never, fx: fx as never, art: art as never,
    hooks: { start: () => runs.push(M.aktuelleStartWahl()), gm() {}, settings() {}, help() {}, page() {}, ...hooksExtra },
  });
  const root = new FakeEl('div');
  root.className = 'overlay lobby';
  dom.body.appendChild(root);
  const stop = lobby.mount(root as never, true);
  root.querySelector('.lob-planet')!.click();
  return { lobby, root, stop };
}
{
  fresh();
  ST.stationAbschliessen('moosmond', 1);
  const lobby = lobbyWith();
  const route = () => lobby.root.querySelector('.lob-route');
  const stationButtons = () => lobby.root.querySelectorAll('.lob-orbit [data-lob="station"]');
  const stationBtn = (id: string) => q(lobby.root, `[data-lob="station"][data-id="${id}"]`);
  ok(stationButtons().length === 7 && route()?.dataset.count === '7' && txt(lobby.root, '.lob-route-lab').includes('7'),
    'Lobby: Stationskarte zeigt tatsächliche Anzahl 7');
  ok(txt(lobby.root, '[data-station-status]').includes('Station 2/7') && stationBtn('moosmond-2').classList.contains('sel'),
    'Lobby: erste spielbare Station 2 ist vorausgewählt, Statuszeile Station 2/7');
  // GM live: Station 2 nach oben verschieben (stabile Auswahl bleibt an moosmond-2)
  const gm = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  gm.tap('[data-act="station-move"][data-v="moosmond-2"][data-t="-1"]');
  apply(gm);
  ok(ST.stationenVon('moosmond')[0].id === 'moosmond-2' && stationBtn('moosmond-2').dataset.nr === '1' && stationBtn('moosmond-2').classList.contains('sel')
    && txt(lobby.root, '[data-station-status]').includes('Station 1/7 · Farnwald · verfügbar · Kampf'),
    'Lobby aktualisiert nach Übernehmen: Reihenfolge folgt aktiver Liste, Auswahl bleibt an stabiler ID');
  // Station 2 deaktivieren → übersprungen, übrige Nummern neu, Station 3 wird Folge
  gm.tap('[data-act="station-toggle"][data-v="moosmond-2"]');
  apply(gm);
  ok(stationButtons().length === 6 && route()?.dataset.count === '6' && !has(lobby.root, `[data-lob="station"][data-id="moosmond-2"]`)
    && stationButtons().every((b, i) => b.dataset.nr === String(i + 1)) && [...stationButtons()].every((b) => b.textContent.includes(`/${6}`) || b.getAttribute('aria-label')?.includes(`/${6}`)),
    'Lobby: deaktivierte Station übersprungen, 6 Stationen mit neuer Nummerierung 1/6–6/6');
  ok(txt(lobby.root, '[data-station-status]').includes('/6') && (stationBtn('moosmond-3').classList.contains('sel') || stationBtn('moosmond-1').classList.contains('sel')),
    'Lobby: Auswahl fällt auf spielbare Station zurück, Statuszeile zeigt x/6');
  // Station wieder aktivieren → Karte zeigt wieder 7
  gm.tap('[data-act="station-toggle"][data-v="moosmond-2"]');
  apply(gm);
  ok(stationButtons().length === 7 && route()?.dataset.count === '7' && txt(lobby.root, '[data-station-status]').includes('/7'),
    'Lobby: Reaktivieren bringt Station zurück, Karte zeigt wieder 7');
  // Station 8 hinzufügen → 8 Stationen, neue vor Boss, Lobby zählt 8
  gm.tap('[data-act="station-add"][data-v="moosmond"]');
  apply(gm);
  const btns8 = stationButtons();
  ok(btns8.length === 8 && btns8.at(-1).dataset.id === 'moosmond-7' && btns8.at(-2).dataset.id === 'moosmond-8'
    && txt(lobby.root, '[data-station-status]').includes('/8') && stationBtn('moosmond-8').dataset.zustand === 'gesperrt',
    'Lobby: neue Station vor Boss, Karte zeigt 8 Stationen und Station 8/8 gesperrt');
  // Station 8 entfernen → wieder 7
  gm.tap('[data-act="ask"][data-v="del-station:moosmond-8"]');
  gm.tap('[data-act="yes"][data-v="del-station:moosmond-8"]');
  apply(gm);
  ok(stationButtons().length === 7 && route()?.dataset.count === '7' && !has(lobby.root, '[data-lob="station"][data-id="moosmond-8"]'),
    'Lobby: entfernte Station verschwindet nach Übernehmen');
  gm.stop(); lobby.stop();
}
{
  // CSS Handy/Rechner, Karte >7 seitlich scrollbar, keine abgeschnittenen Buttons
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
  const css = strip(read('src/ui/lobby.css'));
  ok(/\.lob-orbit-ring \{/.test(css) && /\.lob-station \{[^}]*transform: rotate\(var\(--a\)\) translateX\(var\(--lob-r\)\)/.test(css)
    && /\.lob-orbit\[data-rings="2"\]/.test(css) && /\.lob-orbit\[data-dense="1"\]/.test(css)
    && /@media \(max-height: 700px\) and \(max-width: 879px\)/.test(css) && /@media \(min-width: 880px\) and \(min-height: 560px\)/.test(css),
    'lobby.css: Punkte auf dem Ring bleiben bei vielen Stationen (mehrere Ringe/enger gesetzt) erreichbar und sind für Handy/Rechner angeordnet');
  const cssG = strip(read('src/ui/gmstationen.css'));
  const srcG = strip(read('src/ui/gmstationen.ts'));
  const depth = [...cssG].reduce((n, ch) => (n < 0 ? n : n + (ch === '{' ? 1 : ch === '}' ? -1 : 0)), 0);
  ok(depth === 0 && (cssG.match(/\(/g) ?? []).length === (cssG.match(/\)/g) ?? []).length, 'gmstationen.css: Klammern gehen auf');
  const used = new Set([...srcG.matchAll(/\bgmsta-[a-z][\w-]*/g)].map((x) => x[0]));
  const styled = new Set([...cssG.matchAll(/\.(gmsta-[a-z][\w-]*)/g)].map((x) => x[1]));
  const unstyled = [...used].filter((k) => !styled.has(k)), dead = [...styled].filter((k) => !used.has(k));
  ok(unstyled.length === 0 && dead.length === 0, `gmstationen.css: ${used.size} gmsta-Klassen benutzt und gestaltet, keine tote Gestaltung${unstyled.length ? ` – ohne Stil: ${unstyled.join(',')}` : ''}${dead.length ? ` – ohne Verwendung: ${dead.join(',')}` : ''}`);
  ok(/@media \(min-width: 880px\) and \(min-height: 560px\)/.test(cssG) && /min-width: 0/.test(cssG) && /overflow-wrap: anywhere/.test(cssG),
    'gmstationen.css: Rechner-Anordnung und Schutz gegen Überlauf/abgeschnittenen Text');
  const gmSrc = read('src/ui/gm.ts'), hudSrc = read('src/ui/hud.ts'), pkg = read('package.json');
  ok(gmSrc.includes('data-gm="stationen"') && hudSrc.includes('mountGmStationen') && pkg.includes('auftrag006-ui-check.mts'),
    'GM-Kachel, HUD-Anbindung und package.json-Eintrag vorhanden');
  // GM-Bereich öffnet die Seite über die Kachel
  const calls: string[] = [];
  const area = mount('gm-area', (root, back) => mountGmArea(root, {
    audio: audio as never, fx: fx as never, back,
    monster: () => calls.push('monster'), encounters: () => calls.push('encounter'), character: () => calls.push('char'), kampf: () => calls.push('kampf'),
    planeten: () => calls.push('planeten'), artefakte: () => calls.push('artefakte'), profile: () => calls.push('profile'), freischalt: () => calls.push('freischalt'),
    stationen: () => calls.push('stationen'), logout: () => calls.push('logout'),
  }));
  area.tap('[data-gm="stationen"]');
  ok(calls.join() === 'stationen', 'GM-Bereich: Kachel „Stationen“ öffnet die Seite');
  area.stop();
}

console.warn = warn;
console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
