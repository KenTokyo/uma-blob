/** Auftrag 005 Schritt 2 (Gespräch 9): Oberfläche ohne Browser – Stationskarte in der Lobby und GM-Seite „Stationen“.
 *
 * 1. Stationskarte in der Planetenansicht: sieben verbundene, einzeln anwählbare Stationen je Planet (Nummer, Kurz-/Vollname,
 *    Typ-Symbol, Schloss/Licht/Haken, Auswahl), Statuszeile mit Station x/n, Name, Zustand und Typ, Tipp auf gesperrte Station,
 *    Pfeiltasten/Home/End, erste spielbare Station, alle sieben auf fertigem Planeten, „Starten“ mit gewählter Station (Heldenwahl),
 *    Standardweg über die bestehende Startauswahl bleibt heil, Abbau ohne Zuhörer/Zeitgeber.
 * 2. GM-Seite „Stationen“: Kachel im GM-Bereich, 5 Planeten × 7 Stationen („Station x/n“), Editor mit Name, Typ (inkl. Hinweis
 *    „geplant, spielt vorerst als Kampf“), Gegnerarten (Art, Level, Anteil, hinzufügen/entfernen), Anzahl je Welle, Schwierigkeit
 *    (Leben/Schaden/Tempo), Dropchancen (Prozent); Werk/Standard, Reset je Station/Planet/alles ohne Spielerfortschritt zu löschen;
 *    gespeicherte Werte gelten für den nächsten Lauf; Testlauf-Hinweis; Bedienung/Abbau.
 * 3. CSS: Klammern, gmsta-Klassen alle gestaltet/benutzt, Handy/Rechner-Anordnung, Verbindungslinien.
 *
 * Aufruf: node tools/stationen-ui-check.mts */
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

// Fenster-Zuhörer für das Loslassen der Regler (wie in tools/gmseiten-check.mts)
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
const { PLANETS, canStart, planetTitle, setzePlanetOffenOverride } = await import('../src/ui/lobbydata.ts');
const { mountGmStationen } = await import('../src/ui/gmstationen.ts');
const gm = await import('../src/ui/gm.ts');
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
const off = (el: FakeEl) => el.hasAttribute('disabled') || el.disabled;
const txt = (root: FakeEl, sel: string) => q(root, sel).textContent;
const hasEl = (root: FakeEl, sel: string) => !!root.querySelector(sel);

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
const waehle = (root: FakeEl, act: string, t: string, v: string) => {
  const k = q(root, `[data-al-knopf="${act}|${t}"]`);
  k.click();
  const opt = q(root, `.al-lage [data-act="${act}"][data-v="${v}"]`);
  opt.click();
};

function fresh() {
  for (const p of PLANETS) setzePlanetOffenOverride(p.id, undefined);
  localStorage.removeItem(ST.STATIONEN_KEY);
  localStorage.removeItem(ST.STATIONEN_GM_KEY);
  localStorage.removeItem('ab.dna.v1');
  localStorage.setItem('ab.dna.v1', '{"dna":9}');
  ST.ladeStationen(localStorage as unknown as Storage);
  ST.ladeStationenGm(localStorage as unknown as Storage);
  ST.stationenZurueck();
  ST.stationenGmZurueck();
  M.nimmStart();
  localStorage.removeItem(ST.STATIONEN_GM_KEY);
  audio.played.length = 0;
}

// ================================================================ 1. GM-Seite „Stationen“
console.log('\n— GM-Seite Stationen');
const feld = (root: FakeEl, sel: string) => { const e = q(root, sel) as unknown as { value?: string; getAttribute?: (k: string) => string | null }; return e.value || e.getAttribute?.('value') || ''; };
const numFeld = (root: FakeEl, sel: string) => Number(feld(root, sel).replace(',', '.'));
{
  fresh();
  ST.stationAbschliessen('moosmond', 1);
  const progressBefore = localStorage.getItem(ST.STATIONEN_KEY)!;
  const dnaBefore = localStorage.getItem('ab.dna.v1')!;
  const m = mount('gm-sta', (root, back) => mountGmStationen(root, { audio: audio as never, fx: fx as never, back }));
  ok(m.built && txt(m.root, 'h1') === 'Stationen' && m.root.querySelectorAll('[data-back]').length === 2 && txt(m.root, '.gb-lead').includes('Werk'), 'GM-Seite Stationen baut sich mit Kopf, zwei Wegen zurück und Werk-Hinweis');
  ok(m.root.querySelectorAll('[data-planet-group]').length === 15 && m.root.querySelectorAll('.gmsta-station').length === 105, '15 Planeten mit 105 Stationen = 105 Stationskarten');
  const first = m.root.querySelector('[data-planet-group="moosmond"]')!;
  ok(first.textContent.includes('Planet 1 · Moosmond') && first.textContent.includes('7 Stationen') && first.querySelectorAll('.gmsta-station').length === 7,
    'Moosmond-Gruppe: „Planet 1 · Moosmond“, 7 Stationen');
  ok([...first.querySelectorAll('.gmsta-station')].every((b, i) => b.dataset.stationId === `moosmond-${i + 1}` && b.textContent.includes(`Station ${i + 1}/7`)),
    'jede Stationskarte trägt stabile Kennung und „Station x/7“');
  ok(txt(m.root, '[data-planet-group="moosmond"] [data-station-id="moosmond-1"]').includes('Einschlagstelle') && txt(m.root, '[data-planet-group="moosmond"] [data-station-id="moosmond-1"]').includes('Werk')
    && txt(m.root, '[data-planet-group="moosmond"] [data-station-id="moosmond-4"]').includes('NPC-Begegnung'), 'Karten zeigen Namen, Typ und Werk/geändert');
  ok(txt(m.root, '[data-state]').includes('Werkseinstellung') && off(q(m.root, '[data-act="ask"][data-v="reset-all"]'))
    && off(q(m.root, '[data-planet-group="moosmond"] [data-act="ask"][data-v="reset-planet:moosmond"]')), 'frisch: Werkseinstellung, alle Zurücksetzen-Knöpfe gesperrt');
  ok(txt(m.root, '.gb-pane').includes('Testläufe im GM') && txt(m.root, '.gb-pane').includes('Seite „Planeten“'), 'Hinweis auf weiter nutzbare Testläufe im GM');
  ok(hasEl(m.root, '.gmsta-addbox [data-act="planet-add"]') && hasEl(m.root, '[data-action-test]') === false, 'Planet-hinzufügen-Bereich vorhanden');

  // Editor öffnen
  m.tap('[data-act="station"][data-v="moosmond-4"]');
  ok(txt(m.root, 'h2').includes('Station 4/7 · Vergessene Lichtung') && txt(m.root, 'small').includes('Kennung moosmond-4') && txt(m.root, 'small').includes('NPC-Begegnung'),
    'Editor: „Station 4/7 · Vergessene Lichtung“, Kennung und Zustand/Typ');
  ok(feld(m.root, '[data-text="name"]') === 'Vergessene Lichtung' && txt(m.root, '[data-typ-hinweis]').includes('kein Kampf'), 'Editor: Namensfeld und Typ-Hinweis „NPC-Station: kein Kampf“');
  ok(m.root.querySelectorAll('[data-foe]').length === 3 && q(m.root, '[data-al-knopf="typ|typ"]').textContent.includes('NPC-Begegnung')
    && m.root.querySelectorAll('[data-rg="anzahl"], [data-rg="leben"], [data-rg="schaden"], [data-rg="tempo"], [data-rg="drop:sterne"], [data-rg="drop:glut"], [data-rg="drop:zeit"], [data-rg="wellen"], [data-rg="gegner-anzahl:0"]').length === 9,
    'Editor: 3 Gegnerarten, Typ-Auswahl, Anzahl, Wellen, Gegneranzahl, Leben/Schaden/Tempo und drei Dropchancen');
  ok(txt(m.root, '[data-foe-sum]').includes('%') && txt(m.root, '.gmsta-box').includes('Dropchance') === false, 'Editor: Gegneranteile summiert');
  ok(off(q(m.root, '[data-act="ask"][data-v="reset-station"]')) && txt(m.root, '.gmsta-lead').includes('nächsten Lauf') && txt(m.root, '.gb-pane').includes('Testlauf im GM'),
    'Editor: Station auf Werk gesperrt, Hinweis „gilt ab dem nächsten Lauf“ und Testlauf-Hinweis');
  ok(txt(m.root, '[data-typ-hinweis]').includes('NPC') && m.root.querySelectorAll('.st-ico').length >= 3, 'Typ-Symbole sind da');
  ok(m.root.querySelectorAll('[data-act="mut-toggle"]').length === ST.MUTATION_LISTS.length && m.root.querySelectorAll('[data-act="art-toggle"]').length === 3, 'Editor: alle Mutationen und 3 Artefakte wählbar');

  // Name ändern: bereinigt im Entwurf, noch nicht gespeichert
  m.type('[data-text="name"]', '  Lichtung GM  ');
  ok(txt(m.root, 'h2').includes('Lichtung GM') && ST.stationKonfig('moosmond', 4)?.name === 'Vergessene Lichtung' && localStorage.getItem(ST.STATIONEN_KEY) === progressBefore,
    'Name bereinigt im Entwurf („Lichtung GM“), Kopf zeigt ihn, gespeicherte Welt/Fortschritt unverändert');
  m.type('[data-text="name"]', '   ');
  ok(txt(m.root, 'h2').includes('Vergessene Lichtung'), 'leerer Name fällt auf den Werknamen zurück');
  m.type('[data-text="name"]', 'Lichtung GM');

  // Typ: alle drei neuen Typen wählbar; NPC/Boss zeigen Hinweis
  m.tap('[data-al-knopf="typ|typ"]');
  const typWerte = m.root.querySelectorAll('.al-lage [data-act="typ"]').map((el) => el.dataset.v);
  ok(['kampf', 'boss', 'npc'].every((v) => typWerte.includes(v)) && typWerte.length === 3, 'Typ-Auswahl bietet Kampf, Bosskampf und NPC-Begegnung');
  m.tap('.al-lage [data-act="typ"][data-v="kampf"]');
  for (const typ of ['npc', 'kampf', 'npc'] as const) {
    waehle(m.root, 'typ', 'typ', typ);
    ok(['Kampf', 'Bosskampf', 'NPC-Begegnung'].some((l) => txt(m.root, '[data-al-knopf="typ|typ"]').includes(l))
      && txt(m.root, '[data-typ-hinweis]').includes(typ === 'npc' ? 'kein Kampf' : 'Kampfstation'), `Typ ${typ} im Entwurf gewählt und angezeigt`);
  }
  ok(!m.root.querySelector('.al-lage'), 'Typ-Auswahl ist wieder zu');

  // Gegnerarten: Art, Level, Anteil, Anzahl je Gegner, hinzufügen/entfernen
  const vorFoe = ST.stationKonfigById('moosmond-4')!.gegner[0];
  waehle(m.root, 'foe-typ', '0', 'gweep');
  ok(txt(m.root, '[data-al-knopf="foe-typ|0"]').includes('Gweep') && ST.stationKonfigById('moosmond-4')!.gegner[0].typ === vorFoe.typ, 'Gegnerart der ersten Zeile im Entwurf auf Gweep geändert');
  m.hold('[data-rg-pm="gegner-level:0"][data-rg-d="1"]');
  m.hold('[data-rg-pm="gegner-anteil:0"][data-rg-d="1"]');
  ok(numFeld(m.root, '[data-rg-feld="gegner-level:0"]') === vorFoe.level + 1 && numFeld(m.root, '[data-rg-feld="gegner-anteil:0"]') === vorFoe.anteil + 1,
    `Level/Anteil per Regler im Entwurf: Level ${vorFoe.level} → ${vorFoe.level + 1}, Anteil ${vorFoe.anteil} → ${vorFoe.anteil + 1} %`);
  m.hold('[data-rg-pm="gegner-anzahl:0"][data-rg-d="1"]');
  ok(numFeld(m.root, '[data-rg-feld="gegner-anzahl:0"]') === 1, 'Anzahl je Gegner im Entwurf auf 1 gesetzt');
  const nFoe = m.root.querySelectorAll('[data-foe]').length;
  m.tap('[data-act="foe-add"]');
  ok(m.root.querySelectorAll('[data-foe]').length === nFoe + 1, 'Gegnerart hinzufügen: +1 und neu gezeichnet');
  m.tap(`[data-act="foe-del"][data-t="${nFoe}"]`);
  ok(m.root.querySelectorAll('[data-foe]').length === nFoe, 'Gegnerart entfernen: wieder -1');
  ok(!q(m.root, '[data-act="foe-del"][data-t="0"]').hasAttribute('disabled'), 'Entfernen-Knopf vorhanden');

  // Anzahl, Schwierigkeit, Dropchancen im Entwurf, dann Vorschau/Übernehmen
  m.hold('[data-rg-pm="anzahl"][data-rg-d="1"]');
  m.hold('[data-rg-pm="leben"][data-rg-d="1"]');
  m.hold('[data-rg-pm="schaden"][data-rg-d="1"]');
  m.hold('[data-rg-pm="tempo"][data-rg-d="-1"]');
  m.hold('[data-rg-pm="drop:sterne"][data-rg-d="-1"]');
  m.type('[data-rg-feld="drop:glut"]', '50');
  ok(numFeld(m.root, '[data-rg-feld="anzahl"]') === ST.werkStation('moosmond', 4)!.anzahl + 1
    && numFeld(m.root, '[data-rg-feld="leben"]') === 1.05 && numFeld(m.root, '[data-rg-feld="schaden"]') === 1.05 && numFeld(m.root, '[data-rg-feld="tempo"]') === 0.95
    && numFeld(m.root, '[data-rg-feld="drop:sterne"]') === 95 && numFeld(m.root, '[data-rg-feld="drop:glut"]') === 50,
    'Anzahl +1, Schwierigkeit Leben/Schaden +0,05, Tempo −0,05, Drop 95 %/50 % im Entwurf');
  m.tap('[data-act="preview"]');
  ok(hasEl(m.root, '[data-preview-planet="moosmond"]') && hasEl(m.root, '[data-act="apply"]'), 'Vorschau öffnet sich mit Übernehmen');
  m.tap('[data-act="apply"]');
  const cfgNow = ST.stationKonfig('moosmond', 4)!;
  ok(cfgNow.name === 'Lichtung GM' && cfgNow.typ === 'npc' && cfgNow.anzahl === ST.werkStation('moosmond', 4)!.anzahl + 1
    && cfgNow.schwierigkeit.leben === 1.05 && cfgNow.schwierigkeit.schaden === 1.05 && cfgNow.schwierigkeit.tempo === 0.95
    && cfgNow.drop.sterne === 95 && cfgNow.drop.glut === 50 && cfgNow.gegner[0].typ === 'gweep' && cfgNow.gegner[0].level === vorFoe.level + 1
    && cfgNow.gegner[0].anteil === vorFoe.anteil + 1 && cfgNow.gegner[0].anzahl === 1,
    'Übernehmen speichert Name, Typ, Gegner, Anzahl, Schwierigkeit und Dropchancen');
  ok(ST.stationLauf('moosmond', 4)?.anzahl === cfgNow.anzahl && ST.stationLauf('moosmond', 4)?.drop.glut === 50 && ST.stationLauf('moosmond', 4)?.gegner[0]?.typ === 'gweep',
    'nächster Lauf (stationLauf) nutzt die gespeicherten GM-Werte');
  const raw = JSON.parse(localStorage.getItem(ST.STATIONEN_GM_KEY)!);
  ok(raw.version === 2 && raw.stationen['moosmond-4'].config.name === 'Lichtung GM' && raw.stationen['moosmond-4'].config.drop.glut === 50
    && localStorage.getItem(ST.STATIONEN_KEY) === progressBefore && localStorage.getItem('ab.dna.v1') === dnaBefore,
    'GM-Stand liegt unter ab.stationen.gm.v1 (version 2); Fortschritt und alte Stände unberührt');
  ok(txt(m.root, '[data-state]').includes('Geändert') && !off(q(m.root, '[data-act="ask"][data-v="reset-station"]')), 'geänderte Station zeigt „Geändert“, Zurücksetzen frei');

  // Reset je Station mit Rückfrage + Abbrechen
  m.tap('[data-act="ask"][data-v="reset-station"]');
  ok(!!m.root.querySelector('[data-act="yes"][data-v="reset-station"]') && txt(m.root, 'h2').includes('Lichtung GM'), 'Stations-Reset fragt nach');
  m.tap('[data-act="no"]');
  ok(!m.root.querySelector('[data-act="yes"]') && txt(m.root, 'h2').includes('Lichtung GM') && ST.stationKonfig('moosmond', 4)!.name === 'Lichtung GM', '„Nein, behalten“ lässt die Station');
  m.tap('[data-act="ask"][data-v="reset-station"]');
  m.tap('[data-act="yes"][data-v="reset-station"]');
  ok(txt(m.root, 'h2').includes('Vergessene Lichtung') && ST.stationKonfig('moosmond', 4)!.name === 'Lichtung GM', 'Stations-Reset setzt im Entwurf zurück, gespeichert noch nicht');
  m.tap('[data-act="preview"]'); m.tap('[data-act="apply"]');
  ok(JSON.stringify(ST.stationKonfig('moosmond', 4)) === JSON.stringify(ST.werkStation('moosmond', 4)) && txt(m.root, '[data-state]').includes('Werkseinstellung')
    && localStorage.getItem(ST.STATIONEN_KEY) === progressBefore, 'Station zurücksetzen übernommen: Werk, Fortschritt bleibt');
  // eine andere Station ändern, Planet-Reset testen
  m.tap('[data-act="overview"]');
  m.tap('[data-act="station"][data-v="moosmond-2"]');
  m.type('[data-text="name"]', 'Farnwald GM');
  m.tap('[data-act="overview"]');
  ok(txt(m.root, '[data-planet-group="moosmond"] [data-station-id="moosmond-2"]').includes('Farnwald GM') && !off(q(m.root, '[data-act="ask"][data-v="reset-planet:moosmond"]')),
    'zweite Station im Entwurf geändert; Planet-Reset ist frei');
  m.tap('[data-act="ask"][data-v="reset-planet:moosmond"]');
  m.tap('[data-act="yes"][data-v="reset-planet:moosmond"]');
  ok(JSON.stringify(ST.stationKonfig('moosmond', 2)) === JSON.stringify(ST.werkStation('moosmond', 2)) && txt(m.root, '[data-planet-group="moosmond"] [data-station-id="moosmond-2"]').includes('Farnwald')
    && localStorage.getItem(ST.STATIONEN_KEY) === progressBefore, 'Planet zurücksetzen: Moosmond auf Werk, Fortschritt bleibt');

  // alle zurücksetzen (andere Station auf anderem Planeten ändern von außen)
  ST.stationAendernById('zuckerfrost-1', (c) => { c.name = 'Frost GM'; });
  ok(txt(m.root, '[data-state]').includes('Geändert') && !off(q(m.root, '[data-act="ask"][data-v="reset-all"]')) && txt(m.root, '.gb-pane').includes('Frost GM'),
    'Änderung von außen zeichnet die Seite neu (Frost GM sichtbar)');
  m.tap('[data-act="ask"][data-v="reset-all"]');
  m.tap('[data-act="yes"][data-v="reset-all"]');
  m.tap('[data-act="preview"]'); m.tap('[data-act="apply"]');
  ok(ST.istWerkGm() && !localStorage.getItem(ST.STATIONEN_GM_KEY) && txt(m.root, '[data-state]').includes('Werkseinstellung')
    && localStorage.getItem(ST.STATIONEN_KEY) === progressBefore && localStorage.getItem('ab.dna.v1') === dnaBefore,
    'Alle Stationen zurücksetzen: Werk, GM-Schlüssel weg, Fortschritt und alte Stände bleiben');
  // Esc im Editor → Übersicht, Esc in der Übersicht → zurück
  m.tap('[data-act="station"][data-v="moosmond-1"]');
  q(m.root, '.gm-back').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
  ok(!!m.root.querySelector('[data-planet-group="moosmond"]') && m.backs === 0, 'Esc im Editor: zurück zur Übersicht');
  dom.press('Escape', dom.body as unknown as FakeEl);
  ok(m.backs === 1, 'Esc in der Übersicht: zurück zum Game Master');
  m.stop();
  ok(['pointerup', 'pointermove', 'pointercancel', 'keydown', 'resize'].every((t) => (winOn.get(t) ?? []).length === 0) && dom.windowListeners('keydown') === 0 && !dom.body.querySelector('.al-lage'),
    'GM-Seite geschlossen: nichts lauscht mehr, keine Auswahlliste offen');
  clock.tick(10_000);
  ok(clock.pending === 0, 'GM-Seite geschlossen: keine Uhr läuft mehr');
}

// GM-Bereich: Kachel öffnet die Seite
{
  const calls: string[] = [];
  const m = mount('gm-area', (root, back) => gm.mountGmArea(root, {
    audio: audio as never, fx: fx as never, back,
    monster: () => calls.push('monster'), encounters: () => calls.push('encounter'), character: () => calls.push('char'), kampf: () => calls.push('kampf'),
    planeten: () => calls.push('planeten'), artefakte: () => calls.push('artefakte'), profile: () => calls.push('profile'), freischalt: () => calls.push('freischalt'),
    stationen: () => calls.push('stationen'), logout: () => calls.push('logout'),
  }));
  ok(m.built && !!m.root.querySelector('button[data-gm="stationen"]') && txt(m.root, '[data-gm="stationen"]').includes('Stationen'), 'GM-Bereich hat die Kachel „Stationen“');
  m.tap('[data-gm="stationen"]');
  ok(calls.join() === 'stationen', 'Kachel „Stationen“ öffnet die Seite (Rückruf stationen)');
  m.stop();
}

// ================================================================ 2. Stationskarte in der Lobby (zweite Stufe, Auftrag 007)
console.log('\n— Stationskarte in der Planetenansicht');
usePreviewEnv({ gl() { throw new Error('kein WebGL im Test'); }, blob() { throw new Error('unerwartet'); }, copy: () => false });
const runs: (unknown)[] = [];
function lobbyWith(enter = true) {
  const lobby = new Lobby({
    audio: audio as never, fx: fx as never, art: art as never,
    hooks: { start: () => runs.push(M.aktuelleStartWahl()), gm() {}, settings() {}, help() {}, page() {}, },
  });
  const root = new FakeEl('div');
  root.className = 'overlay lobby';
  dom.body.appendChild(root);
  const stop = lobby.mount(root as never, true);
  if (enter) root.querySelector('.lob-planet')!.click();
  return { lobby, root, stop };
}
const stationBtn = (root: FakeEl, nr: number) => q(root, `[data-lob="station"][data-nr="${nr}"]`);
const stationMarkers = (root: FakeEl) => [...root.querySelectorAll('.lob-orbit [data-lob="station"]')];
const turnOf = (root: FakeEl) => q(root, '[data-stage]').style.getPropertyValue('--orbit-turn');

fresh();
{
  const { root, stop } = lobbyWith(false);
  ok(root.dataset.view === 'planets' && !root.querySelector('.lob-route') && stationMarkers(root).length === 0 && !root.querySelector('[data-go]')
    && !root.textContent.includes('Einschlagstelle') && !root.textContent.includes('Farnwald'), 'Übersicht: keine Stationskarte, keine Stationsnamen, kein „Starten“');
  root.querySelector('.lob-planet')!.click();
  ok(root.dataset.view === 'planet' && root.querySelectorAll('.lob-route').length === 1 && root.querySelectorAll('.lob-orbit').length === 1
    && root.querySelectorAll('.lob-orbit .lob-orbit-ring [data-lob="station"]').length === 7, 'Planet geöffnet: Stationskarte mit sieben anwählbaren Punkten um den Planeten');
  ok(stationMarkers(root).every((b, i) => b.tag === 'button' && b.dataset.nr === String(i + 1) && b.dataset.stationId === undefined && b.dataset.id === `moosmond-${i + 1}`),
    'sieben Stationspunkte mit Nummer und stabiler Kennung (kein data-station der Startauswahl)');
  ok(new Set(stationMarkers(root).map((b) => b.style.getPropertyValue('--a'))).size === 7
    && stationMarkers(root).every((b) => b.closest('[data-stage]') === q(root, '[data-stage]') && b.style.getPropertyValue('--a').endsWith('deg')),
    'die sieben Punkte stehen räumlich getrennt auf dem Ring um den Planeten (eigene Winkel, in der Bühne)');
  ok(stationBtn(root, 1).dataset.zustand === 'verfuegbar' && stationBtn(root, 1).classList.contains('sel') && stationBtn(root, 1).getAttribute('aria-pressed') === 'true'
    && stationBtn(root, 1).querySelector('.lob-st-dot') !== null, 'frisch: Station 1 verfügbar, leuchtet und ist vorausgewählt');
  ok([2, 3, 4, 5, 6, 7].every((n) => stationBtn(root, n).dataset.zustand === 'gesperrt' && !!stationBtn(root, n).querySelector('.lob-st-state svg')),
    'Stationen 2–7: gesperrt mit Schloss');
  ok(stationBtn(root, 1).querySelector('.lob-st-nr')?.textContent === '1' && stationBtn(root, 1).textContent.includes('Einschlagstelle'), 'Station 1 zeigt Nummer und (versteckt) ihren Namen');
  ok(stationMarkers(root).every((b) => !!b.querySelector('.lob-st-ico svg') && !!b.querySelector('.lob-st-state')), 'jeder Punkt trägt Typ-Symbol und Zustandszeichen');
  const line = txt(root, '[data-station-status]');
  ok(line.includes('Station 1/7') && line.includes('Einschlagstelle') && line.includes('verfügbar') && line.includes('Kampf'), `Statuszeile nennt Station 1/7, Namen, Zustand und Typ („${line}“)`);
  ok(!!q(root, '[data-lob="back"]') && q(root, '[data-lob="back"]').textContent.includes('Zurück') && q(root, '[data-lob="back"]').getAttribute('aria-label')!.includes('Planetenübersicht'),
    'klarer Rückweg: „Zurück“-Knopf zur Planetenübersicht');
  const turn0 = turnOf(root);

  // Tipp auf gesperrte Station: Hinweis im Terminal, Auswahl bleibt
  audio.played.length = 0;
  stationBtn(root, 2).click();
  ok(txt(root, '[data-said]').includes('Station 2/7') && txt(root, '[data-said]').includes('Farnwald') && txt(root, '[data-said]').includes('gesperrt') && txt(root, '[data-said]').includes('Kampf'),
    'Tipp auf gesperrte Station: Terminal nennt Station 2/7, Namen, Zustand und Typ');
  ok(txt(root, '[data-said]').includes('schließe zuerst Station 1/7 ab') && stationBtn(root, 1).classList.contains('sel') && stationBtn(root, 2).classList.contains('nope') && !stationBtn(root, 2).classList.contains('sel'),
    'gesperrte Station bleibt ungewählt, nennt die fehlende Voraussetzung und wackelt');
  ok(audio.played.some((x) => x[0] === 'crack') && !audio.played.some((x) => x[0] === 'reveal') && turnOf(root) === turn0, 'gesperrte Station: dumpfer Klang, kein Glöckchen, Ring bleibt stehen');
  clock.tick(24 * 100);
  ok(txt(root, '[data-type]') === txt(root, '[data-said]'), 'Terminal tippt den Hinweis');
  clock.tick(5000);

  // Station 1 abschließen → 2 wird verfügbar; neu aufgebaut ist die erste spielbare Station vorausgewählt
  ST.stationAbschliessen('moosmond', 1);
  ok(stationBtn(root, 1).dataset.zustand === 'abgeschlossen' && stationBtn(root, 2).dataset.zustand === 'verfuegbar' && stationBtn(root, 2).getAttribute('aria-disabled') === 'false',
    'Fortschritt kommt live an: 1 abgeschlossen, 2 verfügbar');
  stop();
  ok(clock.pending === 0 && dom.windowListeners('keydown') === 0, 'Lobby geschlossen: keine Zeitgeber oder Tastenlauscher übrig');
  const again = lobbyWith();
  ok(stationBtn(again.root, 2).classList.contains('sel') && txt(again.root, '[data-station-status]').includes('Station 2/7') && txt(again.root, '[data-station-status]').includes('verfügbar'),
    'neu geöffnet: erste spielbare Station 2 ist vorausgewählt');
  again.stop();
  const l2 = lobbyWith();
  // Station 1 (abgeschlossen) direkt wiederholbar wählen; Planet dreht sich mit dem Ring zur Auswahl
  const beforeTurn = turnOf(l2.root);
  stationBtn(l2.root, 1).click();
  const afterTurn = turnOf(l2.root);
  ok(stationBtn(l2.root, 1).classList.contains('sel') && stationBtn(l2.root, 1).getAttribute('aria-pressed') === 'true' && txt(l2.root, '[data-station-status]').includes('abgeschlossen')
    && txt(l2.root, '[data-station-status]').includes('Station 1/7'), 'abgeschlossene Station 1 ist wiederholbar wählbar; Status zeigt „abgeschlossen“');
  ok(afterTurn !== beforeTurn && afterTurn.endsWith('deg'), 'Stationswechsel dreht den Ring/Planeten (Drehwinkel ändert sich)');
  // Station 2 wählen und Starten → Heldenwahl direkt, Auswahl wird übernommen
  stationBtn(l2.root, 2).click();
  ok(stationBtn(l2.root, 2).classList.contains('sel') && txt(l2.root, '[data-station-status]').includes('Station 2/7 · Farnwald · verfügbar · Kampf') && turnOf(l2.root) !== afterTurn,
    'Station 2 ausgewählt; Statuszeile nennt Station, Namen, Zustand, Typ; Ring dreht weiter');
  audio.played.length = 0;
  q(l2.root, '[data-go]').click();
  ok(!l2.root.querySelector('.sw-sheet') && !!l2.root.querySelector('.hw-sheet') && M.aktuelleStartWahl()?.modus === 'einzelmission' && M.aktuelleStartWahl()?.station === 2 && M.aktuelleStartWahl()?.planet === 'moosmond',
    '„Starten“ mit gewählter Station öffnet die Heldenwahl für genau diese Station (Einzelmission 2)');
  dom.press('Escape');
  clock.tick(500);
  ok(!l2.root.querySelector('.hw-sheet') && M.aktuelleStartWahl() === null && !!l2.root.querySelector('.lob-route') && l2.root.dataset.view === 'planet',
    'Heldenwahl mit Esc: zurück zur Lobby-Planetenansicht, Startwahl verworfen');
  l2.stop();
}
// Pfeiltasten, gesperrte Stationen, gesperrter Planet, fertiger Planet
fresh();
{
  ST.stationAbschliessen('moosmond', 1);
  ST.stationAbschliessen('moosmond', 2);
  const { lobby, root, stop } = lobbyWith(false);
  ok(root.dataset.view === 'planets' && lobby.planet.id === 'moosmond', 'frisch geöffnet: Planetenübersicht mit Moosmond');
  // gesperrter Planet in der Übersicht: nur Sperr-Hinweis, keine Stationen, kein Starten
  dom.press('ArrowRight');
  ok(lobbyPlanet(root, 'zuckerfrost') && !root.querySelector('.lob-route') && stationMarkers(root).length === 0 && !root.querySelector('[data-go]'), 'Pfeil rechts: gesperrter Planet ohne Stationen und ohne „Starten“');
  q(root, '.lob-planet').click();
  ok(lobbyPlanet(root, 'zuckerfrost') && root.dataset.view === 'planets' && stationMarkers(root).length === 0 && !root.querySelector('[data-go]')
    && txt(root, '[data-said]').includes('gesperrt') && txt(root, '[data-said]').includes('Schließe Planet 1 ab'), 'Tipp auf gesperrten Planeten: nur Sperr-Hinweis im Terminal, keine Stationen');
  dom.press('Enter');
  ok(root.dataset.view === 'planets' && stationMarkers(root).length === 0 && !root.querySelector('[data-go]'), 'Enter auf gesperrtem Planeten: ebenfalls nur der Hinweis');
  dom.press('ArrowLeft');
  ok(lobby.planet.id === 'moosmond' && root.dataset.view === 'planets', 'Pfeil links: zurück zu Moosmond in der Übersicht');
  dom.press('Enter');
  ok(root.dataset.view === 'planet' && stationBtn(root, 3).classList.contains('sel') && stationMarkers(root).length === 7, 'Enter öffnet Moosmond: Station 3 (erste freie) ist vorausgewählt');
  const btn3 = stationBtn(root, 3);
  dom.press('ArrowRight', btn3);
  ok(stationBtn(root, 1).classList.contains('sel') && txt(root, '[data-station-status]').includes('Station 1/7'), 'Pfeil rechts auf der Karte: nächste freie Station (3 → 1, gesperrte werden übersprungen)');
  dom.press('ArrowLeft', stationBtn(root, 1));
  ok(stationBtn(root, 3).classList.contains('sel'), 'Pfeil links: zurück zu Station 3');
  dom.press('ArrowUp', dom.body as unknown as FakeEl);
  ok(stationBtn(root, 2).classList.contains('sel'), 'Pfeil hoch: vorige freie Station (3 → 2)');
  dom.press('ArrowDown', dom.body as unknown as FakeEl);
  ok(stationBtn(root, 3).classList.contains('sel'), 'Pfeil runter: nächste freie Station (2 → 3)');
  dom.press('Home', stationBtn(root, 3));
  ok(stationBtn(root, 1).classList.contains('sel'), 'Pos1 auf der Karte: erste freie Station');
  dom.press('End', stationBtn(root, 1));
  ok(stationBtn(root, 3).classList.contains('sel'), 'Ende auf der Karte: letzte freie Station');
  // Tab: alle sieben sind normale Knöpfe in DOM-Reihenfolge
  ok(stationMarkers(root).every((b) => b.tag === 'button' && b.getAttribute('type') === 'button' && !b.hasAttribute('disabled') && b.getAttribute('tabindex') === null),
    'Tabs: alle sieben Stationen sind normale Tab-Knöpfe in Reihenfolge 1→7');
  // Pfeil rechts am Körper bleibt in der Planetenansicht und wechselt die Station (nicht den Planeten)
  dom.press('ArrowRight', dom.body as unknown as FakeEl);
  ok(lobbyPlanet(root, 'moosmond') && root.dataset.view === 'planet' && stationBtn(root, 1).classList.contains('sel'), 'Pfeiltaste am Körper wechselt in der Planetenansicht die Station, nicht den Planeten');
  dom.press('ArrowLeft', dom.body as unknown as FakeEl);
  ok(stationBtn(root, 3).classList.contains('sel'), 'Pfeil links am Körper: zurück zur gewählten Station');
  // Escape führt zurück zur Planetenübersicht
  dom.press('Escape');
  ok(root.dataset.view === 'planets' && lobby.planet.id === 'moosmond' && !root.querySelector('.lob-route') && stationMarkers(root).length === 0 && !root.querySelector('[data-go]'),
    'Escape: zurück zur Planetenübersicht, keine Stationen mehr sichtbar');
  stop();
}
function lobbyPlanet(root: FakeEl, id: string) {
  const stage = root.querySelector('[data-stage]');
  return !!stage && stage.dataset.planet === id;
}
// gesperrte Station: Starten nennt die Voraussetzung, kein Start
fresh();
{
  const { root, stop } = lobbyWith();
  stationBtn(root, 2).click();
  q(root, '[data-go]').click();
  ok(!root.querySelector('.sw-sheet') && !root.querySelector('.hw-sheet') && txt(root, '[data-said]').includes('Station 2/7') && txt(root, '[data-said]').includes('gesperrt'),
    'Starten nach gesperrter Stationsauswahl: Hinweis im Terminal, kein Start');
  stop();
}
// fertiger Planet: alle sieben abgeschlossen, alle wählbar; nicht-Kampf-Typ in Status
fresh();
{
  for (let n = 1; n <= 7; n++) ST.stationAbschliessen('moosmond', n);
  const { root, stop } = lobbyWith(false);
  ok(q(root, '.lob-open').textContent.includes('abgeschlossen') && q(root, '.lob-open').classList.contains('done'), 'fertiger Planet: Übersicht zeigt „abgeschlossen“');
  root.querySelector('.lob-planet')!.click();
  const all = stationMarkers(root);
  ok(all.length === 7 && all.every((b) => b.dataset.zustand === 'abgeschlossen' && !!b.querySelector('.lob-st-check') && b.getAttribute('aria-disabled') === 'false'),
    'fertiger Planet: alle sieben Stationen abgeschlossen (Haken) und wählbar');
  ok(stationBtn(root, 1).classList.contains('sel'), 'fertiger Planet: Auswahl startet bei Station 1');
  for (const n of [4, 7, 2, 1]) {
    stationBtn(root, n).click();
    ok(stationBtn(root, n).classList.contains('sel') && stationBtn(root, n).getAttribute('aria-pressed') === 'true', `Station ${n} auf fertigem Planeten direkt wählbar`);
  }
  stationBtn(root, 4).click();
  const st4 = txt(root, '[data-station-status]');
  ok(st4.includes('Station 4/7') && st4.includes('Vergessene Lichtung') && st4.includes('abgeschlossen') && (st4.includes('NPC-Begegnung') || st4.includes('NPC')),
    'Statuszeile nennt auch Typ und Zustand der gewählten Station 4 (NPC-Begegnung)');
  stop();
}
// Standardweg ohne Stationswahl bleibt die bestehende Startauswahl
fresh();
{
  const { root, stop } = lobbyWith();
  q(root, '[data-go]').click();
  ok(!!root.querySelector('.sw-sheet') && !root.querySelector('.hw-sheet'), 'Starten ohne Stationswahl öffnet weiter die bestehende Startauswahl');
  stop();
}
// GM-Name/Typ erscheinen auf der Karte
fresh();
{
  ST.stationAendernById('moosmond-1', (c) => { c.name = 'Neue Einschlagstelle'; c.typ = 'npc'; });
  const { root, stop } = lobbyWith();
  ok(stationBtn(root, 1).textContent.includes('Neue Einschlagstelle') && stationBtn(root, 1).dataset.typ === 'npc' && txt(root, '[data-station-status]').includes('NPC-Begegnung'),
    'GM-Name und -Typ erscheinen auf der Stationskarte und in der Statuszeile');
  stop();
}

// ================================================================ 3. CSS und Anbindung
console.log('\n— CSS und Anbindung');
{
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
  const cssL = strip(read('src/ui/lobby.css'));
  ok([...cssL].reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0) === 0 && (cssL.match(/\(/g) ?? []).length === (cssL.match(/\)/g) ?? []).length, 'lobby.css: Klammern gehen auf');
  ok(/\.lob-route \{/.test(cssL) && /\.lob-orbit-ring \{/.test(cssL) && /\.lob-station \{[^}]*transform: rotate\(var\(--a\)\) translateX\(var\(--lob-r\)\)/.test(cssL)
    && /\.lob-station\.sel/.test(cssL) && /\.lob-st-check/.test(cssL) && /\.lob-st-dot/.test(cssL)
    && /data-rings="2"/.test(cssL) && /data-dense="1"/.test(cssL) && /@property --orbit-turn/.test(cssL)
    && /@media \(max-height: 700px\) and \(max-width: 879px\)/.test(cssL) && /@media \(min-width: 880px\) and \(min-height: 560px\)/.test(cssL),
    'lobby.css: Stationspunkte auf dem Ring, Drehung zur Auswahl, Auswahl/Haken/Licht, wenige/viele Stationen und Handy-/Rechner-Anordnung gestaltet');
  ok(!/\.lob-route-track/.test(cssL) && !/\.lob-station \+ \.lob-station::before/.test(cssL), 'lobby.css: keine gerade Stationskette/Liste mehr, sondern räumlich getrennte Punkte');
  const cssG = strip(read('src/ui/gmstationen.css'));
  const srcG = strip(read('src/ui/gmstationen.ts')).replace(/^\s*\/\/.*$/gm, '');
  const depth = [...cssG].reduce((n, ch) => (n < 0 ? n : n + (ch === '{' ? 1 : ch === '}' ? -1 : 0)), 0);
  ok(depth === 0 && (cssG.match(/\(/g) ?? []).length === (cssG.match(/\)/g) ?? []).length, 'gmstationen.css: Klammern gehen auf');
  const used = new Set([...srcG.matchAll(/\bgmsta-[a-z][\w-]*/g)].map((x) => x[0]));
  const styled = new Set([...cssG.matchAll(/\.(gmsta-[a-z][\w-]*)/g)].map((x) => x[1]));
  const unstyled = [...used].filter((k) => !styled.has(k)), dead = [...styled].filter((k) => !used.has(k));
  ok(unstyled.length === 0 && dead.length === 0, `gmstationen.css: ${used.size} gmsta-Klassen im Code, alle gestaltet, keine tote Gestaltung${unstyled.length ? ` – ohne Stil: ${unstyled.join(', ')}` : ''}${dead.length ? ` – ohne Verwendung: ${dead.join(', ')}` : ''}`);
  ok(/\.st-ico \{/.test(cssG) && /@media \(min-width: 880px\) and \(min-height: 560px\)/.test(cssG), 'gmstationen.css: Typ-Symbole und Rechner-Anordnung da');
  const gmSrc = read('src/ui/gm.ts'), hudSrc = read('src/ui/hud.ts'), pkg = read('package.json');
  ok(gmSrc.includes('data-gm="stationen"') && gmSrc.includes('stationen?(): void') && gmSrc.includes("d.stationen?.()"), 'gm.ts: Kachel und Rückruf für Stationen');
  ok(hudSrc.includes('mountGmStationen') && hudSrc.includes('stationen: () => this.gmStationen()') && hudSrc.includes('private gmStationen()'), 'hud.ts: GM-Seite Stationen angebunden');
  ok(pkg.includes('stationen-ui-check.mts'), 'stationen-ui-check ist in package.json aufgenommen');
  const lobbySrc = read('src/ui/lobby.ts');
  ok(lobbySrc.includes('stationenVon(pl.id)') && lobbySrc.includes('stationRouteHtml') && lobbySrc.includes('orbitHtml') && lobbySrc.includes('stationPick') && lobbySrc.includes('stationStep') && lobbySrc.includes('setzeStart'),
    'lobby.ts: datengetriebene Karte, räumliche Punkte, Auswahl, Tasten und Start der gewählten Station');
}

console.warn = warn;
console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
