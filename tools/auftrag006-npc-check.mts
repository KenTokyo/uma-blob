/** Auftrag 006 Schritt 3 (Gespräch 9): NPC-Katalog, Begegnungs-Editor, Voraussetzungen, Dialog/Shop/„Weiter“, einmalige
 * Belohnungen und das Moosmond-Standardbeispiel – Logik + Oberfläche ohne Browser (tools/minidom.mts). */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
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
const NP = await import('../src/game/npcs.ts');
const NB = await import('../src/game/npcbegegnungen.ts');
const NF = await import('../src/game/npcflow.ts');
const F = await import('../src/game/freischalt.ts');
const D = await import('../src/game/dna.ts');
const A = await import('../src/game/archiv.ts');
const { Sim } = await import('../src/game/sim.ts');
const { Game } = await import('../src/game/game.ts');
const { Hud } = await import('../src/ui/hud.ts');
const { mountGmNpc } = await import('../src/ui/gmnpc.ts');
const { mountNpcFlow } = await import('../src/ui/npcdialog.ts');
const { mountGmArea } = await import('../src/ui/gm.ts');
const { Lobby } = await import('../src/ui/lobby.ts');
const { PLANETS, setzePlanetOffenOverride } = await import('../src/ui/lobbydata.ts');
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
const inputVal = (root: FakeEl, sel: string) => { const e = q(root, sel) as unknown as { value?: string; getAttribute?: (k: string) => string | null; textContent?: string }; return e.value || e.getAttribute?.('value') || e.textContent || ''; };

function mount(cls: string, fn: (root: HTMLElement, back: () => void) => () => void) {
  const root = new FakeEl('div'); root.className = `overlay gm gm-beg ${cls}`; dom.body.appendChild(root);
  let backs = 0, stop: () => void = () => {}, built = true;
  try { stop = fn(root as unknown as HTMLElement, () => { backs++; }); } catch (e) { built = false; console.error(e); }
  return {
    root, built, get backs() { return backs; }, stop() { stop(); root.remove(); },
    tap(sel: string) { const e = q(root, sel); e.click(); return e; },
    type(sel: string, v: string) { const i = q(root, sel); (i as unknown as { value: string }).value = v; i.dispatchEvent(new FakeEvent('input')); i.dispatchEvent(new FakeEvent('change')); },
    hold(sel: string, ms = 100) { q(root, sel).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 30 })); clock.tick(ms); letGo(); },
  };
}
type M = ReturnType<typeof mount>;
const choose = (root: FakeEl, act: string, t: string, v: string) => {
  q(root, `[data-al-knopf="${act}|${t}"]`).click();
  q(root, `.al-lage [data-act="${act}"][data-v="${v}"]`).click();
};
const apply = (m: M) => { if (!has(m.root, '[data-act="apply"]')) m.tap('[data-act="preview"]'); m.tap('[data-act="apply"]'); };
const cancelPreview = (m: M) => m.tap('[data-act="cancel-preview"]');
const tabTo = (m: M, v: string) => m.tap(`[data-act="tab"][data-v="${v}"]`);

function fresh() {
  store.clear();
  for (const p of PLANETS) setzePlanetOffenOverride(p.id, undefined);
  ST.ladeStationen(localStorage as unknown as Storage); ST.ladeStationenGm(localStorage as unknown as Storage);
  ST.stationenZurueck(); ST.stationenGmZurueck();
  F.ladeFreischalt(localStorage as unknown as Storage); D.ladeDna(localStorage as unknown as Storage);
  A.ladeArchiv(localStorage as unknown as Storage); NB.ladeNpcStand(localStorage as unknown as Storage);
  NB.npcStandZurueck();
  localStorage.removeItem(ST.STATIONEN_GM_KEY);
  audio.played.length = 0;
}

// ================================================================ 1. Kern: Waren, Startartefakte, Besuchsauflösung
console.log('\n— Kern: Händlerwaren, Startartefakte, deterministische Besuche');
{
  fresh();
  F.aendereFreischalt((d) => { d.kristalle = 3; d.mods = ['hoerner']; });
  const b1 = NB.npcKaufen('npc-haendler', 'dna-probe', {});
  ok(b1.ok && D.dnaKonto() === 10 && F.lobbyWerte().kristalle === 1, 'Händler: DNA-Gutschein auch ohne Lauf gekauft, Kristalle abgezogen, DNA gutgeschrieben');
  const b2 = NB.npcKaufen('npc-haendler', 'kristall-probe', {});
  ok(!b2.ok && b2.grund === 'teuer' && D.dnaKonto() === 10 && F.lobbyWerte().kristalle === 1, 'zu wenig DNA: kein Abzug, kein Gutschein');
  D.gibDna(20);
  const b3 = NB.npcKaufen('npc-haendler', 'kristall-probe', {});
  ok(b3.ok && D.dnaKonto() === 15 && F.lobbyWerte().kristalle === 3, 'Händler: Kristall-Gutschein gekauft, DNA abgezogen, Kristalle gutgeschrieben');
  const b4 = NB.npcKaufen('npc-haendler', 'heilung-50', {});
  ok(!b4.ok && b4.grund === 'nur-im-lauf' && D.dnaKonto() === 15, 'Heilung außerhalb eines Laufs abgelehnt, kein Abzug');
  D.gibDna(10);
  const sim = new Sim(7, { station: { planet: 'moosmond', nr: 1 } });
  sim.main.hp = 1;
  const b5 = NB.npcKaufen('npc-haendler', 'heilung-50', { sim });
  ok(b5.ok && sim.main.hp > 1, 'Heilung im Lauf wirkt weiterhin');
  ok(!!ST.npcById('npc-haendler')?.sortiment.find((w) => w.id === 'dna-probe' && w.art === 'dna' && w.preis === 2 && w.waehrung === 'kristalle'), 'Standard-Händler hat DNA-/Kristall-Gutschein mit Preis und Währung');
}
{
  fresh();
  D.gibDna(60);
  const art1 = NB.npcKaufen('npc-sammler', 'art-sterne', {});
  ok(art1.ok && D.dnaKonto() === 35 && NB.npcStartArtefakte().includes('sterne'), 'Artefaktsammler außerhalb Lauf: Artefakt für nächsten Lauf gutgeschrieben, DNA abgezogen');
  const art2 = NB.npcKaufen('npc-sammler', 'art-sterne', {});
  ok(!art2.ok && art2.grund === 'schon-da' && D.dnaKonto() === 35, 'doppeltes Startartefakt abgelehnt, kein Abzug');
  const start = NB.verbraucheNpcStartArtefakte();
  ok(start.includes('sterne') && NB.npcStartArtefakte().length === 0, 'Startartefakt genau einmal für den nächsten Lauf entnommen');
  const sim = new Sim(7, { startArtefakte: start });
  ok(sim.artefacts.has('sterne'), 'Sim startet mit gekauftem Startartefakt');
}
{
  fresh();
  const leer = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-1', 'station', { seed: 1, visitKey: 'leer-1' });
  ok(leer.konfiguriert === 0 && !leer.erscheint && leer.grund === 'keine-begegnung' && leer.weiter === true && leer.npc === null, 'keine konfigurierte Begegnung: keine Auslosung, direkter Weiter-Weg');
  const h1 = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-4', 'station', { seed: 1, visitKey: 'h-v1' });
  const h2 = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-4', 'station', { seed: 1, visitKey: 'h-v1' });
  const h3 = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-4', 'station', { seed: 1, visitKey: 'h-v2' });
  ok(h1.konfiguriert === 1 && h1.erscheint && h1.grund === 'ok' && h1.npc?.id === 'npc-haendler' && h1.begegnung?.id === 'moosmond-4-haendler' && h1.weiter === true
    && JSON.stringify(h1) === JSON.stringify(h2) && h3.erscheint, 'Moosmond 4: Händler 100 % bei jedem Besuch, gleicher Besuchsschlüssel liefert dasselbe Ergebnis');
  ok(NF.npcKonfiguriert('moosmond', 'moosmond-4', 'station') && !NF.npcKonfiguriert('moosmond', 'moosmond-4', 'vorKampf'), 'Ort/Zeitpunkt-Prüfung');
  const s1 = NF.npcBesuchSchluessel('test', 'moosmond-4', 'station', 1000), s2 = NF.npcBesuchSchluessel('test', 'moosmond-4', 'station', 1000);
  ok(s1 !== s2 && s1.includes('moosmond-4'), 'neue Besuchsschlüssel sind eindeutig');
  fresh();
  let treffer = -1;
  for (let seed = 1; seed < 500; seed++) if (NP.npcChanceTrifft(20, seed, 'moosmond-6-blob|blob-1')) { treffer = seed; break; }
  ok(treffer > 0, 'passender Seed für 20-%-Blob gefunden');
  const b1 = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-6', 'nachSieg', { seed: treffer, visitKey: 'blob-1', runId: 'R1' });
  const b2 = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-6', 'nachSieg', { seed: treffer, visitKey: 'blob-2', runId: 'R1' });
  ok(b1.erscheint && b1.npc?.id === 'npc-blob' && !b2.erscheint && b2.grund === 'limit' && b2.weiter === true && b2.npc === null, 'Moosmond 6: Blob 20 % nach Sieg, höchstens einmal pro Spielstand, danach Weiter');
  fresh();
  ST.begegnungHinzufuegen({ id: 'fail-enc', npcId: 'npc-haendler', planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'vorKampf', chance: 0, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } });
  const fail = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-2', 'vorKampf', { seed: 2, visitKey: 'f1' });
  ok(fail.konfiguriert === 1 && !fail.erscheint && fail.grund === 'chance' && fail.npc === null && fail.weiter === true, 'Chance 0 %: kein NPC, direkter Weiter-Weg');
  fresh();
  ST.begegnungHinzufuegen({ id: 'pre-enc', npcId: 'npc-blob', planet: 'moosmond', stationId: 'moosmond-1', zeitpunkt: 'vorKampf', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'planetAbgeschlossen', id: 'moosmond' } });
  const pre0 = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-1', 'vorKampf', { seed: 2, visitKey: 'pre1' });
  ok(!pre0.erscheint && pre0.grund === 'voraussetzung' && pre0.npc === null && pre0.weiter === true, 'Voraussetzung nicht erfüllt: kein NPC, keine Auslosung, Weiter');
  ST.stationAbschliessen('moosmond', 7);
  const pre1 = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-1', 'vorKampf', { seed: 2, visitKey: 'pre2' });
  ok(pre1.erscheint && pre1.npc?.id === 'npc-blob', 'Voraussetzung nach Boss-Abschluss erfüllt: NPC erscheint');
  fresh();
  const st0 = NB.npcBelohnungStatus('moosmond-6-blob', { runId: 'r1' });
  const cl1 = NB.npcBelohnungAbholen('moosmond-6-blob', { runId: 'r1' });
  const st1 = NB.npcBelohnungStatus('moosmond-6-blob', { runId: 'r1' });
  const cl2 = NB.npcBelohnungAbholen('moosmond-6-blob', { runId: 'r1' });
  ok(st0.hat && st0.offen && cl1.ok && !st1.offen && !cl2.ok && cl2.grund === 'schon', 'Belohnungsstatus: vor Abholen offen, danach geschlossen, zweiter Abruf gibt nichts');
}

// ================================================================ 2. GM-Seite „NPCs“: Katalog
console.log('\n— GM-Seite NPCs: NPC-Katalog');
{
  fresh();
  const progressBefore = localStorage.getItem(ST.STATIONEN_KEY);
  const m = mount('gm-npc', (root, back) => mountGmNpc(root, { audio: audio as never, fx: fx as never, back }));
  // Overnight 01 (Teil 03): 13 alte Standard-NPCs + 8 besondere Overnight-01-NPCs
  ok(m.built && txt(m.root, 'h1') === 'NPCs' && m.root.querySelectorAll('.gb-tab').length === 2 && m.root.querySelectorAll('.gmnp-npc').length === 21,
    'GM-Seite NPCs baut sich mit zwei Reitern und 21 Standard-NPCs (13 alte + 8 Overnight 01)');
  ok(txt(m.root, '.gmnp-npc[data-npc-id="npc-haendler"]').includes('Blob-Händler') && txt(m.root, '.gmnp-npc[data-npc-id="npc-haendler"]').includes('Händler')
    && txt(m.root, '.gmnp-npc[data-npc-id="npc-sammler"]').includes('Artefaktsammler') && txt(m.root, '.gmnp-npc[data-npc-id="npc-blob"]').includes('Blob-Begegnung'),
    'Katalogkarten zeigen Name, feste Funktion und Kennung');
  // Neuen Händler anlegen und bearbeiten
  m.tap('[data-act="npc-add"][data-t="haendler"]');
  ok(txt(m.root, 'h2').includes('Neuer Händler') && txt(m.root, '.gmnp-head small').includes('Kennung npc-1') && txt(m.root, '.gmnp-head small').includes('Funktion fest')
    && !has(m.root, '[data-al-knopf="npc-funktion"]'), 'Neuer NPC: eigene stabile ID, Funktion fest (nicht umschaltbar)');
  m.type('[data-text="npc-name"]', '  Kräuter-Opa  ');
  ok(txt(m.root, 'h2').includes('Kräuter-Opa') && !ST.npcById('npc-1'), 'Name im Entwurf bereinigt, noch nicht gespeichert');
  m.type('[data-text="npc-dialog"]', 'Hallo, ich habe frische Proben.');
  const beforeWares = m.root.querySelectorAll('.gmnp-ware').length;
  m.tap('[data-act="ware-add"]');
  ok(m.root.querySelectorAll('.gmnp-ware').length === beforeWares + 1, 'Ware hinzufügen: +1 im Entwurf');
  const wareIds = m.root.querySelectorAll('.gmnp-ware').map((el) => el.dataset.wareId);
  const lastId = wareIds[wareIds.length - 1];
  m.tap(`[data-act="ware-del"][data-v="${lastId}"]`);
  ok(m.root.querySelectorAll('.gmnp-ware').length === beforeWares, 'Ware entfernen: wieder -1');
  m.type('[data-text="ware-preis:0"]', '7');
  choose(m.root, 'ware-waehrung', '0', 'kristalle');
  ok(has(m.root, '[data-al-knopf="ware-waehrung|0"]'), 'Preis und Währung einer Ware im Entwurf geändert');
  // Vorschau/Abbrechen speichert nicht, Übernehmen speichert
  m.tap('[data-act="preview"]');
  ok(has(m.root, '[data-act="apply"]') && has(m.root, '[data-act="cancel-preview"]'), 'Vorschau mit Übernehmen/Abbrechen');
  cancelPreview(m);
  ok(!ST.npcById('npc-1') && localStorage.getItem(ST.STATIONEN_GM_KEY) === null, 'Abbrechen der Vorschau speichert neuen NPC nicht');
  apply(m);
  const neu = ST.npcById('npc-1');
  ok(!!neu && neu.name === 'Kräuter-Opa' && neu.dialog === 'Hallo, ich habe frische Proben.' && neu.sortiment[0].preis === 7 && neu.sortiment[0].waehrung === 'kristalle'
    && localStorage.getItem(ST.STATIONEN_KEY) === progressBefore, 'Übernehmen speichert neuen Händler mit Dialog, Sortiment, Preis und Währung; Fortschritt unverändert');
  // Blob bearbeiten: Belohnung, Freischaltung, einmalig
  m.tap('[data-act="tab"][data-v="katalog"]');
  tabTo(m, 'katalog');
  if (has(m.root, '[data-act="tab-list"]')) m.tap('[data-act="tab-list"]');
  m.tap('[data-act="npc-open"][data-v="npc-blob"]');
  ok(txt(m.root, '.gmnp-head small').includes('Blob-Begegnung') && has(m.root, '[data-act="npc-once"]') && has(m.root, '[data-text="bel-dna"]')
    && has(m.root, '[data-al-knopf="frei-art|frei"]'), 'Blob-Editor: Belohnung, Freischaltung und Einmalig-Schalter');
  m.type('[data-text="bel-dna"]', '45');
  choose(m.root, 'frei-art', 'frei', 'planet');
  choose(m.root, 'frei-id', 'frei', 'zuckerfrost');
  m.type('[data-text="npc-dialog"]', 'Neuer Blobtext');
  apply(m);
  const blob = ST.npcById('npc-blob');
  ok(blob?.belohnung.dna === 45 && blob.freischaltung.art === 'planet' && blob.freischaltung.id === 'zuckerfrost' && blob.dialog === 'Neuer Blobtext',
    'Blob-Belohnung, Freischaltung (Planet) und Dialog gespeichert');
  m.stop();

  // NPC löschen: Bestätigung listet Einsätze, Nein behält, Ja entfernt NPC + seine Einsätze, andere bleiben
  fresh();
  const m2 = mount('gm-npc', (root, back) => mountGmNpc(root, { audio: audio as never, fx: fx as never, back }));
  m2.tap('[data-act="ask"][data-v="del-npc:npc-haendler"]');
  ok(has(m2.root, '.gb-ask') && txt(m2.root, '.gb-ask').includes('Blob-Händler') && txt(m2.root, '.gb-ask').includes('moosmond-4-haendler')
    && txt(m2.root, '.gb-ask').includes('Andere NPCs') && txt(m2.root, '.gb-ask').includes('Einsatz'), 'Löschbestätigung NPC listet betroffene Einsätze und Hinweis auf andere NPCs');
  m2.tap('[data-act="no"]');
  ok(!has(m2.root, '.gb-ask') && has(m2.root, '.gmnp-npc[data-npc-id="npc-haendler"]') && ST.npcById('npc-haendler'), '„Nein, behalten“ bei NPC-Löschen ändert nichts');
  m2.tap('[data-act="ask"][data-v="del-npc:npc-haendler"]');
  m2.tap('[data-act="yes"][data-v="del-npc:npc-haendler"]');
  ok(!has(m2.root, '.gmnp-npc[data-npc-id="npc-haendler"]') && ST.npcById('npc-haendler'), '„Ja, NPC löschen“ entfernt nur im Entwurf');
  apply(m2);
  ok(!ST.npcById('npc-haendler') && !ST.begegnungById('moosmond-4-haendler') && !!ST.npcById('npc-blob') && !!ST.begegnungById('moosmond-6-blob'),
    'NPC löschen übernommen: NPC + seine Begegnungen weg, andere NPCs/Einsätze bleiben');
  m2.stop();
}

// ================================================================ 3. GM-Seite „NPCs“: Begegnungs-Editor
console.log('\n— GM-Seite NPCs: Begegnungs-Editor');
{
  fresh();
  const m = mount('gm-npc', (root, back) => mountGmNpc(root, { audio: audio as never, fx: fx as never, back }));
  tabTo(m, 'begegnungen');
  ok(m.root.querySelectorAll('.gmnp-enc').length === 24 && has(m.root, '[data-act="enc-add"]'), 'Begegnungen-Reiter: 24 Standard-Begegnungen (14 alte + 10 Overnight 01) und Hinzufügen-Knopf');
  // neue Begegnung anlegen, mehrere Stationen zuweisen
  m.tap('[data-act="enc-add"]');
  ok(has(m.root, '[data-al-knopf="enc-npc|enc"]') && has(m.root, '[data-al-knopf="enc-planet|enc"]') && has(m.root, '[data-al-knopf="enc-station|enc"]')
    && has(m.root, '[data-al-knopf="enc-zeit|enc"]') && has(m.root, '[data-text="enc-chance"]') && has(m.root, '[data-al-knopf="enc-haeufig|enc"]')
    && has(m.root, '[data-al-knopf="enc-vor-art|vor"]') && has(m.root, '[data-text="enc-dialog"]'), 'Begegnungs-Editor: NPC, Planet, Station, Zeitpunkt, Chance, Häufigkeit, Voraussetzung, Dialog');
  choose(m.root, 'enc-npc', 'enc', 'npc-blob');
  choose(m.root, 'enc-planet', 'enc', 'zuckerfrost');
  choose(m.root, 'enc-station', 'enc', 'zuckerfrost-5');
  choose(m.root, 'enc-zeit', 'enc', 'station');
  m.type('[data-text="enc-chance"]', '35');
  choose(m.root, 'enc-haeufig', 'enc', 'run');
  choose(m.root, 'enc-vor-art', 'vor', 'planetAbgeschlossen');
  choose(m.root, 'enc-vor-id', 'vor', 'moosmond');
  m.type('[data-text="enc-dialog"]', 'Nur hier!');
  m.tap('[data-act="preview"]');
  const encPrev = q(m.root, '[data-npc-preview-encounter="moosmond-1-1"]');
  ok(encPrev.textContent.includes('Sonderbarer Blob') && encPrev.textContent.includes('Eigene Station') && encPrev.textContent.includes('Chance 35 %')
    && encPrev.textContent.includes('Einmal pro Run') && encPrev.textContent.includes('Planet abgeschlossen: moosmond') && encPrev.textContent.includes('„Nur hier!“')
    && encPrev.textContent.includes('Weiter möglich'), 'Vorschau zeigt NPC mit Zeitpunkt/Chance/Häufigkeit/Voraussetzung, Dialog und Weiter möglich');
  apply(m);
  const e1 = ST.begegnungById('moosmond-1-1');
  ok(!!e1 && e1.zeitpunkt === 'station' && e1.chance === 35 && e1.haeufigkeit === 'run' && e1.voraussetzung.art === 'planetAbgeschlossen'
    && e1.voraussetzung.id === 'moosmond' && e1.dialog === 'Nur hier!', 'Begegnung gespeichert: Planet/Station/Zeitpunkt/Chance/Häufigkeit/Voraussetzung/Dialog');
  // zweite Begegnung mit demselben NPC an anderer Station
  m.tap('[data-act="tab-list"]');
  m.tap('[data-act="enc-add"]');
  choose(m.root, 'enc-npc', 'enc', 'npc-blob');
  choose(m.root, 'enc-planet', 'enc', 'moosmond');
  choose(m.root, 'enc-station', 'enc', 'moosmond-2');
  choose(m.root, 'enc-zeit', 'enc', 'nachSieg');
  m.type('[data-text="enc-chance"]', '100');
  choose(m.root, 'enc-haeufig', 'enc', 'besuch');
  m.tap('[data-act="tab-list"]');
  apply(m);
  const usesBefore = ST.begegnungen().filter((b) => b.npcId === 'npc-blob');
  ok(usesBefore.length === 4 && usesBefore.some((b) => b.stationId === 'moosmond-6') && usesBefore.some((b) => b.stationId === 'moosmond-2')
    && usesBefore.some((b) => b.stationId === 'zuckerfrost-5'), 'derselbe NPC mehreren Stationen zugewiesen (Standard + zwei neue Einsätze)');
  // eine einzelne Begegnung entfernen: NPC + andere Einsätze bleiben
  m.tap('[data-act="tab"][data-v="begegnungen"]');
  if (has(m.root, '[data-act="tab-list"]')) m.tap('[data-act="tab-list"]');
  const removeId = e1.id;
  m.tap(`[data-act="ask"][data-v="del-enc:${removeId}"]`);
  ok(has(m.root, '.gb-ask') && txt(m.root, '.gb-ask').includes('Sonderbarer Blob') && txt(m.root, '.gb-ask').includes('bleibt im Katalog')
    && txt(m.root, '.gb-ask').includes('andere Einsätze'), 'Löschbestätigung Begegnung: nennt NPC und dass andere Einsätze bleiben');
  m.tap('[data-act="no"]');
  ok(has(m.root, `.gmnp-enc[data-enc-id="${removeId}"]`), '„Nein, behalten“ lässt Begegnung');
  m.tap(`[data-act="ask"][data-v="del-enc:${removeId}"]`);
  m.tap(`[data-act="yes"][data-v="del-enc:${removeId}"]`);
  ok(!has(m.root, `.gmnp-enc[data-enc-id="${removeId}"]`) && ST.begegnungById(removeId) !== undefined, '„Ja, Begegnung entfernen“ entfernt nur im Entwurf');
  apply(m);
  ok(ST.begegnungById(removeId) === undefined && !!ST.npcById('npc-blob') && ST.begegnungen().filter((b) => b.npcId === 'npc-blob').length === 3
    && ST.begegnungById('moosmond-6-blob') !== undefined, 'Begegnung entfernt: NPC und andere Einsätze unverändert');
  // Standardbeispiele unabhängig änderbar/entfernbar
  const b4 = ST.begegnungById('moosmond-4-haendler'), b6 = ST.begegnungById('moosmond-6-blob');
  ok(!!b4 && !!b6 && b4.chance === 100 && b4.haeufigkeit === 'besuch' && b6.chance === 20 && b6.haeufigkeit === 'spielstand'
    && ST.stationById('moosmond-4')?.typ === 'npc' && ST.stationById('moosmond-6')?.typ === 'kampf', 'Moosmond-Standard: Station 4 NPC-Händler 100 % je Besuch, Station 6 Kampf mit Blob 20 % je Spielstand');
  ST.begegnungAendern('moosmond-4-haendler', (b) => { b.chance = 90; });
  ok(ST.begegnungById('moosmond-4-haendler')?.chance === 90 && ST.begegnungById('moosmond-6-blob')?.chance === 20, 'Moosmond 4 ändern lässt Moosmond 6 unverändert');
  fresh();
  ST.begegnungEntfernen('moosmond-4-haendler');
  ok(ST.begegnungById('moosmond-4-haendler') === undefined && ST.begegnungById('moosmond-6-blob') !== undefined && ST.npcById('npc-haendler') !== undefined,
    'Moosmond 4 entfernen lässt Moosmond 6 und NPC-Katalog unverändert');
  m.stop();

  // Ungültige Chance im Editor + Vorschau-Warnung + Bereinigung beim Übernehmen
  fresh();
  const m2 = mount('gm-npc', (root, back) => mountGmNpc(root, { audio: audio as never, fx: fx as never, back }));
  tabTo(m2, 'begegnungen');
  m2.tap('[data-act="enc-open"][data-v="moosmond-6-blob"]');
  m2.type('[data-text="enc-chance"]', '150');
  ok(has(m2.root, '[data-chance-warn]') && txt(m2.root, '[data-chance-warn]').includes('Ungültige Chance'), 'Editor warnt bei Chance 150');
  m2.tap('[data-act="preview"]');
  ok(has(m2.root, '[data-npc-warn="ungueltige-chance"]') && txt(m2.root, '[data-npc-warn="ungueltige-chance"]').includes('Ungültige Chance'), 'Vorschau warnt bei ungültiger Chance (150)');
  cancelPreview(m2);
  ok(ST.begegnungById('moosmond-6-blob')?.chance === 20 && localStorage.getItem(ST.STATIONEN_GM_KEY) === null, 'Abbrechen der Vorschau speichert ungültige Chance nicht');
  m2.type('[data-text="enc-chance"]', 'viel');
  m2.tap('[data-act="preview"]');
  ok(has(m2.root, '[data-npc-warn="ungueltige-chance"]') && txt(m2.root, '[data-npc-warn="ungueltige-chance"]').includes('keine Zahl') === false || txt(m2.root, '[data-npc-warn="ungueltige-chance"]').includes('viel'),
    'Vorschau warnt auch bei nicht-numerischer Chance');
  cancelPreview(m2);
  m2.type('[data-text="enc-chance"]', '150');
  apply(m2);
  ok(ST.begegnungById('moosmond-6-blob')?.chance === 100, 'Übernehmen bereinigt Chance 150 auf 100');
  // Warnung bei fehlendem Endboss bleibt aus Schritt 2 erhalten (Stationen-Seite) – hier Stationstyp in Welt ändern
  ST.stationAendernById('moosmond-7', (c) => { c.typ = 'kampf'; });
  m2.tap('[data-act="preview"]');
  ok(has(m2.root, '[data-npc-warn="kein-endboss"]'), 'Vorschau der NPC-Seite zeigt weiter die Warnung „kein Endboss“');
  cancelPreview(m2);
  m2.stop();
}

// ================================================================ 4. Dialog, Shop, Belohnung, Weiter
console.log('\n— Dialoge, Shop, Belohnung, Weiter');
function flowBox() {
  const container = new FakeEl('div'); dom.body.appendChild(container);
  const under = new FakeEl('div'); under.className = 'under'; container.appendChild(under);
  return { container, under };
}
{
  fresh();
  F.aendereFreischalt((d) => { d.kristalle = 5; d.mods = ['hoerner']; });
  const { container, under } = flowBox();
  const closings: unknown[] = [];
  const handle = mountNpcFlow(container as never, {
    audio, planet: 'moosmond', stationId: 'moosmond-4', zeitpunkt: 'station', stationName: 'Vergessene Lichtung', planetName: 'Moosmond',
    stationNr: 4, stationAnzahl: 7, seed: 1, visitKey: 'flow-h1', sim: null, onClose: (r) => closings.push(r),
  });
  ok(handle.ergebnis.erscheint && handle.ergebnis.npc?.id === 'npc-haendler' && under.hasAttribute('inert'), 'Händler-Dialog öffnet, Hintergrund wird inaktiv');
  ok(has(container, '.npc-sheet[data-npc-erscheint="true"]') && has(container, '[data-npc-dialog]') && txt(container, '[data-npc-dialog]').includes('Willkommen')
    && txt(container, '.npc-title') === 'Blob-Händler' && txt(container, '.npc-funktion') === 'Händler', 'Dialog zeigt Name, Funktion und Dialogtext');
  const buys = container.querySelectorAll('[data-npc="buy"]');
  ok(buys.length === 2 && has(container, '[data-ware-id="dna-probe"]') && has(container, '[data-ware-id="kristall-probe"]')
    && !has(container, '[data-ware-id="heilung-50"] [data-npc="buy"]') && txt(container, '[data-ware-id="heilung-50"]').includes('Nur im Lauf'),
    'Shop: kaufbare Gutscheine mit Kaufknopf, Heilung außerhalb Lauf ohne toten Knopf');
  ok(txt(container, '[data-ware-id="dna-probe"]').includes('2 Kristalle'), 'Shop zeigt Preis und Währung');
  q(container, '[data-npc="buy"][data-ware="dna-probe"]').click();
  ok(D.dnaKonto() === 10 && F.lobbyWerte().kristalle === 3 && txt(container, '[data-npc="msg"]').includes('Frische Probe')
    && txt(container, '[data-npc="wallet"]').includes('DNA 10') && txt(container, '[data-npc="wallet"]').includes('Kristalle 3'), 'Kauf im Dialog wirkt: Ware bezahlt, Konto und Anzeige aktualisiert, Meldung');
  q(container, '[data-npc="buy"][data-ware="kristall-probe"]').click();
  ok(D.dnaKonto() === 10 && F.lobbyWerte().kristalle === 3 && txt(container, '[data-npc="msg"]').includes('Zu wenig'), 'zu wenig Guthaben: Meldung, kein Abzug');
  ok(has(container, '[data-npc="weiter"]'), 'Weiter-Knopf ist immer da (Kauf freiwillig)');
  q(container, '[data-npc="weiter"]').click();
  ok(closings.length === 1 && !has(container, '.npc-sheet') && !under.hasAttribute('inert'), 'Weiter schließt den Dialog, ruft onClose und gibt Hintergrund frei');
  flowBoxCleanup(container);
}
function flowBoxCleanup(container: FakeEl) { container.remove(); }
{
  // Artefaktsammler an reiner NPC-Station (kein Lauf): Artefakt wird für nächsten Lauf gutgeschrieben
  fresh();
  D.gibDna(60);
  const { container } = flowBox();
  const h = mountNpcFlow(container as never, {
    audio, planet: 'kristallgarten', stationId: 'kristallgarten-4', zeitpunkt: 'station', seed: 1, visitKey: 'sammler-1', sim: null,
  });
  ok(h.ergebnis.erscheint && h.ergebnis.npc?.id === 'npc-sammler' && txt(container, '.npc-funktion') === 'Artefaktsammler', 'Artefaktsammler-Dialog öffnet');
  q(container, '[data-npc="buy"][data-ware="art-sterne"]').click();
  ok(D.dnaKonto() === 35 && NB.npcStartArtefakte().includes('sterne') && txt(container, '[data-npc="msg"]').includes('Sternenkranz'), 'Sammler: Artefakt außerhalb Lauf gekauft, DNA abgezogen, für nächsten Lauf gutgeschrieben');
  q(container, '[data-npc="weiter"]').click();
  flowBoxCleanup(container);
}
{
  // Moosmond 6: Blob nach Sieg 20 %, einmal pro Spielstand, Belohnung einmalig
  fresh();
  F.aendereFreischalt((d) => { d.mods = ['hoerner']; d.kristalle = 0; });
  let seed = -1;
  for (let s = 1; s < 500; s++) if (NP.npcChanceTrifft(20, s, 'moosmond-6-blob|blob-flow-1')) { seed = s; break; }
  const { container } = flowBox();
  const closes: unknown[] = [];
  const h = mountNpcFlow(container as never, {
    audio, planet: 'moosmond', stationId: 'moosmond-6', zeitpunkt: 'nachSieg', stationName: 'Die Brutstätte', planetName: 'Moosmond',
    stationNr: 6, stationAnzahl: 7, seed, visitKey: 'blob-flow-1', runId: 'run-flow-1', sim: null, onClose: (r) => closes.push(r),
  });
  ok(h.ergebnis.erscheint && h.ergebnis.npc?.id === 'npc-blob' && txt(container, '.npc-title') === 'Sonderbarer Blob'
    && txt(container, '[data-npc-gift]').includes('30 DNA') && txt(container, '[data-npc-gift]').includes('2 Kristalle') && has(container, '[data-npc="claim"]'),
    'Blob-Dialog: Text, Belohnung/Freischaltung und Abhol-Knopf');
  q(container, '[data-npc="claim"]').click();
  ok(D.dnaKonto() === 30 && F.lobbyWerte().kristalle === 2 && F.modFrei('leucht') && !has(container, '[data-npc="claim"]') && has(container, '[data-npc="claimed"]')
    && txt(container, '[data-npc="msg"]').includes('DNA'), 'Belohnung abgeholt: DNA/Kristalle gutgeschrieben, Freischaltung gesetzt, Knopf weg');
  q(container, '[data-npc="weiter"]').click();
  ok(closes.length === 1 && !has(container, '.npc-sheet'), 'Blob-Dialog schließt mit Weiter');
  flowBoxCleanup(container);
  // zweiter Besuch: einmal pro Spielstand → kein Blob, direkter Weiter
  const box2 = flowBox();
  const h2 = mountNpcFlow(box2.container as never, {
    audio, planet: 'moosmond', stationId: 'moosmond-6', zeitpunkt: 'nachSieg', seed, visitKey: 'blob-flow-2', runId: 'run-flow-1', sim: null,
  });
  ok(!h2.ergebnis.erscheint && h2.ergebnis.grund === 'limit' && has(box2.container, '.npc-sheet[data-npc-erscheint="false"]')
    && !has(box2.container, '[data-npc-shop]') && !has(box2.container, '[data-npc="claim"]') && has(box2.container, '[data-npc="weiter"]')
    && txt(box2.container, '.npc-empty-title') === 'Hier ist gerade niemand.', 'zweiter Besuch: Blob erscheint nicht mehr, direkter Weiter-Knopf');
  q(box2.container, '[data-npc="weiter"]').click();
  ok(D.dnaKonto() === 30 && F.lobbyWerte().kristalle === 2, 'Farmen gibt die einmalige Belohnung nicht erneut');
  flowBoxCleanup(box2.container);
}
{
  // Chance 0, Voraussetzung nicht erfüllt, keine Begegnung → direkter Weiter
  fresh();
  ST.begegnungHinzufuegen({ id: 'flow-fail', npcId: 'npc-haendler', planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'vorKampf', chance: 0, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } });
  const box = flowBox(); const closes: unknown[] = [];
  const h = mountNpcFlow(box.container as never, { audio, planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'vorKampf', seed: 1, visitKey: 'f-1', sim: null, onClose: (r) => closes.push(r) });
  ok(!h.ergebnis.erscheint && h.ergebnis.grund === 'chance' && has(box.container, '[data-npc="weiter"]') && !has(box.container, '[data-npc="buy"]')
    && txt(box.container, '.npc-empty-title') === 'Hier ist gerade niemand.', 'Chance 0: kein NPC, keine Shop-Knöpfe, direkter Weiter-Knopf');
  q(box.container, '[data-npc="weiter"]').click();
  ok(closes.length === 1, 'Weiter ohne NPC fährt fort');
  flowBoxCleanup(box.container);
  fresh();
  ST.begegnungHinzufuegen({ id: 'flow-pre', npcId: 'npc-blob', planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'vorKampf', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'planetAbgeschlossen', id: 'moosmond' } });
  const box2 = flowBox();
  const h2 = mountNpcFlow(box2.container as never, { audio, planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'vorKampf', seed: 1, visitKey: 'p-1', sim: null });
  ok(!h2.ergebnis.erscheint && h2.ergebnis.grund === 'voraussetzung' && has(box2.container, '[data-npc="weiter"]') && txt(box2.container, '.npc-empty-text').includes('Voraussetzung'),
    'Voraussetzung nicht erfüllt: kein NPC, kein Shop, direkter Weiter-Knopf');
  q(box2.container, '[data-npc="weiter"]').click(); flowBoxCleanup(box2.container);
  fresh();
  const box3 = flowBox();
  const h3 = mountNpcFlow(box3.container as never, { audio, planet: 'moosmond', stationId: 'moosmond-1', zeitpunkt: 'station', seed: 1, visitKey: 'none-1', sim: null });
  ok(!h3.ergebnis.erscheint && h3.ergebnis.grund === 'keine-begegnung' && has(box3.container, '[data-npc="weiter"]'), 'keine konfigurierte Begegnung: direkter Weiter-Knopf');
  q(box3.container, '[data-npc="weiter"]').click(); flowBoxCleanup(box3.container);
}

// ================================================================ 5. Lobby: reine NPC-Station + Moosmond-Standard
console.log('\n— Lobby: reine NPC-Station, Moosmond-Standard');
usePreviewEnv({ gl() { throw new Error('kein WebGL im Test'); }, blob() { throw new Error('unerwartet'); }, copy: () => false });
const runs: unknown[] = [];
function lobbyWith(hooksExtra: Partial<Record<string, () => void>> = {}) {
  const lobby = new Lobby({ audio: audio as never, fx: fx as never, art: art as never, hooks: { start: () => runs.push('start'), gm() {}, settings() {}, help() {}, page() {}, ...hooksExtra } });
  const root = new FakeEl('div'); root.className = 'overlay lobby'; dom.body.appendChild(root);
  const stop = lobby.mount(root as never, true);
  root.querySelector('.lob-planet')!.click();
  return { lobby, root, stop };
}
{
  fresh();
  ST.stationAbschliessen('moosmond', 1); ST.stationAbschliessen('moosmond', 2); ST.stationAbschliessen('moosmond', 3);
  F.aendereFreischalt((d) => { d.kristalle = 2; });
  runs.length = 0;
  const l = lobbyWith();
  const s4 = q(l.root, '[data-lob="station"][data-id="moosmond-4"]');
  ok(s4.getAttribute('aria-disabled') === 'false' && s4.classList.contains('sel'), 'Station 4 (NPC-Station) ist als erste spielbare Station vorausgewählt');
  l.root.querySelector('[data-go]')!.click();
  ok(has(l.root, '.npc-flow-backdrop') && has(l.root, '.npc-sheet[data-npc-erscheint="true"]') && !has(l.root, '.hw-sheet') && !has(l.root, '.sw-sheet') && runs.length === 0,
    'Starten auf reiner NPC-Station: kein Kampf, kein Heldenwahl-Blatt, Händlerdialog öffnet direkt');
  ok(q(l.root, '.npc-title').textContent === 'Blob-Händler' && has(l.root, '[data-npc="buy"][data-ware="dna-probe"]'), 'Lobby-Dialog zeigt Moosmond-4-Händler mit Sortiment');
  q(l.root, '[data-npc="buy"][data-ware="dna-probe"]').click();
  ok(D.dnaKonto() === 10 && F.lobbyWerte().kristalle === 0, 'Kauf im Lobby-Händlerdialog wirkt');
  q(l.root, '[data-npc="weiter"]').click();
  ok(!has(l.root, '.npc-flow-backdrop') && ST.stationStatusById('moosmond-4') === 'abgeschlossen' && ST.stationStatusById('moosmond-5') === 'verfuegbar'
    && q(l.root, '[data-lob="station"][data-id="moosmond-4"]').dataset.zustand === 'abgeschlossen' && runs.length === 0,
    'Weiter führt zurück zur Karte, Station 4 ist geschafft, Station 5 frei, kein Lauf gestartet');
  // Wiederholung: Station 4 erneut betreten (Händler immer da), Fortschritt bleibt
  const progAfter = localStorage.getItem(ST.STATIONEN_KEY);
  q(l.root, '[data-lob="station"][data-id="moosmond-4"]').click();
  l.root.querySelector('[data-go]')!.click();
  ok(has(l.root, '.npc-sheet[data-npc-erscheint="true"]') && q(l.root, '.npc-title').textContent === 'Blob-Händler', 'Wiederholung: Händler erscheint bei jedem Besuch');
  q(l.root, '[data-npc="weiter"]').click();
  ok(localStorage.getItem(ST.STATIONEN_KEY) === progAfter && runs.length === 0, 'Wiederholung ändert keinen Fortschritt');
  l.stop();
}
{
  // NPC-Station ohne erscheinenden NPC: direkt Weiter zurück zur Karte
  fresh();
  ST.stationAbschliessen('moosmond', 1); ST.stationAbschliessen('moosmond', 2); ST.stationAbschliessen('moosmond', 3);
  ST.begegnungEntfernen('moosmond-4-haendler');
  runs.length = 0;
  const l = lobbyWith();
  l.root.querySelector('[data-go]')!.click();
  ok(has(l.root, '.npc-flow-backdrop') && has(l.root, '.npc-sheet[data-npc-erscheint="false"]') && has(l.root, '[data-npc="weiter"]') && !has(l.root, '.hw-sheet') && !has(l.root, '.sw-sheet'),
    'NPC-Station ohne NPC: kein Kampf, direkt Weiter-Knopf');
  q(l.root, '[data-npc="weiter"]').click();
  ok(!has(l.root, '.npc-flow-backdrop') && ST.stationStatusById('moosmond-4') === 'abgeschlossen' && runs.length === 0, 'Weiter ohne NPC führt direkt zurück zur Karte und schließt Station ab');
  l.stop();
}
{
  // GM-Testlauf / Hooks: vorKampf und nachSieg rufen openNpcFlow mit eindeutigem Besuchsschlüssel, GM-Testlauf nicht
  fresh();
  ST.begegnungHinzufuegen({ id: 'vor-hook', npcId: 'npc-haendler', planet: 'moosmond', stationId: 'moosmond-1', zeitpunkt: 'vorKampf', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } });
  const captured: any[] = [];
  const stub: any = Object.create(Game.prototype);
  stub.gmRun = null; stub.dnaLauf = { id: 'lauf-hook' };
  stub.sim = { station: { planet: 'moosmond', id: 'moosmond-1', name: 'Einschlagstelle', nr: 1, artefakte: ['sterne', 'glut', 'zeit'] }, seed: 7, startWahl: { modus: 'einzelmission', planet: 'moosmond', station: 1 } };
  stub.hud = { openNpcFlow: (o: any) => captured.push(o) };
  (Game.prototype as unknown as { npcVorKampfOeffnen(this: unknown): void }).npcVorKampfOeffnen.call(stub);
  (Game.prototype as unknown as { npcVorKampfOeffnen(this: unknown): void }).npcVorKampfOeffnen.call(stub);
  ok(captured.length === 2 && captured[0].zeitpunkt === 'vorKampf' && captured[0].planet === 'moosmond' && captured[0].stationId === 'moosmond-1'
    && captured[0].seed === 7 && captured[0].runId === 'lauf-hook' && captured[0].sim === stub.sim && captured[0].visitKey !== captured[1].visitKey,
    'vorKampf-Hook: öffnet Dialog mit Planet/Station/Seed/Run und eindeutigem Besuchsschlüssel');
  stub.gmRun = { planet: 'moosmond', seed: 7 };
  (Game.prototype as unknown as { npcVorKampfOeffnen(this: unknown): void }).npcVorKampfOeffnen.call(stub);
  ok(captured.length === 2, 'GM-Testlauf bleibt ohne NPC-Dialog nutzbar');
  fresh();
  ST.begegnungHinzufuegen({ id: 'nach-hook', npcId: 'npc-blob', planet: 'moosmond', stationId: 'moosmond-6', zeitpunkt: 'nachSieg', chance: 20, haeufigkeit: 'spielstand', voraussetzung: { art: 'keine', id: '' } });
  const cap2: any[] = [];
  const stub2: any = Object.create(Game.prototype);
  stub2.gmRun = null; stub2.dnaLauf = { id: 'lauf-2' };
  stub2.sim = { station: { planet: 'moosmond', id: 'moosmond-6', name: 'Die Brutstätte', nr: 6, artefakte: ['sterne', 'glut', 'zeit'] }, seed: 11 };
  stub2.hud = { openNpcFlow: (o: any) => cap2.push(o) };
  (Game.prototype as unknown as { npcNachSiegOeffnen(this: unknown, sim: unknown): void }).npcNachSiegOeffnen.call(stub2, stub2.sim);
  ok(cap2.length === 1 && cap2[0].zeitpunkt === 'nachSieg' && cap2[0].stationId === 'moosmond-6' && cap2[0].visitKey !== captured[0].visitKey,
    'nachSieg-Hook: öffnet Dialog nach dem Sieg an Station 6');
  // HUD-Wrapper: öffnet pausierendes Blatt, schließt über Weiter, meldet Ergebnis
  fresh();
  F.aendereFreischalt((d) => { d.kristalle = 5; });
  const opened: { o?: FakeEl; cls?: string; pauses?: boolean } = {};
  let closed = 0; let done: any = null;
  const fakeHud: any = Object.create(Hud.prototype);
  Object.assign(fakeHud, {
    audio,
    open: (_html: string, cls: string, pauses: boolean) => { const o = new FakeEl('div'); o.className = `overlay ${cls}`; opened.o = o; opened.cls = cls; opened.pauses = pauses; dom.body.appendChild(o); return o; },
    close: () => { closed++; opened.o?.remove(); }, unmount: null,
  });
  fakeHud.openNpcFlow({ planet: 'moosmond', stationId: 'moosmond-4', zeitpunkt: 'station', seed: 1, visitKey: 'hud-1', sim: null }, (r: unknown) => { done = r; });
  ok(opened.cls?.includes('npc-flow-overlay') && opened.pauses === true && !!opened.o?.querySelector('.npc-sheet'), 'HUD.openNpcFlow öffnet pausierendes NPC-Blatt');
  opened.o!.querySelector('[data-npc="weiter"]')!.click();
  ok(closed === 1 && !!done && (done as any).erscheint === true, 'HUD.openNpcFlow schließt über Weiter und meldet Ergebnis');
  const gs = read('src/game/game.ts'), hs = read('src/ui/hud.ts'), gms = read('src/ui/gm.ts');
  ok(gs.includes('npcVorKampfOeffnen()') && gs.includes('npcNachSiegOeffnen(sim)') && gs.includes('this.hud.openNpcFlow') && hs.includes('openNpcFlow(') && hs.includes('mountNpcFlow')
    && gms.includes('data-gm="npcs"') && hs.includes('mountGmNpc') && hs.includes('npcs: () => this.gmNpcs()'), 'Anbindung: Game vor/nach Kampf, HUD openNpcFlow, GM-Kachel NPCs');
  fakeHud.openNpcFlow?.stop?.();
}

// ================================================================ 6. GM-Bereich, CSS
console.log('\n— GM-Bereich und CSS');
{
  const calls: string[] = [];
  const m = mount('gm-area', (root, back) => mountGmArea(root, {
    audio: audio as never, fx: fx as never, back,
    monster: () => calls.push('monster'), encounters: () => calls.push('encounter'), character: () => calls.push('char'), kampf: () => calls.push('kampf'),
    planeten: () => calls.push('planeten'), artefakte: () => calls.push('artefakte'), profile: () => calls.push('profile'), freischalt: () => calls.push('freischalt'),
    stationen: () => calls.push('stationen'), npcs: () => calls.push('npcs'), logout: () => calls.push('logout'),
  }));
  ok(m.built && !!m.root.querySelector('button[data-gm="npcs"]') && txt(m.root, '[data-gm="npcs"]').includes('NPCs'), 'GM-Bereich hat Kachel „NPCs“');
  m.tap('[data-gm="npcs"]');
  ok(calls.join() === 'npcs', 'Kachel „NPCs“ öffnet die Seite (Rückruf npcs)');
  m.stop();

  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const [name, ts, css, prefix] of [['gmnpc', 'src/ui/gmnpc.ts', 'src/ui/gmnpc.css', 'gmnp-'], ['npcdialog', 'src/ui/npcdialog.ts', 'src/ui/npcdialog.css', 'npc-']] as const) {
    const cssS = strip(read(css)), srcS = strip(read(ts));
    const depth = [...cssS].reduce((n, ch) => (n < 0 ? n : n + (ch === '{' ? 1 : ch === '}' ? -1 : 0)), 0);
    ok(depth === 0 && (cssS.match(/\(/g) ?? []).length === (cssS.match(/\)/g) ?? []).length, `${name}.css: Klammern gehen auf`);
    const used = new Set([...srcS.matchAll(new RegExp(`\\b${prefix}[a-z][\\w-]*`, 'g'))].map((x) => x[0]));
    const styled = new Set([...cssS.matchAll(new RegExp(`\\.(${prefix}[a-z][\\w-]*)`, 'g'))].map((x) => x[1]));
    const unstyled = [...used].filter((k) => !styled.has(k) && !k.startsWith('npc-dialog') && !k.startsWith('npc-shop') && !k.startsWith('npc-gift') && !k.startsWith('npc-erscheint') && !k.startsWith('npc-grund') && !k.startsWith('npc-id') && !k.startsWith('npc-empty')), dead = [...styled].filter((k) => !used.has(k));
    if (prefix === 'gmnp-') ok(unstyled.length === 0 && dead.length === 0, `gmnpc.css: ${used.size} gmnp-Klassen benutzt und gestaltet, keine tote Gestaltung${unstyled.length ? ` – ohne Stil: ${unstyled.join(',')}` : ''}${dead.length ? ` – ohne Verwendung: ${dead.join(',')}` : ''}`);
    else ok(cssS.includes('.npc-flow-backdrop') && cssS.includes('.npc-sheet') && cssS.includes('.npc-weiter') && cssS.includes('@media (min-width: 880px) and (min-height: 560px)'),
      'npcdialog.css: Dialog, Shop, Weiter und Rechner-Anordnung gestaltet');
  }
  ok(/@media \(min-width: 880px\) and \(min-height: 560px\)/.test(strip(read('src/ui/gmnpc.css'))) && /min-width: 0/.test(strip(read('src/ui/gmnpc.css'))) && /overflow-wrap: anywhere/.test(strip(read('src/ui/gmnpc.css'))),
    'gmnpc.css: Handy/Rechner, Schutz gegen Überlauf und abgeschnittenen Text');
  ok(read('package.json').includes('auftrag006-npc-check.mts'), 'auftrag006-npc-check ist in package.json aufgenommen');
}

console.warn = warn;
console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
