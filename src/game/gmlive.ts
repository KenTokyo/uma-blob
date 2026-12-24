/** Die GM-Live-Leiste im GM-Testlauf (Gespräch 1, Schritt 6) – die Logik ohne Bild und ohne DOM, damit tools/gmlive-check.mts sie kopflos prüfen kann.
 * Die Leiste selbst: src/ui/gmlive.ts (+ .css). Sie ist NUR da, wenn das Spiel einen GM-Testlauf spielt (`Game.gmRun`, gesetzt in `Game.start` aus
 * `takeTestRun()`, src/game/planetprofile.ts; die Lobby beendet ihn). Für Spieler läuft hier nichts: kein Knopf, nichts an der Sim.
 *
 * Was hier steht:
 *  - Tempo: die Stufen (Zeitlupe ¼ / ½, 1×–5×) und `stepCap` – wie viele feste Sim-Schritte (1/60 s) ein Bild höchstens nachholt. Die Sim rechnet immer
 *    in festen Teilschritten, auch bei 5×; nur die Obergrenze wächst mit dem Tempo, damit bei 5× auf einem langsamen Handy keine Zeit verloren geht.
 *    Bis 2× (was Spieler einstellen können) bleibt sie bei 8 Schritten wie bisher.
 *  - der Zustand der Leiste, der über einen Neustart bleibt (`LiveState`): unverwundbar, Spawnrate, Tempo, Auswahl zum Setzen, Debug-Schalter;
 *    `applyLive` legt ihn auf jede neue Sim (`sim.live`), `clearLive` nimmt ihn wieder ab.
 *  - Auswahl zum Setzen bereinigt (`cleanPick`: Art, Level 1–3, Anzahl 1–12, je Platz höchstens eine Mutation aus `MODS`).
 *  - die Debug-Anzeige als reine Zahlen (`fillDebug`): Ringe und Linien in zwei vorhandene Float32Arrays, die das Bild nur neu belegt.
 *  - die Zahlenzeile (`numbersLine`): FPS, Gegner lebend, Stufe, Seed, Zeit, aktueller DPS aus der Kampfanalyse.
 * Die Eingriffe in den Kampf selbst sind Methoden der Sim (src/game/sim.ts, Abschnitt „GM live bar“): `gmPlace`, `gmReinforce`, `gmRemove`,
 * `gmRemoveAll`, `gmHealFull`, `gmLevelUp`, `gmEncounter`, `gmWaveNow`, `gmSkip`, `walkable`, `reachOf`, `sightOf` und die Andockstelle für den
 * Boss: `startBossPhase()` / `bossReady`. */
import { MODS, SLOT_IDS, type ModId, type SlotId } from './aliens.ts';
import { PARTS, SPECIES, type PartId, type Species } from './data.ts';
import type { Enemy, Sim } from './sim.ts';

// ---------------------------------------------------------------- Tempo
/** die Tempo-Knöpfe der Leiste (0 = Pause steht extra) */
export const SPEEDS: readonly number[] = [0.25, 0.5, 1, 2, 3, 4, 5];
export const SPEED_MAX = 5;
/** der feste Sim-Schritt (wie `STEP` in game.ts) */
export const SIM_STEP = 1 / 60;
/** wie viele feste Schritte ein Bild höchstens nachholt: bis 2× 8 (wie immer), darüber mit dem Tempo mehr (5× → 24) */
export const stepCap = (speed: number): number => 8 * Math.max(1, Math.ceil((Number.isFinite(speed) ? speed : 1) / 2));
export const cleanSpeed = (v: unknown): number => (typeof v === 'number' && SPEEDS.includes(v) ? v : 1);
export const speedText = (v: number): string => (v === 0.25 ? '¼×' : v === 0.5 ? '½×' : `${v}×`);

/** ein Bild wie in `Game.update`: `dt` echte Sekunden mal `speed` kommen aufs Konto, dann feste Schritte, solange es reicht (die Obergrenze
 * `stepCap`). Gibt das neue Konto und die Zahl der Schritte zurück. Das Prüfskript spielt damit 1× gegen 5×. */
export function frameSteps(acc: number, dt: number, speed: number): { acc: number; steps: number } {
  let a = Math.min(acc + dt * speed, SIM_STEP * stepCap(speed)), steps = 0;
  while (a >= SIM_STEP) { a -= SIM_STEP; steps++; }
  return { acc: a, steps };
}

// ---------------------------------------------------------------- Spawnrate
/** die Spawnrate für den Rest des Laufs: wie schnell die eigenen Neuankömmlinge des Laufs kommen (Stufen, Begegnungen, Schwarm-Wellen). 0 = Halt:
 * nichts Neues kommt von selbst, „Welle jetzt“ holt es */
export const RATES: readonly number[] = [0, 0.5, 1, 1.5, 2, 3];
export const cleanRate = (v: unknown): number => (typeof v === 'number' && RATES.includes(v) ? v : 1);
export const rateText = (v: number): string => (v === 0 ? 'Halt' : v === 0.5 ? '½×' : v === 1.5 ? '1½×' : `${v}×`);

// ---------------------------------------------------------------- Auswahl zum Setzen
export const LEVELS = [1, 2, 3] as const;
export const COUNT_MAX = 12;
export const SPECIES_IDS = Object.keys(SPECIES) as Species[];
export interface Pick { sp: Species; level: number; mods: ModId[]; n: number; aggro: boolean }

const modSlot = (id: string): SlotId | null => MODS.find((m) => m.id === id)?.slot ?? null;

/** eine Auswahl, wie die Leiste sie braucht: unbekannte Art → Zwickkäfer, Level 1–3, Anzahl 1–12, nur bekannte Mutationen, je Platz eine (die erste) */
export function cleanPick(raw: unknown): Pick {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const sp = typeof r.sp === 'string' && Object.hasOwn(SPECIES, r.sp) ? (r.sp as Species) : 'zwick';
  const level = typeof r.level === 'number' && Number.isInteger(r.level) ? Math.min(3, Math.max(1, r.level)) : 1;
  const n = typeof r.n === 'number' && Number.isFinite(r.n) ? Math.min(COUNT_MAX, Math.max(1, Math.round(r.n))) : 1;
  const mods: ModId[] = [], used = new Set<SlotId>();
  for (const id of Array.isArray(r.mods) ? r.mods : []) {
    const slot = typeof id === 'string' ? modSlot(id) : null;
    if (!slot || used.has(slot)) continue;
    used.add(slot); mods.push(id as ModId);
  }
  return { sp, level, mods, n, aggro: r.aggro !== false };
}

/** eine Mutation an/aus; eine neue ersetzt die andere am selben Platz */
export function toggleMod(mods: readonly ModId[], id: ModId): ModId[] {
  if (mods.includes(id)) return mods.filter((m) => m !== id);
  const slot = modSlot(id);
  if (!slot) return [...mods];
  return [...mods.filter((m) => modSlot(m) !== slot), id];
}

/** die Mutationen nach Platz (Reihenfolge der Werkstatt) */
export const MODS_IN_SLOTS = SLOT_IDS.map((s) => ({ slot: s, mods: MODS.filter((m) => m.slot === s) }));

// ---------------------------------------------------------------- Debug
export const DEBUG_IDS = ['flaechen', 'aggro', 'ziele', 'reichweite', 'zahlen'] as const;
export type DebugId = (typeof DEBUG_IDS)[number];
export const DEBUG_NAMES: Record<DebugId, { name: string; text: string }> = {
  flaechen: { name: 'Trefferflächen', text: 'Radius r von Blob (mint) und Gegnern (weiß)' },
  aggro: { name: 'Aggro / Wachradius', text: 'Blau zeigt den Wachradius, Lila bei Ortswächtern die Verfolgungsgrenze und sonst die Einzelsicht.' },
  ziele: { name: 'Aktuelle Ziele', text: 'Linie zum Ziel: gelb jagt, rot greift an, lila starrt; Blob → Beute mint' },
  reichweite: { name: 'Reichweiten', text: 'orange: Angriff der Gegner, farbig: Teile des Blobs' },
  zahlen: { name: 'Zahlenzeile', text: 'FPS, Gegner, Stufe, Seed, Zeit, DPS' },
};

/** der Zustand der Leiste, der über einen Neustart bleibt (nur im Speicher; ein GM-Testlauf ist ein Werkzeug, kein Spielstand) */
export interface LiveState { god: boolean; rate: number; speed: number; pick: Pick; debug: Record<DebugId, boolean> }
export const createLive = (): LiveState => ({
  god: false, rate: 1, speed: 1, pick: cleanPick({}),
  debug: { flaechen: false, aggro: false, ziele: false, reichweite: false, zahlen: true },
});

/** den Zustand auf eine Sim legen (jede neue Sim des GM-Testlaufs bekommt ihn) */
export function applyLive(sim: Sim, s: LiveState) {
  const rate = cleanRate(s.rate), god = s.god === true;
  if (!sim.live) sim.live = { god, rate };
  else { sim.live.god = god; sim.live.rate = rate; }
}
/** alles der Leiste von einer Sim nehmen (wie nie gewesen) */
export function clearLive(sim: Sim) { if (sim.live !== undefined) delete sim.live; }

/** was ein Gegner gerade tut, für die Farbe seiner Ziel-Linie */
export type Zustand = 'schlaeft' | 'jagt' | 'greift' | 'starrt';
export function zustand(e: Enemy): Zustand {
  if (!e.aggro) return 'schlaeft';
  if (e.stare > 0) return 'starrt';
  return e.state === 'windup' || e.state === 'recover' ? 'greift' : 'jagt';
}
export const ZUSTAND_FARBE: Record<Zustand, string> = { schlaeft: '#7a8cff', jagt: '#ffd35a', greift: '#ff4a6a', starrt: '#c890ff' };
export const ZUSTAND_NAME: Record<Zustand, string> = { schlaeft: 'schläft', jagt: 'jagt', greift: 'greift an', starrt: 'starrt' };

const FARBE = { blob: '#7affd8', gegner: '#ffffff', sicht: '#6ab8ff', allein: '#b07aff', reichweite: '#ff8a3a', beute: '#7affd8' };
/** Kreisteile je Ring: rund genug am Handy, wenige Ecken */
export const RING_SEG = 28;
/** Platz in den Puffern: so viele Linienstücke höchstens (danach wird nichts mehr gezeichnet, nichts neu angelegt) */
export const DEBUG_MAX_SEG = 9000;

const rgb = new Map<string, [number, number, number]>();
function col(hex: string): [number, number, number] {
  let c = rgb.get(hex);
  if (!c) { const n = parseInt(hex.slice(1), 16); c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; rgb.set(hex, c); }
  return c;
}

/** Füllt `pos` / `cols` (je 6 Zahlen pro Linienstück: zwei Punkte) mit dem, was die Schalter zeigen sollen, und gibt die Zahl der Linienstücke
 * zurück. Höhe des Bodens aus `height(x, z)` (einmal je Ring). Nichts wird angelegt: die Puffer werden nur neu belegt. */
export function fillDebug(sim: Sim, on: Readonly<Record<DebugId, boolean>>, pos: Float32Array, cols: Float32Array, height: (x: number, z: number) => number): number {
  const max = Math.min(Math.floor(pos.length / 6), Math.floor(cols.length / 6));
  let n = 0;
  const seg = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, c: [number, number, number], k = 1) => {
    if (n >= max) return;
    const i = n * 6;
    pos[i] = x1; pos[i + 1] = y1; pos[i + 2] = z1; pos[i + 3] = x2; pos[i + 4] = y2; pos[i + 5] = z2;
    cols[i] = cols[i + 3] = c[0] * k; cols[i + 1] = cols[i + 4] = c[1] * k; cols[i + 2] = cols[i + 5] = c[2] * k;
    n++;
  };
  const ring = (x: number, z: number, r: number, hex: string, dashed = false, k = 1) => {
    if (!(r > 0.01) || !Number.isFinite(x) || !Number.isFinite(z)) return;
    const y = height(x, z) + 0.07, c = col(hex);
    for (let i = 0; i < RING_SEG; i++) {
      if (dashed && i % 2) continue;
      const a = (i / RING_SEG) * Math.PI * 2, b = ((i + 1) / RING_SEG) * Math.PI * 2;
      seg(x + Math.cos(a) * r, y, z + Math.sin(a) * r, x + Math.cos(b) * r, y, z + Math.sin(b) * r, c, k);
    }
  };
  const blobs = sim.blobs.filter((b) => b.alive);
  const foes = sim.enemies.filter((e) => e.alive);
  if (on.flaechen) {
    for (const b of blobs) ring(b.x, b.z, b.r, FARBE.blob);
    for (const e of foes) ring(e.x, e.z, e.r, FARBE.gegner, false, e.dummy ? 0.5 : 1);
  }
  if (on.aggro) {
    for (const e of foes) {
      if (e.dummy) continue;
      const [sight, alone] = sim.sightOf(e);
      // wach: nur noch schwach (es sieht ja schon), schlafend hell
      const center = e.poi ?? e;
      ring(center.x, center.z, sight, FARBE.sicht, false, e.aggro ? 0.35 : 1);
      if (e.poi) ring(center.x, center.z, e.poi.leashRadius, FARBE.allein, true);
      if (alone > 0) ring(e.x, e.z, alone, FARBE.allein, true, e.aggro ? 0.35 : 1);
    }
  }
  if (on.reichweite) {
    for (const e of foes) if (!e.dummy) ring(e.x, e.z, e.r + sim.reachOf(e), FARBE.reichweite, true);
    const m = sim.main;
    if (m?.alive) for (const [p] of sim.parts) if (PARTS[p as PartId].range > 0) ring(m.x, m.z, m.r + PARTS[p as PartId].range, PARTS[p as PartId].colour, true, 0.85);
  }
  if (on.ziele) {
    for (const e of foes) {
      if (e.dummy || !e.aggro) continue;
      // die Beute eines Gegners ist immer der nächste lebende Blob (wie in `enemyStep`)
      let prey = null as (typeof blobs)[number] | null, pd = 1e9;
      for (const b of blobs) { const d = Math.hypot(b.x - e.x, b.z - e.z); if (d < pd) { pd = d; prey = b; } }
      if (!prey) continue;
      seg(e.x, height(e.x, e.z) + 0.45, e.z, prey.x, height(prey.x, prey.z) + 0.45, prey.z, col(ZUSTAND_FARBE[zustand(e)]));
    }
    for (const b of blobs) {
      const t = sim.enemies.find((e) => e.id === b.goalId && e.alive) ?? sim.meteors.find((q) => q.id === b.goalId && !q.burst);
      if (t) seg(b.x, height(b.x, b.z) + 0.6, b.z, t.x, height(t.x, t.z) + 0.6, t.z, col(FARBE.beute));
    }
  }
  return n;
}

// ---------------------------------------------------------------- Zahlenzeile
/** der aktuelle DPS: Schnitt der letzten `span` vollen Kampfsekunden (Eimer der Kampfanalyse, `KampfLauf.dps`) */
export function dpsNow(dps: readonly number[] | null | undefined, time: number, span = 5): number {
  if (!dps?.length || !(time > 0)) return 0;
  const end = Math.min(dps.length, Math.floor(time)), start = Math.max(0, end - span);
  if (end <= start) return 0;
  let s = 0;
  for (let i = start; i < end; i++) s += dps[i] || 0;
  return s / (end - start);
}

export const lebend = (sim: Sim) => sim.enemies.reduce((n, e) => n + (e.alive && !e.dummy ? 1 : 0), 0);

/** wo der Lauf steht: „Stufe 2/3“, „Begegnung“, „Finale 1/2“ */
export function stufeText(sim: Sim): string {
  if (sim.phase === 'finale') return `Finale ${Math.max(1, sim.swarmNext)}/${sim.swarmWaves}`;
  if (sim.phase === 'between' && sim.encounter) return 'Begegnung';
  return `Stufe ${sim.stage + 1}/${sim.stageCount}`;
}

export const zeitText = (t: number) => { const s = Math.max(0, Math.floor(t)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export function numbersLine(sim: Sim, fps: number, dps: number): string {
  return `${Math.round(fps)} FPS · ${lebend(sim)} Gegner · ${stufeText(sim)} · Seed ${sim.seed} · ${zeitText(sim.time)} · ${Math.round(dps)} DPS`;
}
