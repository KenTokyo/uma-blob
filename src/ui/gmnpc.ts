/** Auftrag 006 Schritt 3: GM-Seite „NPCs“ – NPC-Katalog und Begegnungs-Editor (Glas-/Terminal-Look wie Stationen).
 *
 * Zwei Reiter, gemeinsamer Entwurf wie in Schritt 2:
 *  - **NPC-Katalog:** zentrale NPCs mit fester Funktion (`haendler`, `artefakt`, `blob`), Name, Beschreibung, Dialog und eigenen
 *    Werten. Händler/Artefaktsammler pflegen Sortiment, Preise (DNA/Kristalle/Sterne) und Warennutzen (Heilung im Lauf, Artefakt,
 *    DNA-/Kristall-Gutschein); Blobs pflegen Belohnung (DNA/Kristalle/Sterne), Freischaltung (Planet/Mod/Mutation/Archiv) und
 *    „einmalig“. Anlegen, Kopieren, Bearbeiten, Nutzenanzeige und Entfernen mit Bestätigung (betroffene Begegnungen werden genannt).
 *  - **Begegnungen:** anlegen, bearbeiten, kopieren, entfernen; NPC-Auswahl (mehrere Stationen per Auswahl zuweisbar, ohne den NPC
 *    oder andere Einsätze zu ändern), Planet + Station, Zeitpunkt (`vorKampf`/`nachSieg`/`station`), Chance 0–100 % (ungültige
 *    Eingaben bleiben im Entwurf und werden in der Vorschau gewarnt), Häufigkeit (`besuch`/`run`/`spielstand`), optionale
 *    Voraussetzung (Planet/Boss abgeschlossen, Mod/Mutation/Archiv bekannt) und optionaler Dialogtext nur für diesen Einsatz.
 *  - **Vorschau & Übernehmen:** zeigt die aktive Stationsfolge je Planet samt angehängten NPC-Begegnungen (Zeitpunkt, Chance,
 *    Häufigkeit, Voraussetzung, Dialog) und Warnungen (`kein Endboss`, `ungültige Chance`, `unerreichbare Station`, Begegnung an
 *    deaktivierter Station). „Abbrechen“/„Entwurf verwerfen“ speichert nichts; erst „Änderungen übernehmen“ ruft
 *    `speichereStationenGm` (getrennt vom Spielerfortschritt). */
import { ARTEFACTS, PARTS, type ArtefactId, type PartId } from '../game/data.ts';
import { MODS } from '../game/aliens.ts';
import { KREATUR_IDS, MUTATION_IDS } from '../game/archiv.ts';
import {
  NPC_HAEUFIGKEITEN, NPC_HAEUFIGKEIT_NAMEN, NPC_FUNKTION_NAMEN, NPC_LIMITS, NPC_VORAUSSETZUNGEN,
  NPC_WAEHRUNGEN, NPC_WAEHRUNG_NAMEN, NPC_ZEITPUNKTE, NPC_ZEITPUNKT_NAMEN, NPC_WAREN_ART_NAMEN,
  sanitizeNpc, sanitizeNpcBelohnung, sanitizeNpcFreischaltung, sanitizeNpcVoraussetzung, voraussetzungText,
  type NpcBegegnung, type NpcBelohnung, type NpcDef, type NpcFreischaltung, type NpcFreischaltungArt, type NpcFunktion,
  type NpcHaeufigkeit, type NpcVoraussetzung, type NpcVoraussetzungArt, type NpcWare, type NpcWareArt, type NpcWaehrung, type NpcZeitpunkt,
} from '../game/npcs.ts';
import {
  STANDARD_BEGEGNUNGEN, STANDARD_NPCS, istWerkGm, onStationenGm, speichereStationenGm, stationenGm, vorschauGm,
  type GmWelt, type PlanetEintrag, type StationEintrag,
} from '../game/stationen.ts';
import { PLANETS } from './lobbydata.ts';
import { check, esc, liste, regler, seite, state, textField, type AuswahlEintrag, type ReglerWert, type Seite } from './gmseite.ts';
import { ICON } from './icons.ts';
import type { GmDeps } from './gm.ts';
import './gmnpc.css';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const deepEqual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const cleanText = (raw: unknown, max: number, def: string): string => {
  const s = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return s || def;
};
const intText = (raw: unknown, lo: number, hi: number, def: number): number => {
  const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').replace(',', '.'));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : def;
};
const chanceRaw = (raw: string): number | string => {
  const t = raw.trim().replace(',', '.');
  if (/^[-+]?\d+(?:\.\d+)?$/.test(t)) return Number(t);
  return raw;
};
const ART_OPTIONEN: readonly AuswahlEintrag[] = ['sterne', 'glut', 'zeit'].map((a) => ({
  v: a, name: ARTEFACTS[a as ArtefactId].name, text: ARTEFACTS[a as ArtefactId].text, farbe: ARTEFACTS[a as ArtefactId].colour,
}));
const WAERUNG_OPTIONEN: readonly AuswahlEintrag[] = NPC_WAEHRUNGEN.map((w) => ({ v: w, name: NPC_WAEHRUNG_NAMEN[w], text: '' }));
const ZEIT_OPTIONEN: readonly AuswahlEintrag[] = NPC_ZEITPUNKTE.map((z) => ({ v: z, name: NPC_ZEITPUNKT_NAMEN[z], text: z === 'station' ? 'eigene NPC-Station' : z === 'vorKampf' ? 'vor dem Kampf' : 'nach dem Sieg' }));
const HAEUFIG_OPTIONEN: readonly AuswahlEintrag[] = NPC_HAEUFIGKEITEN.map((h) => ({ v: h, name: NPC_HAEUFIGKEIT_NAMEN[h], text: '' }));
const VOR_OPTIONEN: readonly AuswahlEintrag[] = [
  { v: 'keine', name: 'Keine Voraussetzung', text: 'immer möglich' },
  { v: 'planetAbgeschlossen', name: 'Planet abgeschlossen', text: 'Boss des Planeten besiegt' },
  { v: 'bossBesiegt', name: 'Boss besiegt', text: 'Boss des Planeten besiegt' },
  { v: 'modFrei', name: 'Mod frei', text: 'Mutation für Gegner freigeschaltet' },
  { v: 'mutationBekannt', name: 'Mutation bekannt', text: 'im Archiv bekannt oder im Lauf' },
  { v: 'archivBekannt', name: 'Archiv-Eintrag bekannt', text: 'Kreatur oder Mutation im Archiv' },
];
const FREI_OPTIONEN: readonly AuswahlEintrag[] = [
  { v: 'keine', name: 'Keine Freischaltung', text: '' },
  { v: 'planet', name: 'Planet freischalten', text: 'über vorhandene Freischaltung' },
  { v: 'mod', name: 'Mutation (Gegner-Mod) freischalten', text: 'über vorhandene Freischaltung' },
  { v: 'mutation', name: 'Spieler-Mutation freischalten', text: 'für Start/Archiv gemerkt' },
  { v: 'archiv', name: 'Archiv-Eintrag freischalten', text: 'Kreatur oder Mutation ins Archiv' },
];
const WarenArtOptionen = (f: NpcFunktion): readonly AuswahlEintrag[] => f === 'artefakt'
  ? [{ v: 'artefakt', name: NPC_WAREN_ART_NAMEN.artefakt, text: 'Artefakt' }]
  : (['heilung', 'dna', 'kristalle'] as NpcWareArt[]).map((a) => ({ v: a, name: NPC_WAREN_ART_NAMEN[a], text: '' }));

type Ansicht = { art: 'list' } | { art: 'npc'; id: string } | { art: 'enc'; id: string } | { art: 'preview'; zurueck: { art: 'list' } | { art: 'npc'; id: string } | { art: 'enc'; id: string } };

/** Baut die GM-Seite „NPCs“ in `root` und gibt zurück, was alles beendet. */
export function mountGmNpc(root: HTMLElement, d: GmDeps): () => void {
  const { audio } = d;
  let saved: GmWelt = clone(stationenGm());
  let draft: GmWelt = clone(saved);
  let S = null as unknown as Seite;
  let own = false;
  let tab: 'katalog' | 'begegnungen' = 'katalog';
  let ansicht: Ansicht = { art: 'list' };

  const dirty = (): boolean => !deepEqual(draft, saved);
  const stateFac = (): boolean => !dirty() && istWerkGm(draft);
  const stateText = (): string => (dirty() ? 'Geändert – noch nicht übernommen' : 'Geändert – gilt ab dem nächsten Lauf');
  const npcById = (id: string): NpcDef | undefined => draft.npcs.find((n) => n.id === id);
  const encById = (id: string): NpcBegegnung | undefined => draft.begegnungen.find((b) => b.id === id);
  const planetOf = (id: string): PlanetEintrag | undefined => draft.planeten.find((p) => p.id === id);
  const planetName = (id: string): string => planetOf(id)?.name ?? id;
  const stationOf = (id: string): StationEintrag | undefined => draft.stationen[id];
  const stationLabel = (id: string): string => {
    const e = stationOf(id); if (!e) return `${id} (fehlt)`;
    const p = planetOf(e.planet); const active = p ? p.stationen.filter((x) => draft.stationen[x]?.aktiv) : [];
    const idx = active.indexOf(id);
    return `${idx >= 0 ? `Station ${idx + 1}/${active.length}` : 'deaktiviert'} · ${e.config.name}`;
  };
  const usesOf = (npcId: string): NpcBegegnung[] => draft.begegnungen.filter((b) => b.npcId === npcId);
  const encStationName = (b: NpcBegegnung): string => `${planetName(b.planet)} · ${stationLabel(b.stationId)}`;

  // ------------------------------------------------------------ Entwurf: NPC-Katalog
  const npcDirty = (n: NpcDef): boolean => {
    const orig = STANDARD_NPCS.find((x) => x.id === n.id);
    return !orig || !deepEqual(n, orig);
  };
  const mutateNpc = (id: string, fn: (n: NpcDef) => void): boolean => {
    const i = draft.npcs.findIndex((n) => n.id === id); if (i < 0) return false;
    const old = clone(draft.npcs[i]); const next = clone(old);
    fn(next);
    // Funktion bleibt fest; ID stabil; Grenzen/Texte werden bereinigt
    const clean = sanitizeNpc({ ...next, id, funktion: old.funktion }, old);
    draft.npcs[i] = clean;
    return true;
  };
  const addNpcDraft = (funktion: NpcFunktion): string => {
    const used = new Set(draft.npcs.map((n) => n.id)); let nr = 1; while (used.has(`npc-${nr}`)) nr++;
    const id = `npc-${nr}`;
    const tmpl = STANDARD_NPCS.find((n) => n.funktion === funktion) ?? STANDARD_NPCS[0];
    const n = clone(tmpl); n.id = id;
    n.name = funktion === 'haendler' ? 'Neuer Händler' : funktion === 'artefakt' ? 'Neuer Artefaktsammler' : 'Neue Blob-Begegnung';
    if (funktion === 'blob') n.dialog = 'Hallo! Ich habe etwas für dich.';
    draft.npcs.push(sanitizeNpc(n, n));
    return id;
  };
  const duplicateNpcDraft = (id: string): string | null => {
    const src = npcById(id); if (!src) return null;
    const used = new Set(draft.npcs.map((n) => n.id)); let nr = 1; while (used.has(`npc-${nr}`)) nr++;
    const nid = `npc-${nr}`; const copy = clone(src); copy.id = nid; copy.name = cleanText(`${src.name} (Kopie)`, NPC_LIMITS.name, src.name);
    draft.npcs.push(copy); return nid;
  };
  const removeNpcDraft = (id: string): boolean => {
    if (!npcById(id)) return false;
    draft.npcs = draft.npcs.filter((n) => n.id !== id);
    draft.begegnungen = draft.begegnungen.filter((b) => b.npcId !== id);
    return true;
  };
  const wareById = (npc: NpcDef, wareId: string): NpcWare | undefined => npc.sortiment.find((w) => w.id === wareId);
  const addWareDraft = (npcId: string): boolean => {
    return mutateNpc(npcId, (n) => {
      const used = new Set(n.sortiment.map((w) => w.id)); let nr = 1; while (used.has(`ware-${nr}`)) nr++;
      const id = `ware-${nr}`;
      if (n.funktion === 'artefakt') {
        const have = new Set(n.sortiment.map((w) => w.art === 'artefakt' ? String(w.wert) : ''));
        const pick = (['sterne', 'glut', 'zeit'] as ArtefactId[]).find((a) => !have.has(a)) ?? 'sterne';
        n.sortiment.push({ id, name: ARTEFACTS[pick].name, text: ARTEFACTS[pick].text, art: 'artefakt', wert: pick, preis: 25, waehrung: 'dna' });
      } else if (n.sortiment.length === 0) {
        n.sortiment.push({ id, name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto.', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' });
      } else {
        n.sortiment.push({ id, name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' });
      }
    });
  };
  const removeWareDraft = (npcId: string, wareId: string): boolean => mutateNpc(npcId, (n) => { n.sortiment = n.sortiment.filter((w) => w.id !== wareId); });
  const mutateWare = (npcId: string, wareId: string, fn: (w: NpcWare) => void): boolean =>
    mutateNpc(npcId, (n) => { const w = n.sortiment.find((x) => x.id === wareId); if (w) fn(w); });

  // ------------------------------------------------------------ Entwurf: Begegnungen
  const encDirty = (b: NpcBegegnung): boolean => {
    const orig = STANDARD_BEGEGNUNGEN.find((x) => x.id === b.id);
    return !orig || !deepEqual(b, orig);
  };
  const mutateEnc = (id: string, fn: (b: NpcBegegnung) => void): boolean => {
    const i = draft.begegnungen.findIndex((b) => b.id === id); if (i < 0) return false;
    const next = clone(draft.begegnungen[i]);
    fn(next);
    // Chance bleibt im Entwurf roh (auch 150 oder Text) für die Vorschau-Warnung; andere Felder sicher halten
    draft.begegnungen[i] = next; return true;
  };
  const addEncDraft = (): string => {
    const npc = draft.npcs[0]; const p = draft.planeten.find((x) => x.aktiv) ?? draft.planeten[0];
    const active = p ? p.stationen.filter((id) => stationOf(id)?.aktiv) : [];
    const stationId = active[0] ?? p?.stationen[0] ?? 'moosmond-1';
    const station = stationOf(stationId); const isNpcStation = station?.config.typ === 'npc';
    const stationPlanet = station?.planet ?? p?.id ?? 'moosmond';
    const used = new Set(draft.begegnungen.map((b) => b.id)); let nr = 1; while (used.has(`${stationId}-${nr}`)) nr++;
    const id = `${stationId}-${nr}`;
    draft.begegnungen.push({
      id, npcId: npc?.id ?? '', planet: stationPlanet, stationId, zeitpunkt: isNpcStation ? 'station' : 'vorKampf',
      chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' },
    });
    return id;
  };
  const duplicateEncDraft = (id: string): string | null => {
    const src = encById(id); if (!src) return null;
    const used = new Set(draft.begegnungen.map((b) => b.id)); let nr = 1; while (used.has(`${src.stationId}-${nr}`)) nr++;
    const nid = `${src.stationId}-${nr}`; draft.begegnungen.push({ ...clone(src), id: nid }); return nid;
  };
  const removeEncDraft = (id: string): boolean => {
    const before = draft.begegnungen.length; draft.begegnungen = draft.begegnungen.filter((b) => b.id !== id); return draft.begegnungen.length !== before;
  };
  const resetNpcDraft = (): void => {
    draft.npcs = clone([...STANDARD_NPCS]);
    draft.begegnungen = clone([...STANDARD_BEGEGNUNGEN]);
    ansicht = { art: 'list' };
  };

  // ------------------------------------------------------------ Bestätigungen (Löschen/Verwerfen/Reset) mit Verknüpfungen
  const encInfoLine = (b: NpcBegegnung): string => {
    const n = npcById(b.npcId)?.name ?? b.npcId;
    return `${n} · ${encStationName(b)} · ${NPC_ZEITPUNKT_NAMEN[b.zeitpunkt]} · Chance ${String(b.chance)} % · ${NPC_HAEUFIGKEIT_NAMEN[b.haeufigkeit]} · Kennung ${b.id}`;
  };
  const confirmHtml = (): string => {
    const key = S?.confirm; if (!key) return '';
    if (key.startsWith('del-npc:')) {
      const id = key.slice('del-npc:'.length), n = npcById(id); if (!n) return '';
      const uses = usesOf(id);
      const list = uses.length ? `<li><b>${uses.length} Einsatz/Einsätze (werden mit entfernt):</b><ul>${uses.map((b) => `<li>${esc(encInfoLine(b))}</li>`).join('')}</ul></li>` : '<li>Kein Einsatz verwendet diesen NPC.</li>';
      return S.ask(key, `<b>NPC „${esc(n.name)}“ (${esc(id)}) dauerhaft löschen?</b><ul class="gmnp-del-list"><li>Funktion: ${esc(NPC_FUNKTION_NAMEN[n.funktion])} (fest)</li>${list}<li>Andere NPCs und deren Einsätze bleiben erhalten.</li></ul><small>Erst mit „Änderungen übernehmen“ in der Vorschau wird der Entwurf gespeichert.</small>`, 'Ja, NPC löschen');
    }
    if (key.startsWith('del-enc:')) {
      const id = key.slice('del-enc:'.length), b = encById(id); if (!b) return '';
      const n = npcById(b.npcId);
      return S.ask(key, `<b>Begegnung „${esc(id)}“ entfernen?</b><ul class="gmnp-del-list"><li>${esc(encInfoLine(b))}</li><li>NPC <b>${esc(n?.name ?? b.npcId)}</b> bleibt im Katalog erhalten; andere Einsätze dieses NPCs bleiben unverändert.</li></ul><small>Erst mit „Änderungen übernehmen“ in der Vorschau wird der Entwurf gespeichert.</small>`, 'Ja, Begegnung entfernen');
    }
    if (key === 'discard') return S.ask(key, 'Entwurf verwerfen? Die gespeicherten GM-Werte und der Spielerfortschritt bleiben unverändert.', 'Ja, Entwurf verwerfen');
    if (key === 'reset-npcs') return S.ask(key, 'NPC-Katalog und Begegnungen auf die Werkseinstellung zurücksetzen? Der Spielerfortschritt bleibt erhalten; gespeichert wird erst über die Vorschau.', 'Ja, NPCs zurücksetzen');
    return '';
  };

  // ------------------------------------------------------------ Markup: NPC-Katalog
  const npcCard = (n: NpcDef): string => {
    const uses = usesOf(n.id).length;
    const extra = n.funktion === 'blob'
      ? [n.belohnung.dna ? `+${n.belohnung.dna} DNA` : '', n.belohnung.kristalle ? `+${n.belohnung.kristalle} Kristalle` : '', n.belohnung.sterne ? `+${n.belohnung.sterne} Sterne` : '', n.freischaltung.art !== 'keine' ? n.freischaltung.text || `Freischaltung: ${n.freischaltung.art} ${n.freischaltung.id}` : ''].filter(Boolean).join(' · ') || 'keine Belohnung'
      : `${n.sortiment.length} Ware${n.sortiment.length === 1 ? '' : 'n'}${n.sortiment.length ? ` · ab ${Math.min(...n.sortiment.map((w) => w.preis))} ${NPC_WAEHRUNG_NAMEN[n.sortiment.reduce((best, w) => (w.preis < best.preis ? w : best)).waehrung]}` : ''}`;
    return `<article class="gb-card gmnp-card gmnp-npc" data-npc-id="${esc(n.id)}" data-funktion="${esc(n.funktion)}" data-tone="${n.funktion === 'haendler' ? '#ffd35a' : n.funktion === 'artefakt' ? '#c89aff' : '#ff8ac8'}">
      <button type="button" class="gmnp-open" data-act="npc-open" data-v="${esc(n.id)}" aria-label="NPC ${esc(n.name)} bearbeiten">
        <span class="gmnp-shead"><span class="gmnp-tag">${esc(NPC_FUNKTION_NAMEN[n.funktion])}</span><small>${esc(n.id)}</small></span>
        <b class="gmnp-name">${esc(n.name)}</b>
        <small class="gmnp-meta">${esc(n.dialog)}</small>
        <span class="gmnp-tags"><i>${esc(extra)}</i><i>${n.einmalig ? 'einmalig' : 'wiederholbar'}</i><i>${uses} Einsatz${uses === 1 ? '' : 'e'}</i><i>${npcDirty(n) ? 'geändert' : 'Werk'}</i></span>
      </button>
      <div class="gmnp-cardacts">
        <button type="button" class="gb-btn gmnp-mini" data-act="npc-duplicate" data-v="${esc(n.id)}">Kopieren</button>
        <button type="button" class="gb-btn gmnp-mini gmnp-danger" data-act="ask" data-v="del-npc:${esc(n.id)}" aria-label="NPC ${esc(n.name)} entfernen">Entfernen</button>
      </div>
    </article>`;
  };
  const npcListHtml = (): string => `${confirmHtml()}
    <p class="gb-lead">Zentraler NPC-Katalog: Figuren mit fester Funktion einmal anlegen und mehreren Stationen zuweisen. Dialog, Sortiment, Preise, Belohnung und Freischaltung gelten für alle Einsätze; jede Änderung bleibt Entwurf bis zur Vorschau.</p>
    <section class="gb-card gmnp-addbox"><h4>NPC anlegen</h4><p class="gb-hint">Ein neuer NPC startet mit den Werkwerten seiner Funktion; die Funktion bleibt fest.</p>
      <div class="gmnp-addrow">
        <button type="button" class="gb-btn gb-add" data-act="npc-add" data-t="haendler">+ Händler</button>
        <button type="button" class="gb-btn gb-add" data-act="npc-add" data-t="artefakt">+ Artefaktsammler</button>
        <button type="button" class="gb-btn gb-add" data-act="npc-add" data-t="blob">+ Blob-Begegnung</button>
      </div>
    </section>
    <div class="gmnp-grid">${draft.npcs.map(npcCard).join('') || '<p class="gmnp-empty">Keine NPCs im Katalog. Lege oben einen Händler, Artefaktsammler oder eine Blob-Begegnung an.</p>'}</div>`;

  const wareRowHtml = (n: NpcDef, w: NpcWare, i: number): string => {
    const wert = w.art === 'heilung'
      ? regler(`ware-heilung:${i}`, { v: Number(w.wert), lo: 1, hi: 100, s: 5, fein: 1, einheit: '%' }, { label: 'Heilung', sub: 'Prozent des Lebens' })
      : w.art === 'artefakt'
        ? `<div class="gb-num"><span>Artefakt</span>${liste('ware-artefakt', String(i), String(w.wert), ART_OPTIONEN, 'Artefakt')}</div>`
        : textField(`ware-wert:${i}`, String(w.wert), w.art === 'dna' ? 'DNA-Menge' : 'Kristall-Menge', 5, '1', 'numeric');
    return `<article class="gb-item gmnp-ware" data-ware-index="${i}" data-ware-id="${esc(w.id)}">
      <div class="gmnp-foe-head"><b>Ware ${i + 1} · ${esc(NPC_WAREN_ART_NAMEN[w.art])}</b><button type="button" class="gb-btn gmnp-del" data-act="ware-del" data-v="${esc(w.id)}">Entfernen</button></div>
      ${textField(`ware-name:${i}`, w.name, 'Name der Ware', NPC_LIMITS.wareName, 'z. B. Frischer Schleim')}
      ${textField(`ware-text:${i}`, w.text, 'Beschreibung', NPC_LIMITS.wareText, 'Was die Ware tut')}
      <div class="gmnp-fieldrow">
        <div class="gb-num"><span>Art</span>${liste('ware-art', String(i), w.art, WarenArtOptionen(n.funktion), 'Warenart')}</div>
        ${wert}
      </div>
      <div class="gmnp-fieldrow">
        ${textField(`ware-preis:${i}`, String(w.preis), 'Preis', 5, '0', 'numeric')}
        <div class="gb-num"><span>Währung</span>${liste('ware-waehrung', String(i), w.waehrung, WAERUNG_OPTIONEN, 'Währung')}</div>
      </div>
    </article>`;
  };
  const vorIdOptions = (art: NpcVoraussetzungArt): readonly AuswahlEintrag[] => {
    if (art === 'planetAbgeschlossen' || art === 'bossBesiegt') return draft.planeten.map((p) => ({ v: p.id, name: p.name, text: `Planet ${p.id}` }));
    if (art === 'modFrei') return MODS.map((m) => ({ v: m.id, name: m.name, text: m.text }));
    if (art === 'mutationBekannt') return MUTATION_IDS.map((m: PartId) => ({ v: m, name: PARTS[m].name, text: PARTS[m].intro.slice(0, 80) }));
    if (art === 'archivBekannt') return [...KREATUR_IDS.map((k) => ({ v: k, name: k, text: 'Kreatur' })), ...MUTATION_IDS.map((m: PartId) => ({ v: m, name: PARTS[m].name, text: 'Mutation' }))];
    return [];
  };
  const freiIdOptions = (art: NpcFreischaltungArt): readonly AuswahlEintrag[] => {
    if (art === 'planet') return draft.planeten.map((p) => ({ v: p.id, name: p.name, text: `Planet ${p.id}` }));
    if (art === 'mod') return MODS.map((m) => ({ v: m.id, name: m.name, text: m.text }));
    if (art === 'mutation') return MUTATION_IDS.map((m: PartId) => ({ v: m, name: PARTS[m].name, text: 'Spieler-Mutation' }));
    if (art === 'archiv') return [...KREATUR_IDS.map((k) => ({ v: k, name: k, text: 'Kreatur' })), ...MUTATION_IDS.map((m: PartId) => ({ v: m, name: PARTS[m].name, text: 'Mutation' }))];
    return [];
  };
  const npcEditorHtml = (n: NpcDef): string => {
    const uses = usesOf(n.id);
    const funktion = NPC_FUNKTION_NAMEN[n.funktion];
    const sortiment = n.funktion === 'blob'
      ? '<p class="gb-hint">Blob-Begegnung: kein Verkauf; Dialog, Belohnung und Freischaltung werden unten eingestellt.</p>'
      : `<section class="gb-card gmnp-box"><h4>Sortiment <small>${n.sortiment.length} Ware${n.sortiment.length === 1 ? '' : 'n'}</small></h4>
          <p class="gb-hint">${n.funktion === 'haendler' ? 'Händler: Heilung wirkt im Lauf; DNA-/Kristall-Gutscheine wirken auch an NPC-Stationen. Kauf ist immer freiwillig.' : 'Artefaktsammler: Artefakte gegen Preis; im Lauf sofort, außerhalb für den nächsten Lauf gutgeschrieben.'}</p>
          ${n.sortiment.map((w, i) => wareRowHtml(n, w, i)).join('')}
          <button type="button" class="gb-btn gb-add gb-wide" data-act="ware-add">+ Ware hinzufügen</button>
        </section>`;
    const gift = `<section class="gb-card gmnp-box"><h4>Belohnung &amp; Freischaltung</h4>
      <p class="gb-hint">Einmalige Belohnung/Freischaltung wird beim Abholen gespeichert und beim Farmen nicht erneut vergeben; „Weiter“ im Dialog ist immer freiwillig.</p>
      <div class="gmnp-fieldrow">
        ${textField('bel-dna', String(n.belohnung.dna), 'DNA', 5, '0', 'numeric')}
        ${textField('bel-kristalle', String(n.belohnung.kristalle), 'Kristalle', 5, '0', 'numeric')}
        ${textField('bel-sterne', String(n.belohnung.sterne), 'Sterne', 5, '0', 'numeric')}
      </div>
      <div class="gmnp-fieldrow">
        <div class="gb-num"><span>Freischaltung</span>${liste('frei-art', 'frei', n.freischaltung.art, FREI_OPTIONEN, 'Art der Freischaltung')}</div>
        ${n.freischaltung.art !== 'keine' ? `<div class="gb-num"><span>Was</span>${liste('frei-id', 'frei', n.freischaltung.id, freiIdOptions(n.freischaltung.art), 'Freischaltung')}</div>` : ''}
      </div>
      ${n.freischaltung.art !== 'keine' ? textField('frei-text', n.freischaltung.text, 'Text der Freischaltung', NPC_LIMITS.text, 'z. B. Mutation freigeschaltet') : ''}
      <div class="gmnp-checkline">${check(n.einmalig, 'npc-once', 'once', 'Nur einmal je Spielstand/Run', 'Belohnung/Freischaltung wird gespeichert; Wiederholung gibt nichts erneut.')}</div>
    </section>`;
    return `${confirmHtml()}
      <div class="gmnp-backrow"><button type="button" class="gb-btn gmnp-back" data-act="tab-list">‹ NPC-Katalog</button><button type="button" class="gb-btn gmnp-mini gmnp-danger" data-act="ask" data-v="del-npc:${esc(n.id)}">NPC entfernen</button></div>
      <section class="gb-card gmnp-head"><div class="gmnp-head-ico">${ICON.heart()}</div><div class="gmnp-head-txt"><h2>${esc(n.name)}</h2><small>Kennung ${esc(n.id)} · Funktion fest: <b>${esc(funktion)}</b> · ${npcDirty(n) ? 'geändert' : 'Werk'}</small></div></section>
      <p class="gb-hint gmnp-lead">Änderungen bleiben Entwurf, bis du sie in der Vorschau übernimmst; gespeicherte Werte gelten im nächsten Dialog. Der Spielerfortschritt bleibt unberührt.</p>
      <section class="gb-card gmnp-box"><h4>Name, Dialog und Beschreibung</h4>
        ${textField('npc-name', n.name, 'Name', NPC_LIMITS.name, 'Name des NPC')}
        <label class="gb-field"><span>Dialogtext</span><textarea class="gb-input gmnp-area" rows="3" maxlength="${NPC_LIMITS.dialog}" data-text="npc-dialog" placeholder="Was der NPC sagt">${esc(n.dialog)}</textarea></label>
        <label class="gb-field"><span>Beschreibung (klein)</span><textarea class="gb-input gmnp-area gmnp-area-sm" rows="2" maxlength="${NPC_LIMITS.text}" data-text="npc-desc" placeholder="Kurzbeschreibung">${esc(n.beschreibung)}</textarea></label>
      </section>
      ${sortiment}${gift}
      <section class="gb-card gmnp-box gmnp-uses"><h4>Einsätze <small>${uses.length}</small></h4>
        ${uses.length ? `<ul class="gmnp-uselist">${uses.map((b) => `<li><b>${esc(b.id)}</b><span>${esc(encStationName(b))}</span><span>${esc(NPC_ZEITPUNKT_NAMEN[b.zeitpunkt])} · Chance ${esc(String(b.chance))} % · ${esc(NPC_HAEUFIGKEIT_NAMEN[b.haeufigkeit])}</span></li>`).join('')}</ul>` : '<p class="gb-hint">Noch keinem Ort zugewiesen. Im Reiter „Begegnungen“ kannst du eine Begegnung mit diesem NPC anlegen.</p>'}
      </section>`;
  };

  const npcListTabHtml = (): string => (ansicht.art === 'npc' ? (() => { const n = npcById(ansicht.id); if (n) return npcEditorHtml(n); ansicht = { art: 'list' }; return npcListHtml(); })() : npcListHtml());

  // ------------------------------------------------------------ Markup: Begegnungen
  const encCard = (b: NpcBegegnung): string => {
    const n = npcById(b.npcId), nrText = `${encStationName(b)}`;
    const chance = typeof b.chance === 'number' ? `${b.chance} %` : String(b.chance);
    return `<article class="gb-card gmnp-card gmnp-enc${encDirty(b) ? ' gmnp-mod' : ''}" data-enc-id="${esc(b.id)}" data-npc-id="${esc(b.npcId)}" data-planet="${esc(b.planet)}" data-station-id="${esc(b.stationId)}">
      <button type="button" class="gmnp-open" data-act="enc-open" data-v="${esc(b.id)}" aria-label="Begegnung ${esc(b.id)} bearbeiten">
        <span class="gmnp-shead"><span class="gmnp-tag">${esc(n ? NPC_FUNKTION_NAMEN[n.funktion] : 'NPC fehlt')}</span><small>${esc(b.id)}</small></span>
        <b class="gmnp-name">${esc(n?.name ?? b.npcId)}</b>
        <small class="gmnp-meta">${esc(nrText)}</small>
        <span class="gmnp-tags"><i>${esc(NPC_ZEITPUNKT_NAMEN[b.zeitpunkt])}</i><i>Chance ${esc(chance)}</i><i>${esc(NPC_HAEUFIGKEIT_NAMEN[b.haeufigkeit])}</i><i>${esc(voraussetzungText(b.voraussetzung))}</i><i>${encDirty(b) ? 'geändert' : 'Werk'}</i></span>
      </button>
      <div class="gmnp-cardacts">
        <button type="button" class="gb-btn gmnp-mini" data-act="enc-duplicate" data-v="${esc(b.id)}">Kopieren</button>
        <button type="button" class="gb-btn gmnp-mini gmnp-danger" data-act="ask" data-v="del-enc:${esc(b.id)}" aria-label="Begegnung ${esc(b.id)} entfernen">Entfernen</button>
      </div>
    </article>`;
  };
  const encListHtml = (): string => `${confirmHtml()}
    <p class="gb-lead">NPC-Begegnungen an Planeten und Stationen: Chance 0–100 %, Häufigkeit, optionale Voraussetzung und Zeitpunkt. Ein einzelnes Entfernen lässt den NPC und andere Einsätze unverändert; vor dem Speichern zeigt die Vorschau NPCs und Warnungen.</p>
    <div class="gmnp-addbox gmnp-addbox-row"><button type="button" class="gb-btn gb-add" data-act="enc-add">+ Begegnung hinzufügen</button><span class="gb-hint">Ein NPC kann mehreren Stationen zugewiesen werden.</span></div>
    <div class="gmnp-grid">${draft.begegnungen.map(encCard).join('') || '<p class="gmnp-empty">Keine Begegnungen angelegt.</p>'}</div>`;
  const stationOptionsFor = (planetId: string): readonly AuswahlEintrag[] => {
    const p = planetOf(planetId); if (!p) return [];
    const active = p.stationen.filter((id) => stationOf(id)?.aktiv); let ai = 0;
    const out: AuswahlEintrag[] = [];
    for (const id of p.stationen) {
      const s = stationOf(id); if (!s) continue;
      const an = s.aktiv ? ++ai : 0;
      out.push({ v: id, name: `${s.aktiv ? `Station ${an}/${active.length}` : 'deaktiviert'} · ${s.config.name}`, text: `${id} · ${s.aktiv ? '' : 'deaktiviert · '}${s.config.typ}` });
    }
    return out;
  };
  const planetOptions = (): readonly AuswahlEintrag[] => draft.planeten.map((p) => ({ v: p.id, name: p.name, text: `${p.id}${p.aktiv ? '' : ' · deaktiviert'}` }));
  const npcOptions = (): readonly AuswahlEintrag[] => draft.npcs.map((n) => ({ v: n.id, name: n.name, text: `${NPC_FUNKTION_NAMEN[n.funktion]} · ${n.id}` }));
  const chanceWarn = (raw: unknown): string => {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 100) return 'Ungültige Chance: bitte eine Zahl von 0 bis 100 eingeben (wird beim Übernehmen auf 0–100 bereinigt).';
    return '';
  };
  const encEditorHtml = (b: NpcBegegnung): string => {
    const n = npcById(b.npcId);
    const rawChance = b.chance as unknown;
    const cw = chanceWarn(rawChance);
    const stationOpts = stationOptionsFor(b.planet);
    const stationId = stationOpts.some((o) => o.v === b.stationId) ? b.stationId : (stationOpts[0]?.v ?? b.stationId);
    const art = b.voraussetzung.art, vorOpts = vorIdOptions(art);
    const vorId = vorOpts.some((o) => o.v === b.voraussetzung.id) ? b.voraussetzung.id : (vorOpts[0]?.v ?? b.voraussetzung.id);
    return `${confirmHtml()}
      <div class="gmnp-backrow"><button type="button" class="gb-btn gmnp-back" data-act="tab-list">‹ Begegnungen</button><button type="button" class="gb-btn gmnp-mini gmnp-danger" data-act="ask" data-v="del-enc:${esc(b.id)}">Begegnung entfernen</button></div>
      <section class="gb-card gmnp-head"><div class="gmnp-head-txt"><h2>Begegnung · ${esc(n?.name ?? b.npcId)}</h2><small>Kennung ${esc(b.id)} · ${encDirty(b) ? 'geändert' : 'Werk'}</small></div></section>
      <p class="gb-hint gmnp-lead">Jede Begegnung gehört zu einer Station. Chance wird einmal je passendem Besuch deterministisch ausgewürfelt; „Weiter“ ist im Dialog immer möglich.</p>
      <section class="gb-card gmnp-box"><h4>NPC und Ort</h4>
        <div class="gb-num"><span>NPC</span>${liste('enc-npc', 'enc', b.npcId, npcOptions(), 'NPC')}</div>
        <p class="gb-hint">${n ? `Wirksamer NPC: <b>${esc(n.name)}</b> (${esc(NPC_FUNKTION_NAMEN[n.funktion])}). Dialog, Sortiment, Preise, Belohnung und Freischaltung stellst du im NPC-Katalog ein.` : 'Kein NPC gewählt – bitte im NPC-Katalog einen anlegen.'}</p>
        <div class="gmnp-fieldrow">
          <div class="gb-num"><span>Planet</span>${liste('enc-planet', 'enc', b.planet, planetOptions(), 'Planet')}</div>
          <div class="gb-num"><span>Station</span>${liste('enc-station', 'enc', stationId, stationOpts, 'Station')}</div>
        </div>
        <p class="gb-hint">Aktueller Ort: <b>${esc(encStationName(b))}</b>${stationOf(b.stationId)?.aktiv === false ? ' – deaktiviert (Vorschau warnt).' : ''}</p>
      </section>
      <section class="gb-card gmnp-box"><h4>Zeitpunkt und Chance</h4>
        <div class="gb-num"><span>Zeitpunkt</span>${liste('enc-zeit', 'enc', b.zeitpunkt, ZEIT_OPTIONEN, 'Zeitpunkt')}</div>
        <p class="gb-hint">Vor dem Kampf: vor Stationskämpfen. Nach dem Sieg: nach gewonnenem Kampf. Eigene NPC-Station: reine NPC-Station ohne Kampf.</p>
        ${textField('enc-chance', String(rawChance ?? ''), 'Chance in Prozent (0–100)', 6, '0–100')}
        ${cw ? `<p class="gmnp-warnline" data-chance-warn>${esc(cw)}</p>` : '<p class="gb-hint" data-chance-hint>0 % = nie, 100 % = immer, dazwischen deterministisch je Besuch.</p>'}
        <div class="gb-num"><span>Häufigkeit</span>${liste('enc-haeufig', 'enc', b.haeufigkeit, HAEUFIG_OPTIONEN, 'Häufigkeit')}</div>
        <p class="gb-hint">Jeder Besuch: jede passende Gelegenheit. Einmal pro Run/Spielstand: höchstens ein Erscheinen; einmalige Belohnungen werden zusätzlich gespeichert.</p>
      </section>
      <section class="gb-card gmnp-box"><h4>Voraussetzung</h4>
        <p class="gb-hint">Ist die Voraussetzung nicht erfüllt, erscheint der NPC nicht und es gibt direkt „Weiter“.</p>
        <div class="gmnp-fieldrow">
          <div class="gb-num"><span>Art</span>${liste('enc-vor-art', 'vor', art, VOR_OPTIONEN, 'Voraussetzung')}</div>
          ${art !== 'keine' ? `<div class="gb-num"><span>Wofür</span>${liste('enc-vor-id', 'vor', vorId, vorOpts, 'Voraussetzung genauer')}</div>` : ''}
        </div>
        <p class="gb-hint">Aktiv: ${esc(voraussetzungText(b.voraussetzung))}</p>
      </section>
      <section class="gb-card gmnp-box"><h4>Dialog nur für diese Begegnung <small>optional</small></h4>
        <p class="gb-hint">Leer lassen = Dialog des NPC aus dem Katalog. Eigener Text überschreibt nur diesen Einsatz; der NPC und andere Einsätze bleiben unverändert.</p>
        <label class="gb-field"><span>Eigener Dialogtext (optional)</span><textarea class="gb-input gmnp-area" rows="2" maxlength="${NPC_LIMITS.dialog}" data-text="enc-dialog" placeholder="Leer = Dialog des NPC">${esc(b.dialog ?? '')}</textarea></label>
      </section>`;
  };
  const encListTabHtml = (): string => (ansicht.art === 'enc' ? (() => { const b = encById(ansicht.id); if (b) return encEditorHtml(b); ansicht = { art: 'list' }; return encListHtml(); })() : encListHtml());

  // ------------------------------------------------------------ Vorschau
  const previewHtml = (): string => {
    const v = vorschauGm(draft);
    const warn = v.warnungen;
    const planets = v.planeten.map((p) => {
      const stations = p.stationen.map((st) => {
        const encs = st.begegnungen.length
          ? `<ul class="gmnp-prev-encs">${st.begegnungen.map((b) => `<li class="gmnp-prev-enc" data-npc-preview-encounter="${esc(b.id)}" data-npc="${esc(b.npcId)}">
              <b>${esc(b.npcName)}</b><span>${esc(NPC_ZEITPUNKT_NAMEN[b.zeitpunkt] ?? b.zeitpunkt)}</span><span>Chance ${b.chance} %</span><span>${esc(NPC_HAEUFIGKEIT_NAMEN[b.haeufigkeit] ?? b.haeufigkeit)}</span><span>${esc(b.voraussetzungText)}</span><span>Weiter möglich</span>
              ${b.dialog ? `<span class="gmnp-prev-dialog">„${esc(b.dialog)}“</span>` : ''}
            </li>`).join('')}</ul>` : '';
        return `<article class="gb-item gmnp-prev-station${st.boss ? ' gmnp-prev-boss' : ''}" data-npc-preview-station="${esc(st.id)}" data-typ="${st.typ}">
          <div class="gmnp-prev-shead"><b>Station ${st.nr}/${st.anzahl} · ${esc(st.name)}</b>${st.boss ? '<i class="gmnp-boss-badge">Endboss</i>' : ''}</div>
          <small class="gmnp-prev-meta">${esc(stationTypText(st.typ))} · Kennung ${esc(st.id)}${st.geaendert ? ' · geändert' : ''}</small>${encs}
        </article>`;
      }).join('');
      return `<section class="gb-card gmnp-prev-planet" data-npc-preview-planet="${esc(p.id)}"><header class="gmnp-prev-phead"><h3>Planet ${p.nr} · ${esc(p.name)}</h3><small>${p.aktiv ? 'aktiv' : 'deaktiviert'} · ${p.stationen.length} aktive Station(en)</small></header><div class="gmnp-prev-list">${stations || '<p class="gmnp-empty">Keine aktiven Stationen – der Planet ist nicht erreichbar.</p>'}</div></section>`;
    }).join('');
    const warnHtml = warn.length
      ? `<ul class="gmnp-warn-list">${warn.map((w) => `<li class="gmnp-warn-item" data-npc-warn="${esc(w.code)}" data-schwer="${w.schwer}">${esc(w.text)}</li>`).join('')}</ul>`
      : '<p class="gmnp-warn-empty" data-npc-warnings-empty>Keine Warnungen. Alles bereit zum Übernehmen.</p>';
    return `${confirmHtml()}
      <p class="gb-lead">Vorschau der aktiven Stationsfolge je Planet mit NPC-Begegnungen (Zeitpunkt, Chance, Häufigkeit, Voraussetzung, Dialog) und Warnungen. „Abbrechen“ speichert nichts.</p>
      <section class="gb-card gmnp-box gmnp-warnbox" data-npc-warnings><h4>Warnungen <small>${warn.length}</small></h4>${warnHtml}</section>
      <div class="gmnp-prev-wrap">${planets || '<p class="gmnp-empty">Keine Planeten vorhanden.</p>'}</div>`;
  };
  const stationTypText = (typ: string): string => typ === 'boss' ? 'Bosskampf' : typ === 'npc' ? 'NPC-Begegnung' : 'Kampf';

  // ------------------------------------------------------------ Werkzeuge / Regler / Aktionen
  const toolsHtml = (): string => {
    if (ansicht.art === 'preview') {
      return `<h3>Vorschau</h3>${state(stateFac(), stateText())}
        <p class="gb-hint">„Änderungen übernehmen“ speichert den Entwurf dauerhaft (nur in diesem Browser), bereinigt Chancen auf 0–100 und gilt ab dem nächsten Dialog. Der Spielerfortschritt bleibt erhalten. „Abbrechen“ kehrt ohne Speichern zurück.</p>
        <div class="gmnp-applyrow"><button type="button" class="gb-btn gmnp-apply" data-act="apply"${dirty() ? '' : ' disabled'}>Änderungen übernehmen</button><button type="button" class="gb-btn" data-act="cancel-preview">Abbrechen</button></div>`;
    }
    return `<h3>Übernehmen</h3>${state(stateFac(), stateText())}
      <p class="gb-hint">Jede Änderung bleibt zuerst Entwurf. „Vorschau &amp; übernehmen“ zeigt Stationsfolge, NPCs und Warnungen; erst dort speicherst du dauerhaft (nur in diesem Browser). Der Spielerfortschritt bleibt erhalten.</p>
      <div class="gmnp-applyrow"><button type="button" class="gb-btn gmnp-apply" data-act="preview">Vorschau &amp; übernehmen</button><button type="button" class="gb-btn gb-danger" data-act="ask" data-v="discard"${dirty() ? '' : ' disabled'}>Entwurf verwerfen</button></div>
      <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset-npcs"${istWerkGm(draft) && !dirty() ? ' disabled' : ''}>NPCs &amp; Begegnungen auf Werk zurücksetzen</button>`;
  };

  const wert = (key: string): ReglerWert | null => {
    if (ansicht.art !== 'npc') return null;
    const n = npcById(ansicht.id); if (!n) return null;
    let m = /^ware-heilung:(\d+)$/.exec(key);
    if (m) {
      const w = n.sortiment[Number(m[1])]; if (!w || w.art !== 'heilung') return null;
      return { v: Number(w.wert), lo: 1, hi: 100, s: 5, fein: 1, einheit: '%' };
    }
    return null;
  };
  const setze = (key: string, v: number): boolean => {
    if (ansicht.art !== 'npc') return false;
    const n = npcById(ansicht.id); if (!n) return false;
    const m = /^ware-heilung:(\d+)$/.exec(key);
    if (m) {
      const w = n.sortiment[Number(m[1])]; if (!w || w.art !== 'heilung') return false;
      return mutateWare(n.id, w.id, (x) => { x.wert = Math.round(v); });
    }
    return false;
  };

  const commitDraft = (): void => {
    if (!dirty()) return;
    own = true;
    try {
      const res = speichereStationenGm(draft);
      saved = clone(res); draft = clone(res);
      if (ansicht.art === 'preview') ansicht = ansicht.zurueck;
      if (ansicht.art === 'npc' && !npcById(ansicht.id)) ansicht = { art: 'list' };
      if (ansicht.art === 'enc' && !encById(ansicht.id)) ansicht = { art: 'list' };
    } finally { own = false; }
    audio.play('reveal', 0.5, 0.9);
    S.say('Änderungen übernommen – gespeichert und gültig ab dem nächsten Dialog. Der Spielerfortschritt bleibt erhalten.', 'good');
  };

  const importId = (el: HTMLElement): string => el.dataset.v ?? '';
  const act = (a: string, el: HTMLElement) => {
    const t = el.dataset.t ?? '', v = importId(el);
    const n = ansicht.art === 'npc' ? npcById(ansicht.id) : undefined;
    const b = ansicht.art === 'enc' ? encById(ansicht.id) : undefined;
    switch (a) {
      case 'npc-open': {
        if (!npcById(v)) return; audio.play('reveal', 0.35, 1.12); S.spark(el, '#ffd35a'); ansicht = { art: 'npc', id: v }; S.render(); S.body.scrollTop = 0; return;
      }
      case 'enc-open': {
        if (!encById(v)) return; audio.play('reveal', 0.35, 1.12); S.spark(el, '#ff9ac0'); ansicht = { art: 'enc', id: v }; S.render(); S.body.scrollTop = 0; return;
      }
      case 'tab-list': {
        audio.play('tap', 0.7, 0.9); ansicht = { art: 'list' }; S.render(); S.body.scrollTop = 0; return;
      }
      case 'npc-add': {
        if (t !== 'haendler' && t !== 'artefakt' && t !== 'blob') return;
        const id = addNpcDraft(t); audio.play('grow', 0.55, 1.05); S.say(`NPC „${npcById(id)?.name ?? id}“ wurde als Entwurf angelegt.`, 'good'); ansicht = { art: 'npc', id }; S.render(); S.body.scrollTop = 0; return;
      }
      case 'npc-duplicate': {
        const id = duplicateNpcDraft(v); if (!id) return; audio.play('grow', 0.55, 1.05); S.say('NPC wurde als Entwurf kopiert.', 'good'); S.render(); return;
      }
      case 'enc-add': {
        const id = addEncDraft(); audio.play('grow', 0.55, 1.05); S.say('Begegnung wurde als Entwurf angelegt.', 'good'); ansicht = { art: 'enc', id }; S.render(); S.body.scrollTop = 0; return;
      }
      case 'enc-duplicate': {
        const id = duplicateEncDraft(v); if (!id) return; audio.play('grow', 0.55, 1.05); S.say('Begegnung wurde als Entwurf kopiert.', 'good'); S.render(); return;
      }
      case 'preview': {
        audio.play('reveal', 0.42, 1.05);
        const zurueck = ansicht.art === 'preview' ? ansicht.zurueck : ansicht;
        ansicht = { art: 'preview', zurueck };
        S.render(); S.body.scrollTop = 0; return;
      }
      case 'cancel-preview':
        audio.play('tap', 0.6, 0.9);
        if (ansicht.art === 'preview') ansicht = ansicht.zurueck; S.render(); return;
      case 'apply': commitDraft(); S.render(); return;
      case 'ware-add': if (n) { audio.play('grow', 0.55, 1.05); addWareDraft(n.id); S.render(); } return;
      case 'ware-del': { const wid = v || t; if (n && wid) { audio.play('tap', 0.55, 0.9); removeWareDraft(n.id, wid); S.render(); } } return;
      case 'ware-art': if (n && t !== '') {
        const i = Number(t), w = n.sortiment[i]; if (!w) return;
        audio.play('tap', 0.6, 1.05);
        const art = v as NpcWareArt;
        mutateWare(n.id, w.id, (x) => {
          x.art = art;
          if (art === 'artefakt') { x.wert = typeof x.wert === 'string' ? x.wert : 'sterne'; if (!x.name) x.name = ARTEFACTS[x.wert as ArtefactId].name; }
          else if (art === 'dna') { x.wert = typeof x.wert === 'number' ? x.wert : 10; x.name = x.name || 'Frische Probe'; }
          else if (art === 'kristalle') { x.wert = typeof x.wert === 'number' ? x.wert : 2; x.name = x.name || 'Leuchtkristall'; }
          else { x.wert = typeof x.wert === 'number' ? x.wert : 50; x.name = x.name || 'Frischer Schleim'; }
        }); S.render();
      } return;
      case 'ware-artefakt': if (n && t !== '') {
        const i = Number(t), w = n.sortiment[i]; if (!w) return;
        audio.play('tap', 0.6, 1.05); mutateWare(n.id, w.id, (x) => { x.wert = v as ArtefactId; }); S.render();
      } return;
      case 'ware-waehrung': if (n && t !== '') {
        const i = Number(t), w = n.sortiment[i]; if (!w) return; audio.play('tap', 0.6, 1.05);
        mutateWare(n.id, w.id, (x) => { x.waehrung = v as NpcWaehrung; }); S.render();
      } return;
      case 'npc-once': if (n) { audio.play('tap', 0.55, 1.0); mutateNpc(n.id, (x) => { x.einmalig = !x.einmalig; }); S.render(); } return;
      case 'frei-art': if (n) {
        audio.play('tap', 0.6, 1.05);
        mutateNpc(n.id, (x) => {
          const art = v as NpcFreischaltungArt;
          x.freischaltung = sanitizeNpcFreischaltung({ art, id: art === 'keine' ? '' : (freiIdOptions(art)[0]?.v ?? ''), text: art === 'keine' ? '' : x.freischaltung.text });
        }); S.render();
      } return;
      case 'frei-id': if (n) { audio.play('tap', 0.6, 1.05); mutateNpc(n.id, (x) => { const art = x.freischaltung.art; x.freischaltung = sanitizeNpcFreischaltung({ art, id: v, text: x.freischaltung.text || 'Freischaltung erhalten' }); }); S.render(); } return;
      case 'enc-npc': if (b) { audio.play('tap', 0.6, 1.05); mutateEnc(b.id, (x) => { x.npcId = v; }); S.render(); } return;
      case 'enc-planet': if (b) {
        audio.play('tap', 0.6, 1.05);
        mutateEnc(b.id, (x) => {
          x.planet = v; const opts = stationOptionsFor(v);
          if (!opts.some((o) => o.v === x.stationId)) x.stationId = opts[0]?.v ?? '';
        }); S.render();
      } return;
      case 'enc-station': if (b) {
        audio.play('tap', 0.6, 1.05);
        mutateEnc(b.id, (x) => { const st = stationOf(v); if (st) { x.stationId = v; x.planet = st.planet; } }); S.render();
      } return;
      case 'enc-zeit': if (b) { audio.play('tap', 0.6, 1.05); mutateEnc(b.id, (x) => { x.zeitpunkt = v as NpcZeitpunkt; }); S.render(); } return;
      case 'enc-haeufig': if (b) { audio.play('tap', 0.6, 1.05); mutateEnc(b.id, (x) => { x.haeufigkeit = v as NpcHaeufigkeit; }); S.render(); } return;
      case 'enc-vor-art': if (b) {
        audio.play('tap', 0.6, 1.05);
        mutateEnc(b.id, (x) => { const art = v as NpcVoraussetzungArt; x.voraussetzung = sanitizeNpcVoraussetzung({ art, id: art === 'keine' ? '' : (vorIdOptions(art)[0]?.v ?? '') }); }); S.render();
      } return;
      case 'enc-vor-id': if (b) { audio.play('tap', 0.6, 1.05); mutateEnc(b.id, (x) => { x.voraussetzung = sanitizeNpcVoraussetzung({ art: x.voraussetzung.art, id: v }); }); S.render(); } return;
      default: break;
    }
  };

  const answer = (key: string) => {
    if (key === 'discard') {
      saved = clone(stationenGm()); draft = clone(saved);
      if ((ansicht.art === 'npc' && !npcById(ansicht.id)) || (ansicht.art === 'enc' && !encById(ansicht.id))) ansicht = { art: 'list' };
      audio.play('tap', 0.6, 0.9); S.say('Entwurf verworfen – die gespeicherten Werte bleiben unverändert.', 'good'); return;
    }
    if (key === 'reset-npcs') {
      resetNpcDraft(); audio.play('reveal', 0.5, 0.9); S.say('NPC-Katalog und Begegnungen sind im Entwurf wieder auf Werk. Der Spielerfortschritt bleibt erhalten; erst in der Vorschau übernehmen.', 'good'); return;
    }
    if (key.startsWith('del-npc:')) {
      const id = key.slice('del-npc:'.length), name = npcById(id)?.name ?? id;
      if (removeNpcDraft(id)) {
        if (ansicht.art === 'npc' && ansicht.id === id) ansicht = { art: 'list' };
        if (ansicht.art === 'enc' && !encById(ansicht.id)) ansicht = { art: 'list' };
        audio.play('tap', 0.5, 0.85); S.say(`NPC „${name}“ und seine Einsätze wurden aus dem Entwurf entfernt – erst in der Vorschau übernehmen.`, 'good');
      } return;
    }
    if (key.startsWith('del-enc:')) {
      const id = key.slice('del-enc:'.length);
      if (removeEncDraft(id)) {
        if (ansicht.art === 'enc' && ansicht.id === id) ansicht = { art: 'list' };
        audio.play('tap', 0.5, 0.85); S.say('Begegnung wurde aus dem Entwurf entfernt – der NPC und andere Einsätze bleiben unverändert.', 'good');
      } return;
    }
  };

  const input = (el: HTMLInputElement | HTMLTextAreaElement) => {
    const key = el.dataset.text ?? '', val = el.value;
    if (ansicht.art === 'npc') {
      const n = npcById(ansicht.id); if (!n) return;
      let m = /^ware-(name|text):(\d+)$/.exec(key);
      if (m) { const w = n.sortiment[Number(m[2])]; if (w) (w as unknown as Record<string, unknown>)[m[1]] = val; return; }
      m = /^ware-(wert|preis):(\d+)$/.exec(key);
      if (m) { const w = n.sortiment[Number(m[2])]; if (w) (w as unknown as Record<string, unknown>)[m[1]] = val; return; }
      if (key === 'npc-name') { n.name = val; return; }
      if (key === 'npc-dialog') { n.dialog = val; return; }
      if (key === 'npc-desc') { n.beschreibung = val; return; }
      if (key === 'bel-dna' || key === 'bel-kristalle' || key === 'bel-sterne') { (n.belohnung as unknown as Record<string, unknown>)[key.slice(4)] = val; return; }
      if (key === 'frei-text') { n.freischaltung.text = val; return; }
    } else if (ansicht.art === 'enc') {
      const b = encById(ansicht.id); if (!b) return;
      if (key === 'enc-chance') { (b as unknown as { chance: unknown }).chance = chanceRaw(val); return; }
      if (key === 'enc-dialog') { if (val.trim()) b.dialog = val; else delete b.dialog; return; }
    }
  };
  const change = (el: HTMLInputElement | HTMLTextAreaElement) => {
    const key = el.dataset.text ?? '';
    if (ansicht.art === 'npc') {
      const n = ansicht.art === 'npc' ? npcById(ansicht.id) : undefined; if (!n) return;
      let m = /^ware-(name|text):(\d+)$/.exec(key);
      if (m) {
        const i = Number(m[2]), w = n.sortiment[i]; if (!w) return;
        mutateWare(n.id, w.id, (x) => { (x as unknown as Record<string, unknown>)[m![1]] = el.value; }); S.render(); return;
      }
      m = /^ware-(wert|preis):(\d+)$/.exec(key);
      if (m) {
        const i = Number(m[2]), w = n.sortiment[i]; if (!w) return;
        mutateWare(n.id, w.id, (x) => { (x as unknown as Record<string, unknown>)[m![1]] = intText(el.value, m![1] === 'preis' ? 0 : 1, m![1] === 'preis' ? NPC_LIMITS.preis[1] : NPC_LIMITS.belohnung[1], 0); }); S.render(); return;
      }
      if (key === 'npc-name' || key === 'npc-dialog' || key === 'npc-desc') {
        const prop = key === 'npc-name' ? 'name' : key === 'npc-dialog' ? 'dialog' : 'beschreibung';
        mutateNpc(n.id, (x) => { (x as unknown as Record<string, string>)[prop] = el.value; }); S.render(); return;
      }
      if (key === 'bel-dna' || key === 'bel-kristalle' || key === 'bel-sterne') {
        const prop = key.slice(4);
        mutateNpc(n.id, (x) => { (x.belohnung as unknown as Record<string, number>)[prop] = intText(el.value, 0, NPC_LIMITS.belohnung[1], 0); }); S.render(); return;
      }
      if (key === 'frei-text') { mutateNpc(n.id, (x) => { x.freischaltung = sanitizeNpcFreischaltung({ ...x.freischaltung, text: el.value }); }); S.render(); return; }
    } else if (ansicht.art === 'enc') {
      const b = encById(ansicht.id); if (!b) return;
      if (key === 'enc-chance') {
        const raw = chanceRaw(el.value); (b as unknown as { chance: unknown }).chance = raw; S.render(); return;
      }
      if (key === 'enc-dialog') {
        mutateEnc(b.id, (x) => { const s = el.value.trim(); if (s) x.dialog = el.value; else delete x.dialog; }); S.render(); return;
      }
    }
  };

  S = seite(root, d, {
    colour: '#ffb86a',
    icon: ICON.heart(),
    title: 'NPCs',
    lead: 'NPC-Katalog und Begegnungen: Figuren mit festen Funktionen pflegen, Stationen zuweisen, Vorschau mit Warnungen prüfen und sicher übernehmen.',
    line: 'Game Master · NPCs',
    tabs: [['katalog', 'NPC-Katalog'], ['begegnungen', 'Begegnungen']],
    tab: 'katalog',
  }, {
    draw() {
      if (ansicht.art === 'preview') return previewHtml();
      if (tab === 'katalog') return npcListTabHtml();
      return encListTabHtml();
    },
    tools: toolsHtml,
    act,
    answer,
    wert,
    setze,
    input,
    change,
    tabbed(next) {
      tab = next === 'begegnungen' ? 'begegnungen' : 'katalog';
      ansicht = { art: 'list' };
    },
    escape() {
      if (ansicht.art === 'preview') { ansicht = ansicht.zurueck; return true; }
      if (ansicht.art === 'npc' || ansicht.art === 'enc') { ansicht = { art: 'list' }; return true; }
      return false;
    },
    closing() { /* Entwurf wird beim Schließen verworfen; nur Übernehmen speichert */ },
  });
  const stopListen = onStationenGm(() => {
    if (own || S.stopped || dirty()) return;
    saved = clone(stationenGm()); draft = clone(saved);
    if ((ansicht.art === 'npc' && !npcById(ansicht.id)) || (ansicht.art === 'enc' && !encById(ansicht.id))) ansicht = { art: 'list' };
    S.render();
  });
  return () => { S.stop(); stopListen(); };
}
