/** Freischaltungen (Gespräch 1, Schritt 4 „Freischaltungen“): was der Spieler schon hat – für den Game Master einstellbar, ohne zu spielen.
 * Reine Daten und Logik, kein DOM, kein three. Die GM-Seite dazu: src/ui/gmfreischalt.ts.
 *
 * ## Das Modell (ein `FreischaltSet`, als Ganzes gespeichert)
 * - `planeten[id]`: true = offen, false = gesperrt. Nur was vom Werk (`open` in `PLANETS`, src/ui/lobbydata.ts) abweicht, steht hier.
 *   Wirkung: `wendePlanetenAn()` schreibt den Wert in `PLANETS[i].open` – die Lobby liest genau dieses Feld überall (Pille „offen/gesperrt“,
 *   Schloss, Punkte, „Starten“ über `canStart`), so braucht keine Lobby-Datei einen Eingriff. Das Werk bleibt hier gemerkt (`WERK_OFFEN`).
 * - `level`, `punkte`, `kristalle`: was die Lobby zeigt (null = was die Lobby selbst hat, heute `START_STATE`). Die Lobby hat keinen eigenen
 *   Speicher; `bindeLobby(lobby)` (einmal in hud.ts) setzt die Werte über `setProfile` / `setWallet` und nach jeder Änderung neu.
 * - `mods`: welche Mutationen (`MODS`, src/game/aliens.ts) freigeschaltet sind; null = alle (Werk). Wirkung: Zufalls-Begegnungen ziehen
 *   nur freigeschaltete (`rollMutations` in src/game/encounters.ts fragt `modFrei`). Wächter und Anführer behalten, was der GM ihnen gab.
 * - `bestiarium[art]`: wie viele Gegner dieser Art der Spieler schon getroffen hat (0 / fehlt = noch nie). Gezählt im Kampf: die Kampfanalyse
 *   (src/game/kampfanalyse.ts, nur der echte Sammler, nicht der Schnelltest) meldet jeden neuen Gegner auf dem Feld über `triff(art)`
 *   (die kleinen Helfer aus „Teilen“/„Ruft Hilfe“ und Attrappen zählen nicht). Der GM kann eine Art freischalten (mindestens 1) oder löschen.
 *
 * ## API
 * - `sanitizeFreischalt(raw)` – jede Eingabe (kaputt, alt, fremd, JSON-Text) → ein gültiger Satz; wirft nie.
 * - `ladeFreischalt(storage?)`, `freischalt()`, `aendereFreischalt(fn)`, `speichereFreischalt(set)`, `freischaltZurueck()`, `onFreischalt(fn)`,
 *   `istWerkFreischalt(set?)`, `VORLAGEN` + `vorlage(id)` (Fortschritt simulieren: anfaenger / mitte / alles / werk).
 * - `planetOffen(id)`, `modFrei(id)`, `getroffen(art)`, `triff(art, n?)`, `bindeLobby(lobby)`, `wendePlanetenAn()`.
 * Speicher: localStorage `ab.freischalt.v1`, nichts gespeichert, solange es dem Werk gleicht. Ohne Speicher (Prüfungen) gilt das Werk. */
import { BASE_SPECIES, type Species } from './data.ts';
import { MODS, type ModId } from './aliens.ts';
import { PLANETS, START_STATE } from '../ui/lobbydata.ts';
import { onStationen, stationenPlanetOffen } from './spielmodi.ts';
import { gmVollzugriff, onVollzugriff } from './gmrechte.ts';

export interface FreischaltSet {
  version: 1;
  planeten: Record<string, boolean>;
  level: number | null;
  punkte: number | null;
  kristalle: number | null;
  mods: ModId[] | null;
  bestiarium: Partial<Record<Species, number>>;
  /** Overnight 01: dauerhafte Planetensterne (Schlüssel `planet:grad` → `{ sieg, zeit, zusatz }`) – getrennt vom ausgebaren Guthaben `punkte` */
  planetenSterne?: Record<string, Record<string, boolean>>;
  /** Overnight 01: einmal regulär geöffnete Galaxien bleiben offen (auch wenn Sterne später nicht mehr zur Schwelle reichen) */
  galaxienOffen?: Record<string, boolean>;
  /** Overnight 01: bereits gewährte Galaxie-Meilensteine (`galaxie:schwelle`) */
  galaxienMeilensteine?: Record<string, boolean>;
}

export const FREISCHALT_KEY = 'ab.freischalt.v1';
export const FREI_GRENZEN = { level: [1, 99], punkte: [0, 999999], kristalle: [0, 99999], zaehler: [0, 99999] } as const;
export const ARTEN = Object.keys(BASE_SPECIES) as Species[];
export const MOD_IDS = MODS.map((m) => m.id);
/** was ab Werk offen ist (vor jeder Änderung gemerkt) */
export const WERK_OFFEN: Readonly<Record<string, boolean>> = Object.freeze(Object.fromEntries(PLANETS.map((p) => [p.id, p.nr === 1])));

const werk = (): FreischaltSet => ({ version: 1, planeten: {}, level: null, punkte: null, kristalle: null, mods: null, bestiarium: {} });

// ---------------------------------------------------------------- bereinigen
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const ganz = (v: unknown, [lo, hi]: readonly [number, number]): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null;

/** DAS Netz: jede Eingabe → ein gültiger Satz. Unbekannte Planeten, Arten und Mutationen fallen weg, Zahlen bleiben in `FREI_GRENZEN`,
 * Planeten-Werte gleich dem Werk fallen weg, eine Mutationsliste mit allen Mutationen wird null (= alle). Wirft nie. */
export function sanitizeFreischalt(raw: unknown): FreischaltSet {
  try {
    let data = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return werk(); } }
    if (!obj(data)) return werk();
    const out = werk();
    if (obj(data.planeten)) for (const p of PLANETS) { const v = data.planeten[p.id]; if (typeof v === 'boolean' && v !== WERK_OFFEN[p.id]) out.planeten[p.id] = v; }
    // nie alles gesperrt (sonst kann in der Lobby niemand starten): der erste ab Werk offene Planet bleibt dann offen
    if (!PLANETS.some((p) => out.planeten[p.id] ?? WERK_OFFEN[p.id])) { const f = PLANETS.find((p) => WERK_OFFEN[p.id]) ?? PLANETS[0]; if (f) { if (WERK_OFFEN[f.id]) delete out.planeten[f.id]; else out.planeten[f.id] = true; } }
    out.level = ganz(data.level, FREI_GRENZEN.level);
    out.punkte = ganz(data.punkte, FREI_GRENZEN.punkte);
    out.kristalle = ganz(data.kristalle, FREI_GRENZEN.kristalle);
    if (Array.isArray(data.mods)) {
      const has = new Set(data.mods.filter((m): m is string => typeof m === 'string'));
      const list = MOD_IDS.filter((m) => has.has(m));
      out.mods = list.length === MOD_IDS.length ? null : list;
    }
    if (obj(data.bestiarium)) for (const sp of ARTEN) { const n = ganz(data.bestiarium[sp], FREI_GRENZEN.zaehler); if (n) out.bestiarium[sp] = n; }
    // Overnight 01: optionale Fortschrittsfelder bleiben in alten Ständen einfach weg (Werk-Vergleich unverändert)
    if (obj(data.planetenSterne)) {
      const ps: Record<string, Record<string, boolean>> = {};
      for (const [key, ziele] of Object.entries(data.planetenSterne)) {
        if (!/^[a-z0-9][a-z0-9_.-]{0,80}:(leicht|mittel|schwer)$/.test(key) || !obj(ziele)) continue;
        const z: Record<string, boolean> = {};
        for (const id of ['sieg', 'zeit', 'zusatz']) if (ziele[id] === true) z[id] = true;
        if (Object.keys(z).length) ps[key] = z;
      }
      if (Object.keys(ps).length) out.planetenSterne = ps;
    }
    if (obj(data.galaxienOffen)) {
      const go: Record<string, boolean> = {};
      for (const [id, v] of Object.entries(data.galaxienOffen)) if (/^[a-z0-9][a-z0-9_.-]{0,40}$/.test(id) && v === true) go[id] = true;
      if (Object.keys(go).length) out.galaxienOffen = go;
    }
    if (obj(data.galaxienMeilensteine)) {
      const gm: Record<string, boolean> = {};
      for (const [key, v] of Object.entries(data.galaxienMeilensteine)) if (/^[a-z0-9][a-z0-9_.:-]{0,80}$/.test(key) && v === true) gm[key] = true;
      if (Object.keys(gm).length) out.galaxienMeilensteine = gm;
    }
    return out;
  } catch {
    return werk();
  }
}

// ---------------------------------------------------------------- Speicher
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let current: FreischaltSet = werk();
let geladen = false;
const listeners = new Set<() => void>();
const WERK_TEXT = JSON.stringify(werk());
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const ensure = () => { if (!geladen) ladeFreischalt(); };

export const istWerkFreischalt = (set: FreischaltSet = (ensure(), current)): boolean => JSON.stringify(sanitizeFreischalt(set)) === WERK_TEXT;

function persist() {
  try {
    if (istWerkFreischalt(current)) store?.removeItem(FREISCHALT_KEY);
    else store?.setItem(FREISCHALT_KEY, JSON.stringify(current));
  } catch { /* Speicher voll oder gesperrt: gilt bis die Seite zugeht */ }
  wendePlanetenAn();
  listeners.forEach((fn) => { try { fn(); } catch { /* ein Zuhörer darf das Speichern nicht brechen */ } });
}

/** den gespeicherten Satz lesen (bereinigt) und gelten lassen; ohne Speicher gilt das Werk */
export function ladeFreischalt(storage: Store | null = defaultStore()): FreischaltSet {
  store = storage;
  geladen = true;
  let text: string | null = null;
  try { text = store?.getItem(FREISCHALT_KEY) ?? null; } catch { text = null; }
  current = text ? sanitizeFreischalt(text) : werk();
  wendePlanetenAn();
  return current;
}
/** der Satz, der jetzt gilt (nicht direkt ändern: `aendereFreischalt`) */
export const freischalt = (): FreischaltSet => (ensure(), current);
export function speichereFreischalt(set: unknown): FreischaltSet { ensure(); current = sanitizeFreischalt(set); persist(); return current; }
/** eine Kopie ändern (oder eine neue zurückgeben), bereinigen, speichern */
export function aendereFreischalt(fn: (draft: FreischaltSet) => FreischaltSet | void): FreischaltSet {
  ensure();
  const draft = JSON.parse(JSON.stringify(current)) as FreischaltSet;
  let next: unknown = draft;
  try { next = fn(draft) ?? draft; } catch { return current; }
  return speichereFreischalt(next);
}
export function freischaltZurueck(): FreischaltSet { return speichereFreischalt(werk()); }
/** nach jeder Änderung `fn` rufen; gibt das Abmelden zurück */
export function onFreischalt(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

// ---------------------------------------------------------------- lesen
export const planetOffen = (id: string): boolean => { const c = freischalt(); return typeof c.planeten[id] === 'boolean' ? c.planeten[id]! : stationenPlanetOffen(id); };
export const modFrei = (id: string): boolean => { const m = freischalt().mods; return !m || m.includes(id as ModId); };
export const getroffen = (sp: Species): number => freischalt().bestiarium[sp] ?? 0;
/** Lobby-Werte, die jetzt gelten (gesetzt oder das, womit die Lobby startet) */
export const lobbyWerte = () => { const c = freischalt(); return { level: c.level ?? START_STATE.level, punkte: c.punkte ?? START_STATE.punkte, kristalle: c.kristalle ?? START_STATE.kristalle }; };

export function bucheKristalle(anzahl: number) {
  if (!Number.isFinite(anzahl) || anzahl <= 0) return;
  aendereFreischalt((d) => { d.kristalle = lobbyWerte().kristalle + Math.round(anzahl); });
}

/** ein Gegner dieser Art stand auf dem Feld (die Kampfanalyse ruft das je neuem Gegner) */
export function triff(sp: Species, n = 1) {
  if (!ARTEN.includes(sp) || !(n > 0)) return;
  aendereFreischalt((d) => { d.bestiarium[sp] = Math.min(FREI_GRENZEN.zaehler[1], (d.bestiarium[sp] ?? 0) + Math.round(n)); });
}

// ---------------------------------------------------------------- Wirkung
/** schreibt offen/gesperrt in `PLANETS` (die Lobby liest dort); Werk, wo nichts gesetzt ist */
export function wendePlanetenAn() {
  // Gespräch 6: Game Master mit „Vollzugriff“ (src/game/gmrechte.ts) – alle offen, der Satz oben bleibt unberührt (`planetOffen` = Spieler-Stand).
  // Auftrag 005: ohne ausdrückliche Freischaltung/ Sperre folgt ein Planet dem Stationsfortschritt (Station 7 des vorigen Planeten geschafft).
  const alle = gmVollzugriff();
  for (const p of PLANETS) {
    const spieler = typeof current.planeten[p.id] === 'boolean' ? current.planeten[p.id]! : stationenPlanetOffen(p.id);
    p.open = alle || spieler;
  }
}
// An-/Abmelden oder der Schalter „Vollzugriff“: sofort neu anwenden (vor dem ersten Laden gibt es nichts anzuwenden; das Laden wendet selbst an)
onVollzugriff(() => { if (geladen) wendePlanetenAn(); });
// Auftrag 005: ein Stations-Abschluss (Station 7) öffnet den nächsten Planeten sofort, auch in der Lobby
onStationen(() => { if (geladen) wendePlanetenAn(); });

interface LobbyZiel { setProfile(p: { level?: number }): void; setWallet(w: { punkte?: number; kristalle?: number }): void }
/** die Lobby zeigt Level und Währungen von hier (jetzt und nach jeder Änderung); gibt das Abmelden zurück */
export function bindeLobby(lobby: LobbyZiel): () => void {
  const setze = () => { const w = lobbyWerte(); try { lobby.setProfile({ level: w.level }); lobby.setWallet({ punkte: w.punkte, kristalle: w.kristalle }); } catch { /* die Lobby steht noch nicht */ } };
  setze();
  return onFreischalt(setze);
}


// ---------------------------------------------------------------- Sterne (Sternenshop, Gespräch 6 / Overnight 3/3)
// Das Sternkonto ist das vorhandene Punkte-Guthaben (Feld punkte in diesem Satz): so bleiben alte Guthaben und die Lobby-Anzeige erhalten.
function frischerSatz(): FreischaltSet {
  let text: string | null = null;
  try { text = store?.getItem(FREISCHALT_KEY) ?? null; } catch { text = null; }
  return text ? sanitizeFreischalt(text) : werk();
}
/** Sternenkonto jetzt (frisch aus dem Speicher, damit zwei Tabs nichts doppelt gutschreiben) */
export function sterneKonto(): number { ensure(); const c = store ? frischerSatz() : current; return c.punkte ?? START_STATE.punkte; }
/** Sterne gutschreiben (nur positive ganze Zahlen); gibt den neuen Stand zurück */
export function gibSterne(anzahl: number): number {
  ensure();
  const n = Math.round(anzahl);
  if (!(n > 0)) return sterneKonto();
  const c = store ? frischerSatz() : current;
  c.punkte = Math.min(FREI_GRENZEN.punkte[1], Math.max(FREI_GRENZEN.punkte[0], (c.punkte ?? START_STATE.punkte) + n));
  speichereFreischalt(c);
  return c.punkte;
}
/** Sterne ausgeben; false = zu wenig (nichts abgezogen). Liest frisch und schreibt in einem Zug. */
export function zieheSterne(kosten: number): boolean {
  ensure();
  const k = Math.round(kosten);
  if (!(k >= 0)) return false;
  const c = store ? frischerSatz() : current;
  const bal = c.punkte ?? START_STATE.punkte;
  if (bal < k) return false;
  c.punkte = bal - k;
  speichereFreischalt(c);
  return true;
}

// ---------------------------------------------------------------- Fortschritt simulieren
export type VorlageId = 'anfaenger' | 'mitte' | 'alles' | 'werk';
const first = (n: number) => MODS.filter((_, i) => i % n === 0).map((m) => m.id);
export const VORLAGEN: readonly { id: VorlageId; name: string; text: string }[] = [
  { id: 'anfaenger', name: 'Anfänger', text: 'Nur Planet 1, Level 1, keine Währung, wenige Mutationen, zwei Arten getroffen' },
  { id: 'mitte', name: 'Mitte', text: 'Drei Planeten, Level 12, etwas Währung, die Hälfte der Mutationen, vier Arten getroffen' },
  { id: 'alles', name: 'Alles frei', text: 'Alle Planeten, Level 50, volle Taschen, alle Mutationen, alle Arten getroffen' },
  { id: 'werk', name: 'Zurück auf Werk', text: 'Wie ein frisches Spiel: nichts gesetzt, nichts gezählt' },
];
export function vorlage(id: VorlageId): FreischaltSet {
  const plan = (n: number) => Object.fromEntries(PLANETS.map((p, i) => [p.id, i < n]));
  switch (id) {
    case 'anfaenger': return sanitizeFreischalt({ planeten: plan(1), level: 1, punkte: 0, kristalle: 0, mods: first(4), bestiarium: { zwick: 6, falter: 3 } });
    case 'mitte': return sanitizeFreischalt({ planeten: plan(3), level: 12, punkte: 2500, kristalle: 40, mods: first(2), bestiarium: { zwick: 60, falter: 34, spucker: 22, panzer: 12 } });
    case 'alles': return sanitizeFreischalt({ planeten: plan(PLANETS.length), level: 50, punkte: 99999, kristalle: 999, mods: null, bestiarium: Object.fromEntries(ARTEN.map((sp) => [sp, 25])) });
    default: return werk();
  }
}
