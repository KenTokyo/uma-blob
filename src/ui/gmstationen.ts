/** Die Game-Master-Seite „Stationen“ (Auftrag 005 Schritt 2 + Auftrag 006 Schritt 2): Planetenliste mit sortierbaren Stationen,
 * allen Planeten-/Stationsaktionen, Stationseditor (Typ, Gegnerarten inkl. Anzahl je Gegner, Wellen inkl. eigener Welleninhalte,
 * Schwierigkeit, Mutationen, Artefakte, Dropchancen), Vorschau mit Warnungen vor dem Speichern und Löschbestätigung mit
 * betroffenen Verknüpfungen.
 *
 * Arbeitsweise: Die Seite hält `saved` (gespeicherte GM-Welt) und `draft` (Entwurf). Jede Bearbeitung ändert nur den Entwurf;
 * „Vorschau & übernehmen“ zeigt die aktive Stationsfolge je Planet samt NPC-Begegnungen und Warnungen (fehlender Endboss,
 * ungültige Chance, unerreichbare Stationen). Erst „Änderungen übernehmen“ speichert über `speichereStationenGm` (GM-Speicher
 * `ab.stationen.gm.v1`, getrennt vom Spielerfortschritt `ab.stationen.v1`); „Abbrechen“/„Entwurf verwerfen“ speichert nichts.
 * Der Spielerfortschritt bleibt unberührt; laufende Kämpfe behalten ihre Startwerte, gespeicherte Werte gelten ab dem nächsten Lauf.
 * Die GM-Oberfläche für NPC-Katalog/Begegnungs-Editor und die Spiel-Dialoge folgen in Schritt 3; die Vorschau zeigt NPC-Daten
 * (Zeitpunkt, Chance, Häufigkeit, Voraussetzung) bereits an. */
import { ARTEFACTS, BASE_SPECIES, PARTS, type ArtefactId, type PartId } from '../game/data.ts';
import { GEGNER_TYP_IDS, GEGNER_TYPEN, isGegnerTyp, type GegnerTypId } from '../game/gegnertypen.ts';
import {
  STATION_ARTEFAKTE, STATION_LIMITS, STATION_TYPEN, STATIONEN, MUTATION_LISTS, ALLE_ARTEFAKTE,
  NPC_HAEUFIGKEIT_NAMEN, NPC_ZEITPUNKT_NAMEN,
  fabrikGmWelt, gegnerName, istStationTyp, istWerkGm, onStationenGm, sanitizeStationKonfig, speichereStationenGm,
  globusEinstellungen, resetGlobusEinstellungen, setGlobusEinstellungen, stationGlobusPos, stationStatusById, stationenFortschritt, stationenGm, vorschauGm,
  type GmWelt, type NpcBegegnung, type PlanetEintrag, type StationConfig, type StationDef, type StationEintrag, type StationGegner, type StationTyp, type StationWelle,
} from '../game/stationen.ts';
import { PLANETS } from './lobbydata.ts';
import { check, esc, liste, regler, seite, state, textField, type AuswahlEintrag, type ReglerWert, type Seite } from './gmseite.ts';
import { ICON } from './icons.ts';
import { stationTypFarbe, stationTypIcon, stationTypKurz, stationTypName, STATION_ZUSTAND_TEXT } from './stationenui.ts';
import type { GmDeps } from './gm.ts';
import './gmstationen.css';

export interface GmStationenDeps extends GmDeps { /** für einen späteren Weg direkt zu einer Station (Auftrag 006) */ planet?: string; stationId?: string }

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const deepEqual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const cleanText = (raw: unknown, max: number, def: string): string => {
  const s = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return s || def;
};
const ART_NAMEN: Readonly<Record<ArtefactId, string>> = Object.fromEntries(
  ALLE_ARTEFAKTE.map((a) => [a, ARTEFACTS[a]?.name ?? a]),
) as Record<ArtefactId, string>;
const TYP_OPTIONEN: readonly AuswahlEintrag[] = STATION_TYPEN.map((t) => ({
  v: t, name: stationTypKurz(t),
  text: t === 'kampf' ? 'alle Wellen besiegen, danach ist die Station geschafft'
    : t === 'boss' ? 'Sieg über den Endboss schließt den Planeten ab' : 'kein Kampf – Begegnung öffnet sich beim Betreten',
  farbe: stationTypFarbe(t), symbol: stationTypIcon(t),
}));
const FOE_OPTIONEN: readonly AuswahlEintrag[] = GEGNER_TYP_IDS.map((id) => ({
  v: id, name: gegnerName(id), text: GEGNER_TYPEN[id]?.text ?? '', farbe: BASE_SPECIES[GEGNER_TYPEN[id].sp]?.colour ?? '#7affd8',
}));

type Ansicht = { art: 'overview' } | { art: 'editor'; id: string } | { art: 'preview'; zurueck: { art: 'overview' } | { art: 'editor'; id: string } };
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Baut die Seite in `root` (Overlay der HUD) und gibt zurück, was alles beendet. */
export function mountGmStationen(root: HTMLElement, d: GmStationenDeps): () => void {
  const { audio } = d;
  let saved: GmWelt = clone(stationenGm());
  let draft: GmWelt = clone(saved);
  let S = null as unknown as Seite;
  let own = false;
  let ansicht: Ansicht = { art: 'overview' };
  if (d.stationId && draft.stationen[d.stationId]) ansicht = { art: 'editor', id: d.stationId };
  let pendingName: { id: string; value: string } | null = null;
  let renameTarget: { kind: 'planet'; id: string } | null = null;
  let renameWert = '';
  let newPlanetName = '';
  const waveOpen = new Set<number>();

  const dirty = (): boolean => !deepEqual(draft, saved);
  const stateFac = (): boolean => !dirty() && istWerkGm(draft);
  const stateText = (): string => (dirty() ? 'Geändert – noch nicht übernommen' : 'Geändert – gilt ab dem nächsten Lauf');

  const planetOf = (welt: GmWelt, id: string): PlanetEintrag | undefined => welt.planeten.find((p) => p.id === id);
  const defsOfDraft = (welt: GmWelt, planetId: string): StationEintrag[] => {
    const p = planetOf(welt, planetId); if (!p) return [];
    return p.stationen.map((id) => welt.stationen[id]).filter((e): e is StationEintrag => !!e);
  };
  const activeStations = (welt: GmWelt, planetId: string): StationEintrag[] => defsOfDraft(welt, planetId).filter((e) => e.aktiv);
  const inactiveStations = (welt: GmWelt, planetId: string): StationEintrag[] => defsOfDraft(welt, planetId).filter((e) => !e.aktiv);
  const stationChanged = (entry: StationEintrag): boolean => !deepEqual(entry.config, entry.werk);
  const planetChanged = (p: PlanetEintrag): boolean => (!!p.werkName && p.name !== p.werkName) || defsOfDraft(draft, p.id).some(stationChanged);
  const aktEntry = (): StationEintrag | null => (ansicht.art === 'editor' ? draft.stationen[ansicht.id] ?? null : null);
  const planetName = (id: string): string => planetOf(draft, id)?.name ?? planetOf(saved, id)?.name ?? id;

  const ball = (planet: string): string => {
    const look = PLANETS.find((p) => p.id === planet)?.look ?? PLANETS[0]?.look;
    if (!look) return '';
    return `<i class="gmsta-ball" style="background:radial-gradient(circle at 34% 30%, ${look.light} 0, ${look.mid} 42%, ${look.dark} 100%);box-shadow:0 0 1.2em ${look.glow}88" aria-hidden="true"></i>`;
  };
  const lookGlow = (planet: string): string => PLANETS.find((p) => p.id === planet)?.look.glow ?? '#7affd8';

  // ------------------------------------------------------------ Entwurf: reine Änderungen (nichts wird gespeichert)
  const nextUniqueId = (welt: GmWelt, prefix: string): string => {
    const used = new Set(Object.keys(welt.stationen));
    let n = 1; while (used.has(`${prefix}-${n}`)) n++;
    return `${prefix}-${n}`;
  };
  const nextEncounterId = (welt: GmWelt, prefix: string): string => {
    const used = new Set(welt.begegnungen.map((b) => b.id));
    let n = 1; while (used.has(`${prefix}-${n}`)) n++;
    return `${prefix}-${n}`;
  };
  const nextPlanetId = (welt: GmWelt, base = 'planet'): string => {
    let n = 1; while (welt.planeten.some((p) => p.id === `${base}-${n}`)) n++;
    return `${base}-${n}`;
  };
  const templateStation = (planetId: string): StationConfig => {
    const src = STATIONEN.find((s) => s.planet === planetId) ?? STATIONEN[0];
    return clone(src.werk);
  };

  const enforceBossOrder = (welt: GmWelt, bossId: string): void => {
    const entry = welt.stationen[bossId]; if (!entry?.aktiv) return;
    const p = planetOf(welt, entry.planet); if (!p) return;
    // nur ein aktiver Endboss: bisherige Bossstationen werden Kampfstationen (Werte sonst unverändert)
    for (const sid of p.stationen) {
      if (sid === bossId) continue;
      const other = welt.stationen[sid]; if (!other?.aktiv) continue;
      if (other.config.typ === 'boss') {
        const oc = sanitizeStationKonfig({ ...clone(other.config), typ: 'kampf' }, other.werk);
        other.config = oc; other.name = oc.name;
      }
    }
    // Boss bleibt am Ende der aktiven Stationen (deaktivierte Stationen behalten ihren Platz)
    const active = p.stationen.filter((id) => welt.stationen[id]?.aktiv);
    if (active[active.length - 1] !== bossId) {
      const nextActive = active.filter((id) => id !== bossId); nextActive.push(bossId);
      let ai = 0; p.stationen = p.stationen.map((id) => (welt.stationen[id]?.aktiv ? nextActive[ai++] : id));
    }
  };
  const bereinigeWellen = (cfg: StationConfig): void => {
    if (!cfg.wellenInhalte) return;
    const base: StationWelle = { anzahl: cfg.anzahl, gegner: cfg.gegner };
    if (cfg.wellenInhalte.every((w) => !w || deepEqual({ anzahl: w.anzahl, gegner: w.gegner }, base))) delete cfg.wellenInhalte;
  };
  const mutateStation = (id: string, fn: (cfg: StationConfig) => void): boolean => {
    const entry = draft.stationen[id]; if (!entry) return false;
    const next = clone(entry.config); fn(next);
    const clean = sanitizeStationKonfig(next, entry.werk);
    if (waveOpen.size === 0) bereinigeWellen(clean);
    entry.config = clean; entry.name = clean.name;
    if (clean.typ === 'boss' && entry.aktiv) enforceBossOrder(draft, id);
    return true;
  };
  const resetStationDraft = (id: string): boolean => {
    const entry = draft.stationen[id]; if (!entry) return false;
    entry.werk = sanitizeStationKonfig(entry.werk, entry.werk);
    entry.config = clone(entry.werk); entry.name = entry.config.name;
    if (entry.config.typ === 'boss' && entry.aktiv) enforceBossOrder(draft, id);
    return true;
  };
  const resetPlanetDraft = (planetId: string): boolean => {
    const p = planetOf(draft, planetId); if (!p) return false;
    if (p.werkName) p.name = p.werkName;
    for (const id of p.stationen) resetStationDraft(id);
    return true;
  };
  const resetAllDraft = (): void => {
    draft = fabrikGmWelt();
    waveOpen.clear(); pendingName = null; renameTarget = null; renameWert = '';
  };

  const addStationDraft = (planetId: string, name = 'Neue Station'): string | null => {
    const p = planetOf(draft, planetId); if (!p) return null;
    const id = nextUniqueId(draft, planetId);
    const base = templateStation(planetId);
    const nm = cleanText(name, STATION_LIMITS.name, 'Neue Station');
    base.name = nm; base.typ = 'kampf';
    const werk = sanitizeStationKonfig(base, base);
    const entry: StationEintrag = { id, planet: planetId, name: werk.name, aktiv: true, werk, config: clone(werk) };
    draft.stationen[id] = entry;
    const bossIdx = p.stationen.findIndex((sid) => { const e = draft.stationen[sid]; return e?.aktiv && e.config.typ === 'boss'; });
    p.stationen.splice(bossIdx >= 0 ? bossIdx : p.stationen.length, 0, id);
    return id;
  };
  const duplicateStationDraft = (id: string): string | null => {
    const src = draft.stationen[id]; if (!src) return null;
    const p = planetOf(draft, src.planet); if (!p) return null;
    const newId = nextUniqueId(draft, src.planet);
    const werk = clone(src.werk), cfg = clone(src.config);
    cfg.name = `${cfg.name} (Kopie)`; werk.name = cfg.name;
    if (cfg.typ === 'boss') { cfg.typ = 'kampf'; werk.typ = 'kampf'; }
    draft.stationen[newId] = { id: newId, planet: src.planet, name: cfg.name, aktiv: true, werk, config: cfg };
    const bossIdx = p.stationen.findIndex((sid) => { const e = draft.stationen[sid]; return e?.aktiv && e.config.typ === 'boss'; });
    const srcIdx = p.stationen.indexOf(id);
    let at = bossIdx >= 0 ? bossIdx : p.stationen.length;
    if (src.aktiv && srcIdx >= 0 && srcIdx < at) at = srcIdx + 1;
    p.stationen.splice(Math.max(0, Math.min(p.stationen.length, at)), 0, newId);
    return newId;
  };
  const canMoveStation = (id: string, dir: number): boolean => {
    const entry = draft.stationen[id]; if (!entry?.aktiv) return false;
    const p = planetOf(draft, entry.planet); if (!p) return false;
    const active = p.stationen.filter((x) => draft.stationen[x]?.aktiv);
    const from = active.indexOf(id), target = from + dir;
    if (from < 0 || target < 0 || target >= active.length) return false;
    if (entry.config.typ === 'boss') return target === active.length - 1; // Boss bleibt am Ende
    const bossIdx = active.findIndex((x) => draft.stationen[x]?.config.typ === 'boss');
    if (bossIdx >= 0 && target >= bossIdx) return false;
    return true;
  };
  const moveStationDraft = (id: string, dir: number): boolean => {
    if (!canMoveStation(id, dir)) return false;
    const entry = draft.stationen[id]!; const p = planetOf(draft, entry.planet)!;
    const active = p.stationen.filter((x) => draft.stationen[x]?.aktiv);
    const from = active.indexOf(id), target = from + dir;
    if (from < 0 || target < 0 || target >= active.length || target === from) return false;
    const nextActive = active.filter((x) => x !== id); nextActive.splice(target, 0, id);
    let ai = 0; p.stationen = p.stationen.map((x) => (draft.stationen[x]?.aktiv ? nextActive[ai++] : x));
    return true;
  };
  const toggleStationDraft = (id: string): boolean => {
    const e = draft.stationen[id]; if (!e) return false; e.aktiv = !e.aktiv; return true;
  };
  const removeStationDraft = (id: string): boolean => {
    const e = draft.stationen[id]; if (!e) return false;
    const p = planetOf(draft, e.planet); if (p) p.stationen = p.stationen.filter((x) => x !== id);
    delete draft.stationen[id];
    draft.begegnungen = draft.begegnungen.filter((b) => b.stationId !== id);
    return true;
  };

  const addPlanetDraft = (name: string): string => {
    let id = nextPlanetId(draft, 'planet');
    const nm = cleanText(name, STATION_LIMITS.planetenName, `Neuer Planet ${draft.planeten.length + 1}`);
    const p: PlanetEintrag = { id, name: nm, werkName: nm, aktiv: true, stationen: [] };
    draft.planeten.push(p);
    const tmpl = STATIONEN.filter((s) => s.planet === 'moosmond');
    for (let nr = 1; nr <= 7; nr++) {
      const sid = nextUniqueId(draft, id), src = tmpl[nr - 1];
      const typ: StationTyp = nr === 7 ? 'boss' : 'kampf';
      const base = src ? clone(src.werk) : templateStation('moosmond');
      base.name = src ? src.name : `Station ${nr}`; base.typ = typ;
      const werk = sanitizeStationKonfig(base, base);
      draft.stationen[sid] = { id: sid, planet: id, name: werk.name, aktiv: true, werk, config: clone(werk) };
      p.stationen.push(sid);
    }
    return id;
  };
  const duplicatePlanetDraft = (id: string): string | null => {
    const src = planetOf(draft, id); if (!src) return null;
    const base = src.id.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'planet';
    const nid = nextPlanetId(draft, base);
    const name = cleanText(`${src.name} (Kopie)`, STATION_LIMITS.planetenName, `${src.name} (Kopie)`);
    const p: PlanetEintrag = { id: nid, name, werkName: name, aktiv: true, stationen: [] };
    const map = new Map<string, string>();
    for (const sid of src.stationen) {
      const se = draft.stationen[sid]; if (!se) continue;
      const newId = nextUniqueId(draft, nid);
      map.set(sid, newId);
      draft.stationen[newId] = { id: newId, planet: nid, name: se.name, aktiv: se.aktiv, werk: clone(se.werk), config: clone(se.config) };
      p.stationen.push(newId);
    }
    for (const b of draft.begegnungen.filter((x) => x.planet === src.id)) {
      const nStation = map.get(b.stationId); if (!nStation) continue;
      const newEncId = nextEncounterId(draft, nid);
      draft.begegnungen.push({ ...clone(b), id: newEncId, planet: nid, stationId: nStation });
    }
    const at = draft.planeten.findIndex((x) => x.id === id) + 1;
    draft.planeten.splice(at, 0, p);
    return nid;
  };
  const renamePlanetDraft = (id: string, value: string): boolean => {
    const p = planetOf(draft, id); if (!p) return false;
    p.name = cleanText(value, STATION_LIMITS.planetenName, p.werkName ?? p.name);
    return true;
  };
  const movePlanetDraft = (id: string, dir: number): boolean => {
    const from = draft.planeten.findIndex((p) => p.id === id); if (from < 0) return false;
    const to = from + dir; if (to < 0 || to >= draft.planeten.length) return false;
    const [p] = draft.planeten.splice(from, 1); draft.planeten.splice(to, 0, p); return true;
  };
  const togglePlanetDraft = (id: string): boolean => {
    const p = planetOf(draft, id); if (!p) return false; p.aktiv = !p.aktiv; return true;
  };
  const removePlanetDraft = (id: string): boolean => {
    const idx = draft.planeten.findIndex((p) => p.id === id); if (idx < 0) return false;
    const p = draft.planeten[idx];
    for (const sid of p.stationen) delete draft.stationen[sid];
    draft.planeten.splice(idx, 1);
    draft.begegnungen = draft.begegnungen.filter((b) => b.planet !== id && !p.stationen.includes(b.stationId));
    return true;
  };

  // ------------------------------------------------------------ Bestätigungen (Löschen/Reset/Verwerfen) mit Verknüpfungen
  const begegnungLabel = (b: NpcBegegnung): string => {
    const npc = draft.npcs.find((n) => n.id === b.npcId)?.name ?? b.npcId;
    return `${npc} (${b.npcId}) · ${NPC_ZEITPUNKT_NAMEN[b.zeitpunkt] ?? b.zeitpunkt} · Chance ${b.chance} % · ${b.id}`;
  };
  const stationDeleteQuestion = (id: string): string | null => {
    const entry = draft.stationen[id]; if (!entry) return null;
    const cfg = entry.config, p = planetOf(draft, entry.planet);
    const encs = draft.begegnungen.filter((b) => b.stationId === id);
    const prog = stationenFortschritt().planeten[entry.planet];
    const rec = prog?.jeStation[id];
    const progTxt = rec && (rec.freigeschaltet || rec.abgeschlossen)
      ? `Der Fortschritt dieser Station (${rec.abgeschlossen ? 'abgeschlossen' : 'freigeschaltet'}) wird entfernt; andere Stationen behalten ihren Stand.`
      : 'Kein Spielerfortschritt hängt an dieser Station.';
    const encList = encs.length
      ? `<li><b>${encs.length} NPC-Begegnung(en):</b><ul>${encs.map((b) => `<li>${esc(begegnungLabel(b))}</li>`).join('')}</ul></li>`
      : '<li>Keine NPC-Begegnung hängt an dieser Station.</li>';
    const bossTxt = cfg.typ === 'boss' ? '<li>Es ist eine Bosskampf-Station; der Planet braucht danach wieder einen Boss am Ende (sonst Warnung „kein Endboss“).</li>' : '';
    return `<b>Station „${esc(cfg.name)}“ (${esc(id)}) dauerhaft löschen?</b><ul class="gmsta-del-list"><li>Planet: ${esc(p?.name ?? entry.planet)} · Typ: ${esc(stationTypName(cfg.typ))}</li>${encList}<li><b>Fortschritt:</b> ${esc(progTxt)}</li>${bossTxt}<li>Laufende Zuordnungen: gelöscht wird die Station samt ihrer Begegnungen; der NPC-Katalog bleibt erhalten.</li></ul><small>Erst mit „Änderungen übernehmen“ in der Vorschau wird der Entwurf gespeichert.</small>`;
  };
  const planetDeleteQuestion = (id: string): string | null => {
    const p = planetOf(draft, id); if (!p) return null;
    const stations = defsOfDraft(draft, id);
    const encs = draft.begegnungen.filter((b) => b.planet === id || p.stationen.includes(b.stationId));
    const prog = stationenFortschritt().planeten[id];
    const progTxt = prog && (prog.abgeschlossen || Object.values(prog.jeStation).some((r) => r.freigeschaltet || r.abgeschlossen))
      ? 'Der Spielerfortschritt dieses Planeten geht verloren; andere Planeten behalten ihren Stand.' : 'Kein Spielerfortschritt hängt an diesem Planeten.';
    const stList = stations.length
      ? `<li><b>${stations.length} Station(en):</b><ul>${stations.map((s) => `<li>${esc(s.config.name)} (${esc(s.id)}, ${s.aktiv ? 'aktiv' : 'deaktiviert'})</li>`).join('')}</ul></li>`
      : '<li>Keine Stationen in diesem Planeten.</li>';
    const encList = encs.length
      ? `<li><b>${encs.length} NPC-Begegnung(en):</b><ul>${encs.map((b) => `<li>${esc(begegnungLabel(b))}</li>`).join('')}</ul></li>`
      : '<li>Keine NPC-Begegnung hängt an diesem Planeten.</li>';
    return `<b>Planet „${esc(p.name)}“ (${esc(id)}) dauerhaft löschen?</b><ul class="gmsta-del-list">${stList}${encList}<li><b>Fortschritt:</b> ${esc(progTxt)}</li><li>Laufende Zuordnungen: Stationen und Begegnungen des Planeten werden entfernt; NPCs im Katalog bleiben erhalten.</li></ul><small>Erst mit „Änderungen übernehmen“ in der Vorschau wird der Entwurf gespeichert.</small>`;
  };
  const confirmHtml = (): string => {
    const key = S?.confirm; if (!key) return '';
    if (key.startsWith('del-station:')) {
      const id = key.slice('del-station:'.length);
      const q = stationDeleteQuestion(id); return q ? S.ask(key, q, 'Ja, Station löschen') : '';
    }
    if (key.startsWith('del-planet:')) {
      const id = key.slice('del-planet:'.length);
      const q = planetDeleteQuestion(id); return q ? S.ask(key, q, 'Ja, Planeten löschen') : '';
    }
    if (key === 'discard') return S.ask(key, 'Entwurf verwerfen? Die gespeicherten GM-Werte und der Spielerfortschritt bleiben unverändert.', 'Ja, Entwurf verwerfen');
    if (key === 'reset-all') return S.ask(key, 'Alle Stationen auf die Werkseinstellung zurücksetzen? Der Spielerfortschritt bleibt erhalten; gespeichert wird erst über „Vorschau &amp; übernehmen“ → „Änderungen übernehmen“.<br><small>Eigene Planeten/Stationen und geänderte NPC-Begegnungen werden dabei auf den Ursprung zurückgesetzt (Entwurf).</small>', 'Ja, alles zurücksetzen');
    if (key.startsWith('reset-planet:')) {
      const id = key.slice('reset-planet:'.length); const p = planetOf(draft, id);
      return S.ask(key, `Alle Stationen von ${esc(p?.name ?? id)} auf die Werkseinstellung zurücksetzen? Der Spielerfortschritt bleibt erhalten; gespeichert wird erst über die Vorschau.`, 'Ja, Planet zurücksetzen');
    }
    if (key === 'reset-station') {
      const e = aktEntry();
      return S.ask(key, `Station „${esc(e?.config.name ?? '')}“ auf die Werkseinstellung zurücksetzen? Der Spielerfortschritt bleibt erhalten; gespeichert wird erst über die Vorschau.`, 'Ja, Station zurücksetzen');
    }
    return '';
  };

  // ------------------------------------------------------------ Markup: Karten, Editor, Vorschau
  const stationCard = (entry: StationEintrag, activeIdx: number, allDefs: StationEintrag[], activeCount: number): string => {
    const cfg = entry.config, changed = stationChanged(entry), status = entry.aktiv ? stationStatusById(entry.id) : 'gesperrt';
    const statusTxt = entry.aktiv ? STATION_ZUSTAND_TEXT[status] : 'deaktiviert';
    const foeTxt = cfg.typ === 'npc' ? 'NPC-Station · kein Kampf' : cfg.gegner.map((g) => `${gegnerName(g.typ)} L${g.level} ${Math.round(g.anteil)} %${g.anzahl ? ` ×${g.anzahl}` : ''}`).join(' · ');
    const idx = activeIdx;
    const canUp = entry.aktiv && canMoveStation(entry.id, -1), canDown = entry.aktiv && canMoveStation(entry.id, 1);
    const n = activeCount;
    const pos = entry.aktiv ? `<span class="gmsta-snum">${idx + 1}</span><span class="gmsta-splanet">Station ${idx + 1}/${n}</span>` : '<span class="gmsta-soff">deaktiviert</span>';
    const title = entry.aktiv ? `Station ${idx + 1}/${n} · ${cfg.name}` : `Deaktiviert · ${cfg.name}`;
    return `<article class="gb-card gmsta-station${changed ? ' gmsta-mod' : ''}${entry.aktiv ? '' : ' gmsta-off'}" data-station-id="${esc(entry.id)}" data-planet="${esc(entry.planet)}" data-typ="${cfg.typ}" data-aktiv="${entry.aktiv}" style="--c:${stationTypFarbe(cfg.typ)}">
      <button type="button" class="gmsta-open" data-act="station" data-v="${esc(entry.id)}" data-station-id="${esc(entry.id)}" data-planet="${esc(entry.planet)}" aria-label="${esc(title)} öffnen">
        <span class="gmsta-shead">${pos}<span class="gmsta-styp">${stationTypIcon(cfg.typ)}<span>${esc(stationTypKurz(cfg.typ))}</span></span></span>
        <b class="gmsta-sname">${esc(cfg.name)}</b>
        <small class="gmsta-smeta">${esc(foeTxt)}</small>
        <span class="gmsta-stags"><i>${cfg.wellen} Wellen</i><i>${cfg.anzahl} je Welle</i>${cfg.typ === 'boss' ? '<i>Endboss</i>' : ''}<i>${changed ? 'geändert' : 'Werk'}</i><i>${esc(statusTxt)}</i></span>
      </button>
      <div class="gmsta-cardacts">
        ${entry.aktiv ? `<button type="button" class="gb-btn gmsta-mini" data-act="station-move" data-v="${esc(entry.id)}" data-t="-1"${canUp ? '' : ' disabled'} aria-label="Station ${esc(cfg.name)} nach oben verschieben" title="Nach oben">↑</button>
        <button type="button" class="gb-btn gmsta-mini" data-act="station-move" data-v="${esc(entry.id)}" data-t="1"${canDown ? '' : ' disabled'} aria-label="Station ${esc(cfg.name)} nach unten verschieben" title="Nach unten">↓</button>` : ''}
        <button type="button" class="gb-btn gmsta-mini" data-act="station-duplicate" data-v="${esc(entry.id)}" aria-label="Station ${esc(cfg.name)} duplizieren" title="Duplizieren">Kopieren</button>
        <button type="button" class="gb-btn gmsta-mini" data-act="station-toggle" data-v="${esc(entry.id)}" aria-label="Station ${esc(cfg.name)} ${entry.aktiv ? 'deaktivieren' : 'aktivieren'}">${entry.aktiv ? 'Deaktivieren' : 'Aktivieren'}</button>
        <button type="button" class="gb-btn gmsta-mini gmsta-danger" data-act="ask" data-v="del-station:${esc(entry.id)}" aria-label="Station ${esc(cfg.name)} entfernen">Entfernen</button>
      </div>
    </article>`;
  };

  const renameBox = (p: PlanetEintrag): string => renameTarget?.kind === 'planet' && renameTarget.id === p.id
    ? `<div class="gb-item gmsta-rename" data-rename-box>
        ${textField('rename', renameWert || p.name, 'Neuer Name des Planeten', STATION_LIMITS.planetenName, p.name)}
        <div class="gmsta-actions"><button type="button" class="gb-btn gmsta-apply" data-act="rename-save">Namen übernehmen</button><button type="button" class="gb-btn" data-act="rename-cancel">Abbrechen</button></div>
      </div>` : '';

  /** Fassung 62: Mini-Globus im GM-Entwurf – jede aktive Station ist direkt per Ziehen auf Breite/Länge zu setzen */
  const gmGlobeHtml = (p: PlanetEintrag, active: StationEintrag[]): string => {
    if (!active.length) return '';
    const pins = active.map((e, i) => {
      const cfg = e.config, pos = stationGlobusPos({ nr: i + 1, lat: cfg.lat, lon: cfg.lon }, active.length);
      const x = 50 + Math.max(-1, Math.min(1, pos.lon / 180)) * 44, y = 50 - Math.max(-1, Math.min(1, pos.lat / 90)) * 44;
      return `<button type="button" class="gmsta-gpin" data-gm-gpin="${esc(e.id)}" data-lat="${pos.lat}" data-lon="${pos.lon}" style="--c:${stationTypFarbe(cfg.typ)};left:${x.toFixed(2)}%;top:${y.toFixed(2)}%" title="Station ${i + 1}: ${esc(cfg.name)} · Breite ${pos.lat.toFixed(1)}° · Länge ${pos.lon.toFixed(1)}°" aria-label="Station ${i + 1} ${esc(cfg.name)} auf dem Globus verschieben">${i + 1}</button>`;
    }).join('');
    return `<div class="gmsta-globe" data-gm-globe="${esc(p.id)}" data-count="${active.length}" aria-label="Globuspositionen ${esc(p.name)}: Stationen ziehen, um Breite und Länge zu setzen"><div class="gmsta-globe-disc" aria-hidden="true"></div>${pins}</div>`;
  };

  const planetGroupHtml = (p: PlanetEintrag, pi: number): string => {
    const active = activeStations(draft, p.id), inactive = inactiveStations(draft, p.id);
    const changed = planetChanged(p), activeCount = active.length;
    const upOff = pi === 0, downOff = pi === draft.planeten.length - 1;
    return `<section class="gmsta-pgroup${p.aktiv ? '' : ' gmsta-offplanet'}" data-planet-group="${esc(p.id)}" data-planet-id="${esc(p.id)}" style="--c:${lookGlow(p.id)}">
      <header class="gmsta-phead">${ball(p.id)}<div class="gmsta-ptxt">
        <h2>Planet ${pi + 1} · ${esc(p.name)}</h2>
        <small>${activeCount} Stationen${inactive.length ? ` · ${inactive.length} deaktiviert` : ''} · ${p.aktiv ? 'aktiv' : 'deaktiviert'} · ${changed ? 'geändert' : 'Werk'}</small>
        <small>Kennung ${esc(p.id)}</small>
      </div>
      <div class="gmsta-actions gmsta-pacts">
        <button type="button" class="gb-btn gmsta-mini" data-act="planet-move" data-v="${esc(p.id)}" data-t="-1"${upOff ? ' disabled' : ''} aria-label="Planet ${esc(p.name)} nach oben verschieben" title="Planet nach oben">↑</button>
        <button type="button" class="gb-btn gmsta-mini" data-act="planet-move" data-v="${esc(p.id)}" data-t="1"${downOff ? ' disabled' : ''} aria-label="Planet ${esc(p.name)} nach unten verschieben" title="Planet nach unten">↓</button>
        <button type="button" class="gb-btn gmsta-mini" data-act="rename-open" data-v="${esc(p.id)}">Umbenennen</button>
        <button type="button" class="gb-btn gmsta-mini" data-act="planet-duplicate" data-v="${esc(p.id)}">Kopieren</button>
        <button type="button" class="gb-btn gmsta-mini" data-act="planet-toggle" data-v="${esc(p.id)}">${p.aktiv ? 'Deaktivieren' : 'Aktivieren'}</button>
        <button type="button" class="gb-btn gmsta-mini gmsta-danger" data-act="ask" data-v="reset-planet:${esc(p.id)}"${changed ? '' : ' disabled'}>Zurücksetzen</button>
        <button type="button" class="gb-btn gmsta-mini gmsta-danger" data-act="ask" data-v="del-planet:${esc(p.id)}">Entfernen</button>
      </div></header>
      ${renameBox(p)}
      ${gmGlobeHtml(p, active)}
      <div class="gmsta-grid">${active.map((e, i) => stationCard(e, i, active, activeCount)).join('') || '<p class="gmsta-empty">Keine aktive Station – der Planet ist nicht erreichbar. Füge eine Station hinzu oder aktiviere eine deaktivierte.</p>'}</div>
      <button type="button" class="gb-btn gb-add gb-wide gmsta-addstation" data-act="station-add" data-v="${esc(p.id)}">+ Station hinzufügen (vor dem Boss)</button>
      ${inactive.length ? `<div class="gmsta-offwrap"><h4>Deaktivierte Stationen <small>${inactive.length} · bleiben mit Daten erhalten</small></h4><div class="gmsta-grid gmsta-offgrid">${inactive.map((e) => stationCard(e, 0, inactive, activeCount)).join('')}</div></div>` : ''}
    </section>`;
  };

  const globusSetHtml = (): string => {
    const g = globusEinstellungen();
    const row = (k: 'zoom' | 'rotation' | 'marker', name: string, lo: number, hi: number, stepV: number, unit: string, fmt: (v: number) => string) =>
      `<label class="gmsta-gset-row"><span>${name}</span><input type="range" data-gse="${k}" min="${lo}" max="${hi}" step="${stepV}" value="${g[k]}" aria-label="${name}"><output data-gse-out="${k}">${fmt(g[k])}</output><small>${unit}</small></label>`;
    return `<section class="gb-card gmsta-globset" data-globset>
      <h4>Globus-Nahansicht</h4>
      ${row('zoom', 'Zoomfaktor', 0.8, 2, 0.05, '×', (v) => v.toFixed(2).replace('.', ',') + '×')}
      ${row('rotation', 'Drehtempo', 0.3, 3, 0.05, '×', (v) => v.toFixed(2).replace('.', ',') + '×')}
      ${row('marker', 'Markergröße', 0.6, 1.8, 0.05, '×', (v) => v.toFixed(2).replace('.', ',') + '×')}
      <label class="gmsta-gset-check"><input type="checkbox" data-gse="route"${g.route ? ' checked' : ''}><span>Gestrichelte Reiseroute zeigen</span></label>
      <button type="button" class="gb-btn gmsta-mini" data-act="globus-reset">Globus-Einstellungen zurücksetzen</button>
      <small class="gb-hint">Gilt sofort für die Lobby-Nahansicht und wird dauerhaft gespeichert (Standard: 1×, Route an).</small>
    </section>`;
  };
  const overviewHtml = (): string => `${confirmHtml()}
    <p class="gb-lead">${draft.planeten.length} Planeten mit ihren Stationen. Tippe eine Station an, um Name, Typ, Gegner, Wellen, Schwierigkeit, Mutationen, Artefakte und Dropchancen zu bearbeiten. Werk = bisherige Werte; Änderungen bleiben Entwurf, bis du sie in der Vorschau übernimmst.</p>
    ${globusSetHtml()}
    <section class="gb-card gmsta-addbox">
      <h4>Planet hinzufügen</h4>
      <p class="gb-hint">Ein neuer Planet startet mit sieben Standardstationen; die letzte Station ist der Boss. Name und Stationen kannst du danach anpassen.</p>
      ${textField('new-planet', newPlanetName, 'Name des neuen Planeten', STATION_LIMITS.planetenName, 'Leer = Neuer Planet')}
      <button type="button" class="gb-btn gb-add gb-wide" data-act="planet-add">+ Planeten hinzufügen</button>
    </section>
    ${draft.planeten.map((p, pi) => planetGroupHtml(p, pi)).join('') || '<p class="gmsta-empty">Keine Planeten vorhanden. Lege oben einen neuen Planeten an oder setze mit „Alle Stationen zurücksetzen“ auf Werk zurück.</p>'}
    <p class="gb-hint">Änderungen gelten ab dem nächsten Lauf; laufende Kämpfe behalten ihre Werte. Testläufe im GM bleiben über die Seite „Planeten“ und die GM-Test-Leiste im Lauf nutzbar.</p>`;

  const foeRegler = (i: number, g: StationGegner, werk: StationGegner | undefined) => {
    const lw: ReglerWert = { v: g.level, lo: STATION_LIMITS.level[0], hi: STATION_LIMITS.level[1], s: 1, fein: 1, ...(werk ? { werk: werk.level } : {}) };
    const aw: ReglerWert = { v: g.anteil, lo: STATION_LIMITS.anteil[0], hi: STATION_LIMITS.anteil[1], s: 1, fein: 1, einheit: '%' };
    const znw: ReglerWert = { v: g.anzahl ?? 0, lo: 0, hi: STATION_LIMITS.gegnerAnzahl[1], s: 1, fein: 1, werk: werk?.anzahl ?? 0, wort: (v) => (v === 0 ? 'nach Anteil' : '') };
    return `${regler(`gegner-level:${i}`, lw, { label: 'Level', sub: `1 bis ${STATION_LIMITS.level[1]}` })}${regler(`gegner-anteil:${i}`, aw, { label: 'Anteil', sub: 'Gewicht in Prozent' })}${regler(`gegner-anzahl:${i}`, znw, { label: 'Anzahl je Gegner', sub: '0 = nach Anteil' })}`;
  };

  const waveCardHtml = (w: number, cfg: StationConfig): string => {
    const base: StationWelle = { anzahl: cfg.anzahl, gegner: cfg.gegner };
    const slot = cfg.wellenInhalte?.[w];
    const own = !!slot && !deepEqual({ anzahl: slot.anzahl, gegner: slot.gegner }, base);
    const offen = own || (!!slot && waveOpen.has(w));
    const ov = offen && slot ? slot : base;
    const sum = ov.gegner.reduce((n, g) => n + g.anteil, 0);
    const foen = ov.gegner.map((g, i) => `<article class="gb-item gmsta-wave-foe" data-wave-foe="${w}:${i}">
      <div class="gmsta-foe-head"><b>Gegner ${i + 1}</b><button type="button" class="gb-btn gmsta-del" data-act="welle-foe-del" data-t="${w}:${i}"${ov.gegner.length <= 1 ? ' disabled' : ''}>Entfernen</button></div>
      <div class="gb-num"><span>Gegnerart</span>${liste('welle-foe-typ', `${w}:${i}`, g.typ, FOE_OPTIONEN, `Gegnerart Welle ${w + 1} Gegner ${i + 1}`)}</div>
      <div class="gmsta-foe-nums">
        ${regler(`welle-foe-level:${w}:${i}`, { v: g.level, lo: STATION_LIMITS.level[0], hi: STATION_LIMITS.level[1], s: 1, fein: 1 }, { label: 'Level', sub: `1 bis ${STATION_LIMITS.level[1]}` })}
        ${regler(`welle-foe-anteil:${w}:${i}`, { v: g.anteil, lo: STATION_LIMITS.anteil[0], hi: STATION_LIMITS.anteil[1], s: 1, fein: 1, einheit: '%' }, { label: 'Anteil', sub: 'Gewicht in Prozent' })}
        ${regler(`welle-foe-anzahl:${w}:${i}`, { v: g.anzahl ?? 0, lo: 0, hi: STATION_LIMITS.gegnerAnzahl[1], s: 1, fein: 1, wort: (v) => (v === 0 ? 'nach Anteil' : '') }, { label: 'Anzahl je Gegner', sub: '0 = nach Anteil' })}
      </div>
    </article>`).join('');
    return `<article class="gb-item gmsta-wave${own ? ' gmsta-wave-own' : ''}" data-wave="${w}" data-wave-own="${own}">
      <div class="gmsta-wave-head"><div><b>Welle ${w + 1}</b><small>${own ? 'eigene Gegnerarten/Anzahl' : `Basis: ${cfg.anzahl} Gegner · ${esc(cfg.gegner.map((g) => `${gegnerName(g.typ)} L${g.level}`).join(', '))}`}</small></div>
        <button type="button" class="gb-btn gmsta-mini" data-act="welle-toggle" data-t="${w}">${offen && slot ? 'Zurück auf Basis' : 'Eigene Gegner'}</button></div>
      ${offen && slot ? `<div class="gmsta-wave-edit">
        <div class="gmsta-nums">${regler(`welle-anzahl:${w}`, { v: ov.anzahl, lo: STATION_LIMITS.anzahl[0], hi: STATION_LIMITS.anzahl[1], s: 1, fein: 1 }, { label: 'Gegneranzahl je Welle', sub: `Welle ${w + 1}` })}</div>
        <div class="gmsta-foes">${foen}</div>
        <button type="button" class="gb-btn gb-add gb-wide" data-act="welle-foe-add" data-t="${w}"${ov.gegner.length >= STATION_LIMITS.gegner ? ' disabled' : ''}>+ Gegnerart für Welle ${w + 1}</button>
        <p class="gmsta-sum">Anteile zusammen: ${sum} %${sum === 100 ? '' : ' (Gewichte, kein Muss 100 %)'}</p>
      </div>` : ''}
    </article>`;
  };

  const editorsHtml = (entry: StationEintrag): string => {
    const cfg = entry.config, werk = entry.werk, p = planetOf(draft, entry.planet);
    const active = activeStations(draft, entry.planet), activeIdx = active.findIndex((e) => e.id === entry.id);
    const nr = activeIdx >= 0 ? activeIdx + 1 : 0, n = active.length;
    const changed = stationChanged(entry), planetOver = p ? planetChanged(p) : false;
    const statusTxt = entry.aktiv ? STATION_ZUSTAND_TEXT[stationStatusById(entry.id)] : 'deaktiviert';
    const sum = cfg.gegner.reduce((x, g) => x + g.anteil, 0);
    const foes = cfg.gegner.map((g, i) => `<article class="gb-item gmsta-foe" data-foe="${i}">
        <div class="gmsta-foe-head"><b>Gegner ${i + 1}</b><button type="button" class="gb-btn gmsta-del" data-act="foe-del" data-t="${i}"${cfg.gegner.length <= 1 ? ' disabled' : ''}>Entfernen</button></div>
        <div class="gb-num"><span>Gegnerart</span>${liste('foe-typ', String(i), g.typ, FOE_OPTIONEN, `Gegnerart ${i + 1}`)}</div>
        <div class="gmsta-foe-nums">${foeRegler(i, g, werk.gegner[i])}</div>
      </article>`).join('');
    const typText = cfg.typ === 'kampf' ? 'Kampfstation: alle Wellen besiegen, danach ist die Station geschafft.'
      : cfg.typ === 'boss' ? 'Bosskampf: Sieg über den Planeten-Endboss schließt den Planeten ab.'
      : 'NPC-Station: kein Kampf; die Begegnung öffnet sich beim Betreten (Dialog/Shop folgt in Schritt 3).';
    const sums: [string, string, number, number, number, number, number][] = [
      ['leben', 'Schwierigkeit: Leben', STATION_LIMITS.leben[0], STATION_LIMITS.leben[1], 0.05, 0.01, cfg.schwierigkeit.leben],
      ['schaden', 'Schwierigkeit: Schaden', STATION_LIMITS.schaden[0], STATION_LIMITS.schaden[1], 0.05, 0.01, cfg.schwierigkeit.schaden],
      ['tempo', 'Schwierigkeit: Tempo', STATION_LIMITS.tempo[0], STATION_LIMITS.tempo[1], 0.05, 0.01, cfg.schwierigkeit.tempo],
    ];
    const diff = sums.map(([key, label, lo, hi, s, fein, mv]) => regler(key, {
      v: mv, lo, hi, s, fein, vor: '×', werk: (werk.schwierigkeit as unknown as Record<string, number>)[key],
    }, { label, sub: '×1 = Werk' })).join('');
    const artListe = ALLE_ARTEFAKTE.filter((a) => STATION_ARTEFAKTE.includes(a) || cfg.artefakte.includes(a) || (cfg.drop[a] ?? 100) !== 100);
    const drops = artListe.map((a) => regler(`drop:${a}`, {
      v: cfg.drop[a], lo: STATION_LIMITS.drop[0], hi: STATION_LIMITS.drop[1], s: 5, fein: 1, einheit: '%', werk: werk.drop[a],
    }, { label: `Dropchance ${ART_NAMEN[a]}`, sub: 'je Meteor in Prozent' })).join('');
    const muts = MUTATION_LISTS.map((pid: PartId) => check(cfg.mutationen.includes(pid), 'mut-toggle', pid, PARTS[pid]?.name ?? pid, '', '')).join('');
    const arts = artListe.map((a) => check(cfg.artefakte.includes(a), 'art-toggle', a, ART_NAMEN[a], '', '')).join('');
    const planetKey = `reset-planet:${entry.planet}`;
    return `${confirmHtml()}
      <section class="gb-card gmsta-phead" style="--c:${stationTypFarbe(cfg.typ)}">
        <button type="button" class="gb-btn gmsta-back" data-act="overview"><span aria-hidden="true">‹</span> Alle Stationen</button>
        <div class="gmsta-etitle">${ball(entry.planet)}<div class="gmsta-etxt"><h2>${entry.aktiv ? `Station ${nr}/${n} · ${esc(cfg.name)}` : `Deaktiviert · ${esc(cfg.name)}`}</h2>
          <small>${esc(p?.name ?? entry.planet)} · Kennung ${esc(entry.id)} · ${esc(statusTxt)} · ${esc(stationTypName(cfg.typ))}</small></div></div>
      </section>
      <p class="gb-hint gmsta-lead">Werk = bisherige Werte. Änderungen bleiben Entwurf, bis du sie in der Vorschau übernimmst; gespeicherte Werte gelten ab dem nächsten Lauf, laufende Kämpfe behalten ihre Startwerte. Der Spielerfortschritt bleibt unberührt.</p>
      <div class="gmsta-actions gmsta-edacts">
        <button type="button" class="gb-btn gmsta-mini" data-act="station-duplicate" data-v="${esc(entry.id)}">Station kopieren</button>
        <button type="button" class="gb-btn gmsta-mini" data-act="station-toggle" data-v="${esc(entry.id)}">${entry.aktiv ? 'Station deaktivieren' : 'Station aktivieren'}</button>
        <button type="button" class="gb-btn gmsta-mini gmsta-danger" data-act="ask" data-v="del-station:${esc(entry.id)}">Station entfernen</button>
      </div>
      <section class="gb-card gmsta-box"><h4>Name und Typ</h4>
        ${textField('name', cfg.name, 'Name der Station', STATION_LIMITS.name, 'Leer = Werkname')}
        <div class="gb-num"><span>Typ der Station</span>${liste('typ', 'typ', cfg.typ, TYP_OPTIONEN, 'Typ der Station')}</div>
        <p class="gmsta-hinweis" data-typ-hinweis>${esc(typText)}</p>
        <p class="gb-hint">Typen: Kampfstation, Bosskampf (Endboss am Ende der aktiven Stationen; Sieg schließt den Planeten ab) und NPC-Station (kein Kampf; Dialog/Shop folgt in Schritt 3).</p>
      </section>
      <section class="gb-card gmsta-box"><h4>Gegnerarten <small>${cfg.gegner.length} von ${STATION_LIMITS.gegner}</small></h4>
        <p class="gb-hint">Jede Art mit Level (1–3), Anteil in Prozent und optionaler fester Anzahl je Welle (0 = nach Anteil). Bei NPC-Stationen bleiben die Kampfwerte gespeichert, falls du wieder auf Kampf umstellst.</p>
        <div class="gmsta-foes">${foes}</div>
        <button type="button" class="gb-btn gb-add gb-wide gmsta-add" data-act="foe-add"${cfg.gegner.length >= STATION_LIMITS.gegner ? ' disabled' : ''}>+ Gegnerart hinzufügen</button>
        <p class="gmsta-sum" data-foe-sum>Anteile zusammen: ${sum} %${sum === 100 ? '' : ' (Gewichte, kein Muss 100 %)'}</p>
      </section>
      <section class="gb-card gmsta-box"><h4>Wellen</h4>
        <div class="gmsta-nums">
          ${regler('wellen', { v: cfg.wellen, lo: STATION_LIMITS.wellen[0], hi: STATION_LIMITS.wellen[1], s: 1, fein: 1, werk: werk.wellen }, { label: 'Wellen', sub: 'Anzahl der Wellen' })}
          ${regler('anzahl', { v: cfg.anzahl, lo: STATION_LIMITS.anzahl[0], hi: STATION_LIMITS.anzahl[1], s: 1, fein: 1, werk: werk.anzahl }, { label: 'Gegneranzahl je Welle', sub: 'Basis für alle Wellen' })}
        </div>
        <p class="gb-hint">Jede Welle nutzt zuerst die Basis-Gegnerarten und -Anzahl oben. Mit „Eigene Gegner“ kannst du für eine einzelne Welle Gegnerarten, Level, Anteil und Anzahl festlegen.</p>
        <div class="gmsta-waves">${Array.from({ length: cfg.wellen }, (_, w) => waveCardHtml(w, cfg)).join('')}</div>
      </section>
      <section class="gb-card gmsta-box"><h4>Schwierigkeit</h4>
        <div class="gmsta-nums">${diff}</div>
        <p class="gb-hint">Schwierigkeit wirkt wie bei den Planeten auf jeden Gegner (Leben, Schaden, Tempo); Standard sind die vorhandenen Planetenwerte.</p>
      </section>
      <section class="gb-card gmsta-box"><h4>Verfügbare Mutationen <small>${cfg.mutationen.length} von ${MUTATION_LISTS.length}</small></h4>
        <p class="gb-hint">Wähle die Mutationen aus, die im Stationslauf angeboten werden dürfen (Standard: alle 13 vorhandenen).</p>
        <div class="gmsta-checks" data-mutations>${muts}</div>
      </section>
      <section class="gb-card gmsta-box"><h4>Verfügbare Artefakte</h4>
        <p class="gb-hint">Erlaubte Artefakte für diese Station (Standard: alle drei). Nicht erlaubte Artefakte erscheinen nicht als Beute.</p>
        <div class="gmsta-checks gmsta-checks-arts" data-artefakte>${arts}</div>
      </section>
      <section class="gb-card gmsta-box"><h4>Dropchancen</h4>
        <div class="gmsta-nums">${drops}</div>
        <p class="gb-hint">Chance je Meteor in Prozent, wie bei den Planeten (Werk = 100 %).</p>
      </section>
      <section class="gb-card gmsta-box gmsta-reset">
        <div class="gmsta-state">${state(!changed && !dirty(), dirty() ? stateText() : 'Geändert – gilt ab dem nächsten Lauf')}</div>
        <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset-station"${changed ? '' : ' disabled'}>Diese Station auf Werk zurücksetzen</button>
        <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="${esc(planetKey)}"${planetOver ? '' : ' disabled'}>Ganzen Planeten zurücksetzen</button>
        <p class="gb-hint">Testlauf im GM: über die Seite „Planeten“ (Testlauf starten) oder die GM-Test-Leiste im Lauf. Der nächste Lauf nutzt die hier gespeicherten Stationswerte.</p>
      </section>`;
  };

  const previewHtml = (): string => {
    const v = vorschauGm(draft);
    const warn = v.warnungen;
    const planets = v.planeten.map((p) => {
      const stations = p.stationen.map((st) => {
        const encs = st.begegnungen.length
          ? `<ul class="gmsta-prev-encs">${st.begegnungen.map((b) => `<li class="gmsta-prev-enc" data-preview-encounter="${esc(b.id)}" data-npc="${esc(b.npcId)}">
              <b>${esc(b.npcName)}</b><span>${esc(NPC_ZEITPUNKT_NAMEN[b.zeitpunkt] ?? b.zeitpunkt)}</span><span>Chance ${b.chance} %</span><span>${esc(NPC_HAEUFIGKEIT_NAMEN[b.haeufigkeit] ?? b.haeufigkeit)}</span><span>${esc(b.voraussetzungText)}</span><span>Weiter möglich</span>
            </li>`).join('')}</ul>`
          : '<p class="gmsta-prev-none">Keine NPC-Begegnung angehängt.</p>';
        return `<article class="gb-item gmsta-prev-station${st.boss ? ' gmsta-prev-boss' : ''}" data-preview-station="${esc(st.id)}" data-typ="${st.typ}" style="--c:${stationTypFarbe(st.typ)}">
          <div class="gmsta-prev-shead"><b>Station ${st.nr}/${st.anzahl} · ${esc(st.name)}</b>${st.boss ? '<i class="gmsta-boss-badge">Endboss</i>' : ''}</div>
          <small class="gmsta-prev-meta">${esc(stationTypName(st.typ))} · Kennung ${esc(st.id)}${st.geaendert ? ' · geändert' : ''}</small>
          ${encs}
        </article>`;
      }).join('');
      return `<section class="gb-card gmsta-prev-planet" data-preview-planet="${esc(p.id)}" style="--c:${lookGlow(p.id)}">
        <header class="gmsta-prev-phead"><h3>Planet ${p.nr} · ${esc(p.name)}</h3><small>${p.aktiv ? 'aktiv' : 'deaktiviert'} · ${p.stationen.length} aktive Station(en)</small></header>
        <div class="gmsta-prev-list">${stations || '<p class="gmsta-empty">Keine aktiven Stationen – der Planet ist nicht erreichbar.</p>'}</div>
      </section>`;
    }).join('');
    const warnHtml = warn.length
      ? `<ul class="gmsta-warn-list">${warn.map((w) => `<li class="gmsta-warn-item" data-warn="${esc(w.code)}" data-schwer="${w.schwer}">${esc(w.text)}</li>`).join('')}</ul>`
      : '<p class="gmsta-warn-empty" data-warnings-empty>Keine Warnungen. Alles bereit zum Übernehmen.</p>';
    return `${confirmHtml()}
      <p class="gb-lead">Vorschau der aktiven Stationsfolge je Planet mit angehängten NPC-Begegnungen. Prüfe Warnungen, bevor du übernimmst; „Abbrechen“ speichert nichts.</p>
      <section class="gb-card gmsta-box gmsta-warnbox" data-warnings>
        <h4>Warnungen <small>${warn.length}</small></h4>
        ${warnHtml}
      </section>
      <div class="gmsta-prev-wrap">${planets || '<p class="gmsta-empty">Keine Planeten vorhanden.</p>'}</div>`;
  };

  const toolsHtml = (): string => {
    if (ansicht.art === 'preview') {
      return `<h3>Vorschau</h3>
        ${state(stateFac(), stateText())}
        <p class="gb-hint">„Änderungen übernehmen“ speichert den Entwurf dauerhaft (nur in diesem Browser), bereinigt die Werte und gilt ab dem nächsten Lauf. Der Spielerfortschritt bleibt erhalten. „Abbrechen“ kehrt ohne Speichern zurück.</p>
        <div class="gmsta-applyrow">
          <button type="button" class="gb-btn gmsta-apply" data-act="apply"${dirty() ? '' : ' disabled'}>Änderungen übernehmen</button>
          <button type="button" class="gb-btn" data-act="cancel-preview">Abbrechen</button>
        </div>`;
    }
    return `<h3>Übernehmen</h3>
      ${state(stateFac(), stateText())}
      <p class="gb-hint">Jede Änderung bleibt zuerst Entwurf. „Vorschau &amp; übernehmen“ zeigt die Stationsfolge samt NPC-Begegnungen und Warnungen; erst dort speicherst du dauerhaft (nur in diesem Browser). Werk/Standard sind die bisherigen Werte; der Spielerfortschritt bleibt erhalten.</p>
      <div class="gmsta-applyrow">
        <button type="button" class="gb-btn gmsta-apply" data-act="preview">Vorschau &amp; übernehmen</button>
        <button type="button" class="gb-btn gb-danger" data-act="ask" data-v="discard"${dirty() ? '' : ' disabled'}>Entwurf verwerfen</button>
      </div>
      <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset-all"${istWerkGm(draft) && !dirty() ? ' disabled' : ''}>Alle Stationen zurücksetzen</button>`;
  };

  // ------------------------------------------------------------ Regler und Auswahllisten
  const wert = (key: string): ReglerWert | null => {
    const entry = aktEntry(); if (!entry) return null;
    const cfg = entry.config, werk = entry.werk;
    if (key === 'anzahl') return { v: cfg.anzahl, lo: STATION_LIMITS.anzahl[0], hi: STATION_LIMITS.anzahl[1], s: 1, fein: 1, werk: werk.anzahl };
    if (key === 'wellen') return { v: cfg.wellen, lo: STATION_LIMITS.wellen[0], hi: STATION_LIMITS.wellen[1], s: 1, fein: 1, werk: werk.wellen };
    if (key === 'leben' || key === 'schaden' || key === 'tempo') {
      const lim = key === 'leben' ? STATION_LIMITS.leben : key === 'schaden' ? STATION_LIMITS.schaden : STATION_LIMITS.tempo;
      return { v: cfg.schwierigkeit[key], lo: lim[0], hi: lim[1], s: 0.05, fein: 0.01, vor: '×', werk: werk.schwierigkeit[key] };
    }
    if (key.startsWith('drop:')) {
      const a = key.slice(5) as ArtefactId;
      if (!(ALLE_ARTEFAKTE as readonly string[]).includes(a)) return null;
      return { v: cfg.drop[a], lo: STATION_LIMITS.drop[0], hi: STATION_LIMITS.drop[1], s: 5, fein: 1, einheit: '%', werk: werk.drop[a] };
    }
    let m = /^gegner-(level|anteil|anzahl):(\d+)$/.exec(key);
    if (m) {
      const i = Number(m[2]), g = cfg.gegner[i], wg = werk.gegner[i]; if (!g) return null;
      if (m[1] === 'level') return { v: g.level, lo: STATION_LIMITS.level[0], hi: STATION_LIMITS.level[1], s: 1, fein: 1, ...(wg ? { werk: wg.level } : {}) };
      if (m[1] === 'anteil') return { v: g.anteil, lo: STATION_LIMITS.anteil[0], hi: STATION_LIMITS.anteil[1], s: 1, fein: 1, einheit: '%' };
      return { v: g.anzahl ?? 0, lo: 0, hi: STATION_LIMITS.gegnerAnzahl[1], s: 1, fein: 1, werk: wg?.anzahl ?? 0, wort: (v) => (v === 0 ? 'nach Anteil' : '') };
    }
    m = /^welle-anzahl:(\d+)$/.exec(key);
    if (m) {
      const w = Number(m[1]), ov = cfg.wellenInhalte?.[w]; if (!ov) return null;
      return { v: ov.anzahl, lo: STATION_LIMITS.anzahl[0], hi: STATION_LIMITS.anzahl[1], s: 1, fein: 1 };
    }
    m = /^welle-foe-(level|anteil|anzahl):(\d+):(\d+)$/.exec(key);
    if (m) {
      const w = Number(m[2]), i = Number(m[3]), ov = cfg.wellenInhalte?.[w], g = ov?.gegner[i]; if (!g) return null;
      if (m[1] === 'level') return { v: g.level, lo: STATION_LIMITS.level[0], hi: STATION_LIMITS.level[1], s: 1, fein: 1 };
      if (m[1] === 'anteil') return { v: g.anteil, lo: STATION_LIMITS.anteil[0], hi: STATION_LIMITS.anteil[1], s: 1, fein: 1, einheit: '%' };
      return { v: g.anzahl ?? 0, lo: 0, hi: STATION_LIMITS.gegnerAnzahl[1], s: 1, fein: 1, werk: 0, wort: (v) => (v === 0 ? 'nach Anteil' : '') };
    }
    return null;
  };

  const setze = (key: string, v: number): boolean => {
    const entry = aktEntry(); if (!entry) return false;
    const id = entry.id;
    if (key === 'anzahl') {
      if (entry.config.anzahl === Math.round(v)) return false;
      return mutateStation(id, (c) => { c.anzahl = Math.round(v); });
    }
    if (key === 'wellen') {
      const n = Math.round(v);
      if (entry.config.wellen === n) return false;
      for (const w of [...waveOpen]) if (w >= n) waveOpen.delete(w);
      return mutateStation(id, (c) => { c.wellen = n; });
    }
    if (key === 'leben' || key === 'schaden' || key === 'tempo') {
      if (entry.config.schwierigkeit[key] === v) return false;
      return mutateStation(id, (c) => { c.schwierigkeit[key] = v; });
    }
    if (key.startsWith('drop:')) {
      const a = key.slice(5) as ArtefactId;
      if (!(ALLE_ARTEFAKTE as readonly string[]).includes(a) || entry.config.drop[a] === v) return false;
      return mutateStation(id, (c) => { c.drop[a] = v; });
    }
    let m = /^gegner-(level|anteil|anzahl):(\d+)$/.exec(key);
    if (m) {
      const i = Number(m[2]), g = entry.config.gegner[i]; if (!g) return false;
      const val = Math.round(v);
      if (m[1] === 'level') { if (g.level === val) return false; return mutateStation(id, (c) => { const f = c.gegner[i]; if (f) f.level = val; }); }
      if (m[1] === 'anteil') { if (g.anteil === val) return false; return mutateStation(id, (c) => { const f = c.gegner[i]; if (f) f.anteil = val; }); }
      if ((g.anzahl ?? 0) === val) return false;
      return mutateStation(id, (c) => { const f = c.gegner[i]; if (f) { if (val <= 0) delete f.anzahl; else f.anzahl = val; } });
    }
    m = /^welle-anzahl:(\d+)$/.exec(key);
    if (m) {
      const w = Number(m[1]), ov = entry.config.wellenInhalte?.[w]; if (!ov || ov.anzahl === Math.round(v)) return false;
      return mutateStation(id, (c) => { const o = c.wellenInhalte?.[w]; if (o) o.anzahl = Math.round(v); });
    }
    m = /^welle-foe-(level|anteil|anzahl):(\d+):(\d+)$/.exec(key);
    if (m) {
      const w = Number(m[2]), i = Number(m[3]), ov = entry.config.wellenInhalte?.[w], g = ov?.gegner[i]; if (!g) return false;
      const val = Math.round(v);
      if (m[1] === 'level') { if (g.level === val) return false; return mutateStation(id, (c) => { const f = c.wellenInhalte?.[w]?.gegner[i]; if (f) f.level = val; }); }
      if (m[1] === 'anteil') { if (g.anteil === val) return false; return mutateStation(id, (c) => { const f = c.wellenInhalte?.[w]?.gegner[i]; if (f) f.anteil = val; }); }
      if ((g.anzahl ?? 0) === val) return false;
      return mutateStation(id, (c) => { const f = c.wellenInhalte?.[w]?.gegner[i]; if (f) { if (val <= 0) delete f.anzahl; else f.anzahl = val; } });
    }
    return false;
  };

  // ------------------------------------------------------------ Aktionen
  const commitName = (): void => {
    if (!pendingName) return;
    const p = pendingName; pendingName = null;
    if (draft.stationen[p.id]) mutateStation(p.id, (c) => { c.name = p.value; });
  };
  const commitRename = (): void => {
    if (!renameTarget) return;
    const p = renameTarget; renameTarget = null;
    renamePlanetDraft(p.id, renameWert);
    renameWert = '';
  };
  const applyDraft = (): void => {
    commitName();
    if (!dirty()) return;
    own = true;
    try {
      waveOpen.clear();
      for (const e of Object.values(draft.stationen)) bereinigeWellen(e.config);
      const res = speichereStationenGm(draft);
      saved = clone(res); draft = clone(res); waveOpen.clear(); pendingName = null; renameTarget = null;
      if (ansicht.art === 'editor' && !draft.stationen[ansicht.id]) ansicht = { art: 'overview' };
      if (ansicht.art === 'preview') ansicht = ansicht.zurueck;
    } finally { own = false; }
    audio.play('reveal', 0.5, 0.9);
    S.say('Änderungen übernommen – gespeichert und gültig ab dem nächsten Lauf. Der Spielerfortschritt bleibt erhalten.', 'good');
  };

  const act = (a: string, el: HTMLElement) => {
    const t = el.dataset.t ?? '', v = el.dataset.v ?? '';
    const entry = aktEntry();
    switch (a) {
      case 'station': {
        if (!draft.stationen[v]) return;
        audio.play('reveal', 0.35, 1.12); S.spark(el, stationTypFarbe(draft.stationen[v].config.typ));
        commitName(); ansicht = { art: 'editor', id: v }; waveOpen.clear(); S.render(); S.body.scrollTop = 0;
        return;
      }
      case 'overview': {
        commitName(); audio.play('tap', 0.7, 0.9); ansicht = { art: 'overview' }; S.render(); S.body.scrollTop = 0;
        return;
      }
      case 'preview': {
        commitName(); audio.play('reveal', 0.42, 1.05);
        const zurueck = ansicht.art === 'preview' ? ansicht.zurueck : ansicht;
        ansicht = { art: 'preview', zurueck: zurueck.art === 'overview' ? { art: 'overview' } : { art: 'editor', id: zurueck.id } };
        S.render(); S.body.scrollTop = 0; return;
      }
      case 'cancel-preview': {
        audio.play('tap', 0.6, 0.9);
        if (ansicht.art === 'preview') ansicht = ansicht.zurueck.art === 'overview' ? { art: 'overview' } : { art: 'editor', id: ansicht.zurueck.id };
        S.render(); return;
      }
      case 'globus-reset': { resetGlobusEinstellungen(); audio.play('tap', 0.6, 0.95); S.say('Globus-Einstellungen zurückgesetzt (1×, Route an).', 'good'); S.render(); return; }
      case 'apply': { applyDraft(); S.render(); return; }
      case 'discard':
        return;
      case 'rename-open': {
        const p = planetOf(draft, v); if (!p) return;
        commitName(); renameTarget = { kind: 'planet', id: v }; renameWert = p.name; S.render();
        domFocus('[data-text="rename"]'); return;
      }
      case 'rename-cancel': { renameTarget = null; renameWert = ''; S.render(); return; }
      case 'rename-save': { commitRename(); S.render(); return; }
      case 'planet-add': {
        commitName(); const id = addPlanetDraft(newPlanetName); newPlanetName = '';
        audio.play('grow', 0.55, 1.05); S.say(`Planet „${planetName(id)}“ wurde als Entwurf hinzugefügt.`, 'good'); S.render(); return;
      }
      case 'planet-duplicate': {
        commitName(); const nid = duplicatePlanetDraft(v); if (!nid) return;
        audio.play('grow', 0.55, 1.05); S.say(`Planet „${planetName(nid)}“ wurde als Entwurf kopiert.`, 'good'); S.render(); return;
      }
      case 'planet-move': {
        commitName(); const dir = Number(t); if (!Number.isFinite(dir) || !movePlanetDraft(v, Math.sign(dir))) return;
        audio.play('tap', 0.55, 0.95); S.render(); return;
      }
      case 'planet-toggle': {
        commitName(); if (!togglePlanetDraft(v)) return;
        audio.play('tap', 0.55, 0.95); S.render(); return;
      }
      case 'station-add': {
        commitName(); const nid = addStationDraft(v); if (!nid) return;
        audio.play('grow', 0.55, 1.05); S.say(`Station „${draft.stationen[nid].config.name}“ wurde als Entwurf vor dem Boss hinzugefügt.`, 'good'); S.render(); return;
      }
      case 'station-duplicate': {
        commitName(); const nid = duplicateStationDraft(v); if (!nid) return;
        audio.play('grow', 0.55, 1.05); S.say(`Station „${draft.stationen[nid].config.name}“ wurde als Entwurf kopiert.`, 'good'); S.render(); return;
      }
      case 'station-move': {
        commitName(); const dir = Number(t); if (!moveStationDraft(v, Math.sign(dir))) { S.say('Die Station kann nicht dorthin verschoben werden (Boss bleibt am Ende).', 'warn'); audio.play('crack', 0.4, 0.62); return; }
        audio.play('tap', 0.55, 0.95); S.render(); return;
      }
      case 'station-toggle': {
        commitName(); if (!toggleStationDraft(v)) return;
        audio.play('tap', 0.55, 0.95); S.render(); return;
      }
      case 'typ': {
        if (!entry || !istStationTyp(v)) return;
        audio.play('tap', 0.6, 1.05); mutateStation(entry.id, (c) => { c.typ = v; }); S.render(); return;
      }
      case 'foe-typ': {
        if (!entry || !isGegnerTyp(v)) return;
        const i = Number(t); audio.play('tap', 0.6, 1.05); mutateStation(entry.id, (c) => { const g = c.gegner[i]; if (g) g.typ = v; }); S.render(); return;
      }
      case 'foe-add': {
        if (!entry) return; const cfg = entry.config;
        if (cfg.gegner.length >= STATION_LIMITS.gegner) return;
        const used = new Set(cfg.gegner.map((g) => `${g.typ}:${g.level}`));
        let pick: StationGegner | null = null;
        for (const typ of GEGNER_TYP_IDS as readonly GegnerTypId[]) {
          for (let level = STATION_LIMITS.level[0]; level <= STATION_LIMITS.level[1]; level++) if (!used.has(`${typ}:${level}`)) { pick = { typ, level, anteil: 20 }; break; }
          if (pick) break;
        }
        if (!pick) { S.say('Alle Gegnerarten sind schon eingetragen.', 'warn'); return; }
        const add = pick; audio.play('grow', 0.6, 1.05); mutateStation(entry.id, (c) => { c.gegner.push(add); }); S.render(); return;
      }
      case 'foe-del': {
        if (!entry) return; const i = Number(t);
        if (!Number.isInteger(i) || entry.config.gegner.length <= 1) { S.say('Mindestens eine Gegnerart bleibt.', 'warn'); return; }
        audio.play('tap', 0.55, 0.9); mutateStation(entry.id, (c) => { if (i >= 0 && i < c.gegner.length) c.gegner.splice(i, 1); }); S.render(); return;
      }
      case 'welle-toggle': {
        if (!entry) return; const w = Number(t); if (!Number.isInteger(w) || w < 0 || w >= entry.config.wellen) return;
        audio.play('tap', 0.55, 0.95);
        if (entry.config.wellenInhalte?.[w]) {
          if (waveOpen.has(w)) waveOpen.delete(w);
          mutateStation(entry.id, (c) => { if (c.wellenInhalte) delete c.wellenInhalte[w]; });
        } else {
          waveOpen.add(w);
          mutateStation(entry.id, (c) => {
            const arr = Array.isArray(c.wellenInhalte) ? c.wellenInhalte : [];
            arr[w] = { anzahl: c.anzahl, gegner: clone(c.gegner) };
            c.wellenInhalte = arr;
          });
        }
        S.render(); return;
      }
      case 'welle-foe-typ': {
        if (!entry || !isGegnerTyp(v)) return;
        const [w, i] = t.split(':').map(Number); audio.play('tap', 0.6, 1.05);
        mutateStation(entry.id, (c) => { const f = c.wellenInhalte?.[w]?.gegner[i]; if (f) f.typ = v; }); S.render(); return;
      }
      case 'welle-foe-add': {
        if (!entry) return; const w = Number(t), ov = entry.config.wellenInhalte?.[w]; if (!ov || ov.gegner.length >= STATION_LIMITS.gegner) return;
        const used = new Set(ov.gegner.map((g) => `${g.typ}:${g.level}`)); let pick: StationGegner | null = null;
        for (const typ of GEGNER_TYP_IDS as readonly GegnerTypId[]) { for (let level = STATION_LIMITS.level[0]; level <= STATION_LIMITS.level[1]; level++) if (!used.has(`${typ}:${level}`)) { pick = { typ, level, anteil: 20 }; break; } if (pick) break; }
        if (!pick) { S.say('Alle Gegnerarten sind in dieser Welle schon eingetragen.', 'warn'); return; }
        const add = pick; audio.play('grow', 0.6, 1.05); mutateStation(entry.id, (c) => { c.wellenInhalte?.[w]?.gegner.push(add); }); S.render(); return;
      }
      case 'welle-foe-del': {
        if (!entry) return; const [w, i] = t.split(':').map(Number), ov = entry.config.wellenInhalte?.[w];
        if (!ov || ov.gegner.length <= 1) { S.say('Mindestens eine Gegnerart bleibt in der Welle.', 'warn'); return; }
        audio.play('tap', 0.55, 0.9); mutateStation(entry.id, (c) => { const o = c.wellenInhalte?.[w]; if (o && i >= 0 && i < o.gegner.length) o.gegner.splice(i, 1); }); S.render(); return;
      }
      case 'mut-toggle': {
        if (!entry || !(MUTATION_LISTS as readonly string[]).includes(t)) return;
        audio.play('tap', 0.55, 1.0); mutateStation(entry.id, (c) => { const i = c.mutationen.indexOf(t as PartId); if (i >= 0) c.mutationen.splice(i, 1); else c.mutationen.push(t as PartId); }); S.render(); return;
      }
      case 'art-toggle': {
        if (!entry || !(ALLE_ARTEFAKTE as readonly string[]).includes(t)) return;
        audio.play('tap', 0.55, 1.0); mutateStation(entry.id, (c) => { const a = t as ArtefactId; const i = c.artefakte.indexOf(a); if (i >= 0) c.artefakte.splice(i, 1); else c.artefakte.push(a); }); S.render(); return;
      }
      default:
        break;
    }
  };

  const domFocus = (sel: string) => { try { root.querySelector<HTMLElement>(sel)?.focus?.({ preventScroll: true }); } catch { /* egal */ } };

  const answer = (key: string) => {
    if (key === 'discard') {
      saved = clone(stationenGm()); draft = clone(saved); pendingName = null; renameTarget = null; renameWert = ''; waveOpen.clear();
      if (ansicht.art === 'editor' && !draft.stationen[ansicht.id]) ansicht = { art: 'overview' };
      audio.play('tap', 0.6, 0.9); S.say('Entwurf verworfen – die gespeicherten Werte bleiben unverändert.', 'good'); return;
    }
    if (key === 'reset-all') {
      resetAllDraft(); ansicht = { art: 'overview' };
      audio.play('reveal', 0.5, 0.9); S.say('Alle Stationen sind im Entwurf wieder auf Werk. Der Spielerfortschritt bleibt erhalten; erst in der Vorschau übernehmen.', 'good'); return;
    }
    if (key.startsWith('reset-planet:')) {
      const planet = key.slice('reset-planet:'.length);
      if (resetPlanetDraft(planet)) { audio.play('reveal', 0.5, 0.9); S.say(`${planetName(planet)} ist im Entwurf wieder auf Werk. Der Spielerfortschritt bleibt erhalten.`, 'good'); }
      return;
    }
    if (key === 'reset-station') {
      const e = aktEntry(); if (!e) return;
      resetStationDraft(e.id); audio.play('reveal', 0.5, 0.9);
      S.say('Die Station ist im Entwurf wieder auf Werk. Der Spielerfortschritt bleibt erhalten.', 'good'); return;
    }
    if (key.startsWith('del-station:')) {
      const id = key.slice('del-station:'.length); const name = draft.stationen[id]?.config.name ?? id;
      if (removeStationDraft(id)) {
        if (ansicht.art === 'editor' && ansicht.id === id) ansicht = { art: 'overview' };
        audio.play('tap', 0.5, 0.85); S.say(`Station „${name}“ wurde aus dem Entwurf entfernt – erst in der Vorschau übernehmen.`, 'good');
      }
      return;
    }
    if (key.startsWith('del-planet:')) {
      const id = key.slice('del-planet:'.length); const name = draft.planeten.find((p) => p.id === id)?.name ?? id;
      if (removePlanetDraft(id)) {
        const e = aktEntry(); if (ansicht.art === 'editor' && (!e || e.planet === id)) ansicht = { art: 'overview' };
        audio.play('tap', 0.5, 0.85); S.say(`Planet „${name}“ wurde aus dem Entwurf entfernt – erst in der Vorschau übernehmen.`, 'good');
      }
      return;
    }
  };

  const input = (el: HTMLInputElement | HTMLTextAreaElement) => {
    const key = el.dataset.text;
    if (key === 'name' && ansicht.art === 'editor') pendingName = { id: ansicht.id, value: el.value };
    else if (key === 'rename') renameWert = el.value;
    else if (key === 'new-planet') newPlanetName = el.value;
  };
  const changed = (el: HTMLInputElement | HTMLTextAreaElement) => {
    const key = el.dataset.text;
    if (key === 'name' && ansicht.art === 'editor') {
      const id = ansicht.id, val = el.value; pendingName = null;
      mutateStation(id, (c) => { c.name = val; });
      const now = draft.stationen[id]?.config.name ?? val;
      if (el.value !== now) el.value = now;
      S.render();
    } else if (key === 'rename') {
      renameWert = el.value; commitRename(); S.render();
    } else if (key === 'new-planet') {
      newPlanetName = el.value;
    }
  };

  S = seite(root, d, {
    colour: '#7affd8',
    icon: ICON.target(),
    title: 'Stationen',
    lead: 'Planeten und Stationen sortieren, bearbeiten, vor dem Speichern prüfen und sicher übernehmen – Werk bleibt erhalten, Änderungen gelten ab dem nächsten Lauf.',
    line: 'Game Master · Stationen',
  }, {
    draw() {
      if (ansicht.art === 'preview') return previewHtml();
      if (ansicht.art === 'editor') {
        const e = draft.stationen[ansicht.id];
        if (e) return editorsHtml(e);
        ansicht = { art: 'overview' };
      }
      return overviewHtml();
    },
    tools: toolsHtml,
    act,
    answer,
    wert,
    setze,
    input,
    change: changed,
    escape() {
      if (ansicht.art === 'preview') { ansicht = ansicht.zurueck.art === 'overview' ? { art: 'overview' } : { art: 'editor', id: ansicht.zurueck.id }; return true; }
      if (ansicht.art === 'editor') { commitName(); ansicht = { art: 'overview' }; return true; }
      if (renameTarget) { renameTarget = null; renameWert = ''; return true; }
      return false;
    },
    closing() { /* Entwurf wird beim Schließen verworfen; nur „Übernehmen“ speichert */ },
  });
  // Globus-Position im Entwurf: Marker ziehen → Breite/Länge; übernommen wird wie alles erst mit „Änderungen übernehmen“
  let gdrag: { id: string; el: HTMLElement; disc: HTMLElement } | null = null;
  const gWin = (root.ownerDocument as Document | undefined)?.defaultView ?? (typeof window !== 'undefined' ? window : null);
  const gPos = (ev: PointerEvent, disc: HTMLElement) => {
    const r = disc.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (ev.clientX - r.left) / Math.max(1, r.width)));
    const ny = Math.max(0.02, Math.min(0.98, (ev.clientY - r.top) / Math.max(1, r.height)));
    return { lon: Math.round((nx - 0.5) * 360 * 10) / 10, lat: Math.round((0.5 - ny) * 180 * 10) / 10, nx, ny };
  };
  const gMove = (ev: PointerEvent) => {
    if (!gdrag) return;
    const at = gPos(ev, gdrag.disc), entry = draft.stationen[gdrag.id]; if (!entry) return;
    mutateStation(gdrag.id, (c) => { c.lat = at.lat; c.lon = at.lon; });
    gdrag.el.style.left = (at.nx * 100).toFixed(2) + '%'; gdrag.el.style.top = (at.ny * 100).toFixed(2) + '%';
    gdrag.el.dataset.lat = String(at.lat); gdrag.el.dataset.lon = String(at.lon);
    gdrag.el.title = `${entry.config.name} · Breite ${at.lat.toFixed(1)}° · Länge ${at.lon.toFixed(1)}°`;
  };
  const gUp = () => { if (gdrag) { gdrag = null; audio.play('tap', 0.55, 0.95); S.render(); } };
  const gDown = (ev: PointerEvent) => {
    const el = (ev.target as Element | null)?.closest?.<HTMLElement>('[data-gm-gpin]');
    const disc = el?.closest<HTMLElement>('[data-gm-globe]');
    if (!el || !disc || !root.contains(el)) return;
    ev.preventDefault?.();
    try { el.setPointerCapture?.(ev.pointerId); } catch { /* kein Capture nötig */ }
    gdrag = { id: el.dataset.gmGpin ?? '', el, disc };
    audio.play('tap', 0.45, 1.1); gMove(ev);
  };
  if (root.addEventListener) {
    root.addEventListener('pointerdown', gDown as EventListener);
    gWin?.addEventListener('pointermove', gMove as EventListener);
    gWin?.addEventListener('pointerup', gUp);
    gWin?.addEventListener('pointercancel', gUp);
  }
  // Fassung 64: GM-Regler für Zoom, Drehtempo, Markergröße und Route speichern sofort (eigenes Speicherfach `ab.globus.v1`)
  const gSetIn = (ev: Event) => {
    const el = ev.target as HTMLInputElement | null, k = el?.dataset?.gse;
    if (!el || !k) return;
    if (k === 'route') setGlobusEinstellungen({ route: el.checked });
    else if (k === 'zoom' || k === 'rotation' || k === 'marker') {
      const v = Number(el.value); if (!Number.isFinite(v)) return;
      setGlobusEinstellungen({ [k]: v } as never);
    } else return;
    const out = root.querySelector<HTMLElement>(`[data-gse-out="${k}"]`);
    if (out) out.textContent = (k === 'route' ? '' : Number(el.value).toFixed(2).replace('.', ',') + '×');
    audio.play('tap', 0.4, 1.1);
  };
  root.addEventListener?.('input', gSetIn);
  root.addEventListener?.('change', gSetIn);
  const stopListen = onStationenGm(() => {
    if (own || S.stopped) return;
    if (dirty()) return; // eigener Entwurf bleibt erhalten; gespeicherte Werte werden nicht still überschrieben
    saved = clone(stationenGm()); draft = clone(saved);
    if (ansicht.art === 'editor' && !draft.stationen[ansicht.id]) ansicht = { art: 'overview' };
    S.render();
  });
  return () => {
    S.stop(); stopListen();
    if (root.removeEventListener) {
      root.removeEventListener('pointerdown', gDown as EventListener);
      root.removeEventListener('input', gSetIn);
      root.removeEventListener('change', gSetIn);
      gWin?.removeEventListener('pointermove', gMove as EventListener);
      gWin?.removeEventListener('pointerup', gUp);
      gWin?.removeEventListener('pointercancel', gUp);
    }
  };
}
