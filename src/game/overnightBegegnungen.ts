/** Overnight 01 (Teil 03): die acht besonderen NPC-Begegnungen (Abschnitt 08) wirklich spielbar.
 *
 * - Jede Platzierung (acht Beispiele + zwei Zweitplatzierungen Knosp/Bö) hat eigene Entscheidungen mit echter Wirkung im laufenden
 *   Kampf (`Sim.ov`, `Sim.ovLeih`) oder nach dem Sieg. Der Wurf je Besuch bleibt deterministisch in `loeseBegegnung`; eine Wahl gilt
 *   einmal je Besuch (`visitKey`), gespeichert unter `ab.overnight01.spiel.v1`.
 * - Fehlende Mechaniken sind mit dokumentiertem Ersatz umgesetzt: keine eigenen Puls-, Windladen- oder Seltenheitsstufen – die
 *   Wirkung nutzt vorhandene Kampfwerte (Angriffstempo, Schutz, Ausweichen, Verteidigung, Schild, zusätzlicher Beute-Wurf).
 * - `ovVoraussetzung` überspringt Begegnungen mit fehlender Grundlage (Schraub ohne gefundenes Artefakt). */
import type { ArtefactId, PartId } from './data.ts';
import { OVERNIGHT_BEGEGNUNGEN } from './overnightInhalte.ts';
import type { Sim } from './sim.ts';

export const OV_SPIEL_KEY = 'ab.overnight01.spiel.v1';
export interface OvLauf {
  /** Rußbert: erster Fenster-Buff (10 % mehr Angriffstempo 0–12 s, danach 12 s 5 % weniger) */
  russbert?: 'tempo' | 'schild';
  /** Spiegler: geliehene Spiegelhaut oder zusätzlicher Beute-Wurf */
  spiegler?: 'leihe' | 'wurf';
  /** Bö: Leihgabe der Windfähigkeiten */
  boe?: boolean;
  /** Schattenhändler: Schaden über 70 % Leben oder Schutz unter 30 % Leben */
  schatten?: 'schaden' | 'schutz';
  /** Tick & Tack: je 8 s ein 1-s-Fenster mit +12 % Angriffstempo (Tick) bzw. 12 % weniger Schaden (Tack) */
  tick?: boolean; tack?: boolean;
  /** zusätzlicher Angriffstempo-Faktor (z. B. Bö-Besitzer: +8 % Wind im Rücken) */
  tempoExtra?: number;
  /** Molli: −8 % Bewegungstempo in diesem Kampf und ein kostenloses Neu-Ziehen der nächsten Mutationskarten */
  molliTempo?: boolean; molliNeu?: number;
}
export const ovNeuerLauf = (): OvLauf => ({});

interface OvSpielStand { version: 1; wahlen: Record<string, string>; knospHeil: number }
const ovLeer = (): OvSpielStand => ({ version: 1, wahlen: {}, knospHeil: 0 });
type OvStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const ovDefaultStore = (): OvStore | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
let ovStore: OvStore | null = ovDefaultStore(), ovGeladen = false, ovState: OvSpielStand = ovLeer();
function ovEnsure() { if (!ovGeladen) ovLadeSpiel(ovStore); }
export function ovLadeSpiel(store: OvStore | null = ovDefaultStore()): OvSpielStand {
  ovStore = store; ovGeladen = true; ovState = ovLeer();
  try {
    const raw = store?.getItem(OV_SPIEL_KEY); if (!raw) return {...ovState};
    const d = JSON.parse(raw) as Partial<OvSpielStand>;
    if (d && typeof d === 'object') {
      if (d.wahlen && typeof d.wahlen === 'object') for (const [k, v] of Object.entries(d.wahlen)) if (typeof v === 'string' && k.length <= 200) ovState.wahlen[k] = v.slice(0, 40);
      if (typeof d.knospHeil === 'number' && Number.isFinite(d.knospHeil)) ovState.knospHeil = Math.max(0, Math.min(100, Math.round(d.knospHeil)));
    }
  } catch { ovState = ovLeer(); }
  return { ...ovState, wahlen: { ...ovState.wahlen } };
}
function ovPersist() {
  try {
    if (!Object.keys(ovState.wahlen).length && !ovState.knospHeil) ovStore?.removeItem(OV_SPIEL_KEY);
    else ovStore?.setItem(OV_SPIEL_KEY, JSON.stringify(ovState));
  } catch { /* Speicher voll/gesperrt: gilt bis die Seite zugeht */ }
}
export function ovSpielZurueck(): void { ovEnsure(); ovState = ovLeer(); ovPersist(); }
/** offener Knosp-Heilungsvorrat in Prozent (für Anzeigen/Tests) */
export function ovKnospHeil(): number { ovEnsure(); return ovState.knospHeil; }

const ovDef = (encId: string) => OVERNIGHT_BEGEGNUNGEN.find((b) => b.id === encId) ?? null;
const ovWahlKey = (visitKey: string, encId: string) => `${visitKey}|${encId}`.slice(0, 190);
export function ovGewaehlt(visitKey: string, encId: string): string | null { ovEnsure(); return ovState.wahlen[ovWahlKey(visitKey, encId)] ?? null; }

/** Voraussetzung einer Overnight-Begegnung: Schraub braucht ein im Versuch gefundenes Artefakt. */
export function ovVoraussetzung(encId: string, sim: Sim | null | undefined): boolean {
  if (encId === 'ov-schraub') return !!sim && sim.artefacts.size > 0;
  return true;
}

export interface OvOption { id: string; label: string; text: string; disabled?: string }
export interface OvWahlErgebnis { ok: boolean; text: string; grund?: 'unbekannt' | 'schon-gewaehlt' | 'gesperrt' | 'nur-im-kampf' }

/** deterministic pick (no dice on presentation) */
function ovPick<T>(list: readonly T[], seedText: string): T | null {
  if (!list.length) return null;
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) { h ^= seedText.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return list[(h >>> 0) % list.length] ?? null;
}
/** Schraubs Alternative: ein erlaubtes, noch nicht getragenes Artefakt derselben Station (Ersatz für „zwei gleich seltene Alternativen“) */
export function ovSchraubTausch(encId: string, sim: Sim | null, visitKey: string): { alt: ArtefactId; neu: ArtefactId } | null {
  if (encId !== 'ov-schraub' || !sim) return null;
  const besitz = [...sim.artefacts] as ArtefactId[];
  const erlaubt = ((sim.station?.artefakte ?? []) as ArtefactId[]).filter((a) => !sim.artefacts.has(a));
  if (!besitz.length || !erlaubt.length) return null;
  const alt = besitz[0];
  const neu = ovPick(erlaubt, `${visitKey}|${alt}`);
  return neu ? { alt, neu } : null;
}

/** die Optionen einer Overnight-Begegnung (für den Dialog; ändert nichts) */
export function ovOptionen(encId: string, sim: Sim | null, visitKey = ''): OvOption[] {
  const b = ovDef(encId); if (!b) return [];
  const ohneSim = (o: OvOption): OvOption => (sim ? o : { ...o, disabled: 'Nur im laufenden Kampf' });
  switch (encId) {
    case 'ov-knosp': case 'ov-knosp-2': return [
      ohneSim({ id: 'pfluecken', label: 'Jetzt pflücken', text: '8 % Heilung Sofort' }),
      { id: 'wachsen', label: 'Wachsen lassen', text: '14 % Heilung beim nächsten Kampfsieg' },
    ];
    case 'ov-molli': return [
      ohneSim({ id: 'neu', label: 'Karte neu ziehen', text: 'Eine der nächsten Mutationskarten kostenlos neu ziehen · diesen Kampf 8 % weniger Bewegungstempo' }),
      { id: 'weiter', label: 'Ohne Tausch', text: 'Alles bleibt wie es ist' },
    ];
    case 'ov-russbert': return [
      ohneSim({ id: 'ofen', label: 'Ofen vorheizen', text: '10 % mehr Angriffstempo für die ersten 12 s, danach 12 s 5 % weniger' }),
      ohneSim({ id: 'schutz', label: 'Startschutz', text: '4 % des Maximallebens als kurzer Schild (60 s)' }),
      { id: 'weiter', label: 'Ohne Vorheizen', text: 'Alles bleibt wie es ist' },
    ];
    case 'ov-spiegler': return [
      ohneSim({ id: 'leihe', label: 'Spiegelhaut leihen', text: 'Abgeschwächte Spiegelhaut für diesen Kampf (+1,5 Verteidigung)' }),
      ohneSim({ id: 'wurf', label: 'Spiegelassel markieren', text: 'Einmaliger zusätzlicher Beute-Wurf nach dem Sieg (50 %, kein garantierter Drop)' }),
      { id: 'weiter', label: 'Nur zusehen', text: 'Alles bleibt wie es ist' },
    ];
    case 'ov-boe': case 'ov-boe-2': return [
      ohneSim({ id: 'leihe', label: 'Wind leihen', text: 'Wirbelschuppen + Drehgelenk für diesen Kampf (keine belegten Slots überschrieben)' + (sim && sim.parts.has('set_wirbelschuppen') && sim.parts.has('set_drehgelenk') ? ' · Besitzer: +8 % Angriffstempo' : '') }),
      { id: 'weiter', label: 'Ohne Wind', text: 'Alles bleibt wie es ist' },
    ];
    case 'ov-schatten': return [
      ohneSim({ id: 'licht', label: 'Licht wählen', text: '6 % mehr Schaden, solange du über 70 % Leben hast' }),
      ohneSim({ id: 'schatten', label: 'Schatten wählen', text: '6 % weniger erlittener Schaden, solange du unter 30 % Leben hast' }),
      { id: 'weiter', label: 'Nichts wählen', text: 'Alles bleibt wie es ist' },
    ];
    case 'ov-schraub': {
      const t = ovSchraubTausch(encId, sim, visitKey);
      if (!t) return [{ id: 'behalten', label: 'Behalten', text: 'Kein Tausch möglich' }];
      return [
        ohneSim({ id: 'tauschen', label: 'Tauschen', text: `${t.alt} gegen ${t.neu}` }),
        { id: 'behalten', label: 'Behalten', text: 'Nichts tauschen' },
      ];
    }
    case 'ov-ticktack': return [
      ohneSim({ id: 'tick', label: 'Tick wählen', text: 'Alle 8 s für 1 s +12 % Angriffstempo' }),
      ohneSim({ id: 'tack', label: 'Tack wählen', text: 'Alle 8 s für 1 s 12 % weniger erlittener Schaden' }),
      { id: 'weiter', label: 'Ohne Takt', text: 'Alles bleibt wie es ist' },
    ];
    default: return [];
  }
}

/** eine Option wählen: schreibt die Wahl einmal fest und wendet ihre Wirkung an (idempotent je Besuch) */
export function ovWaehle(encId: string, optionId: string, opts: { sim?: Sim | null; visitKey: string }): OvWahlErgebnis {
  ovEnsure();
  const b = ovDef(encId); if (!b) return { ok: false, grund: 'unbekannt', text: 'Begegnung unbekannt.' };
  const key = ovWahlKey(opts.visitKey, encId);
  if (ovState.wahlen[key]) return { ok: false, grund: 'schon-gewaehlt', text: 'Für diesen Besuch ist schon entschieden.' };
  const opt = ovOptionen(encId, opts.sim ?? null, opts.visitKey).find((o) => o.id === optionId);
  if (!opt) return { ok: false, grund: 'unbekannt', text: 'Diese Wahl gibt es nicht.' };
  if (opt.disabled) return { ok: false, grund: 'gesperrt', text: opt.disabled };
  const sim = opts.sim ?? null;
  let text = '';
  const ov = (s: Sim) => s.ov;
  switch (`${encId}:${optionId}`) {
    case 'ov-knosp:pfluecken': case 'ov-knosp-2:pfluecken': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      for (const bl of sim.blobs) if (bl.alive) {
        const vor = bl.hp, menge = Math.max(1, Math.round(bl.max * 0.08));
        bl.hp = Math.min(bl.max, vor + menge);
        sim.messung?.heilung('Knosp', menge, bl.hp - vor, !bl.main);
      }
      text = 'Gepflückt: +8 % Heilung.';
      break;
    }
    case 'ov-knosp:wachsen': case 'ov-knosp-2:wachsen': {
      ovState.knospHeil = Math.max(ovState.knospHeil, 14);
      text = 'Die Knospe wächst weiter: Der nächste Kampfsieg heilt dich um 14 %.';
      break;
    }
    case 'ov-molli:neu': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      ov(sim).molliNeu = (ov(sim).molliNeu ?? 0) + 1; ov(sim).molliTempo = true;
      text = 'Molli legt eine Karte bereit: einmal kostenlos neu ziehen – dafür diesen Kampf 8 % weniger Bewegungstempo.';
      break;
    }
    case 'ov-russbert:ofen': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      ov(sim).russbert = 'tempo';
      text = 'Der Ofen glüht: 12 s +10 % Angriffstempo, danach 12 s 5 % weniger.';
      break;
    }
    case 'ov-russbert:schutz': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      ov(sim).russbert = 'schild';
      sim.ovStartSchild(4, 60);
      text = 'Startschutz steht: ein Schild von 4 % des Maximallebens (60 s).';
      break;
    }
    case 'ov-spiegler:leihe': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      ov(sim).spiegler = 'leihe'; sim.ovLeih.set('set_spiegelhaut', 1);
      text = 'Der Spiegler leiht dir eine abgeschwächte Spiegelhaut (+1,5 Verteidigung) für diesen Kampf.';
      break;
    }
    case 'ov-spiegler:wurf': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      ov(sim).spiegler = 'wurf';
      text = 'Die Spiegelassel ist markiert: Nach dem Sieg gibt es einen zusätzlichen Beute-Wurf (50 %, kein garantierter Drop).';
      break;
    }
    case 'ov-boe:leihe': case 'ov-boe-2:leihe': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      const besitzer = sim.parts.has('set_wirbelschuppen') && sim.parts.has('set_drehgelenk');
      ov(sim).boe = true; sim.ovLeih.set('set_wirbelschuppen', 1); sim.ovLeih.set('set_drehgelenk', 1);
      if (besitzer) ov(sim).tempoExtra = Math.max(ov(sim).tempoExtra ?? 0, 0.08);
      text = besitzer ? 'Wind geliehen! Als Besitzer startest du mit Rückenwind (+8 % Angriffstempo).' : 'Wind geliehen: Wirbelschuppen und Drehgelenk wirken für diesen Kampf.';
      break;
    }
    case 'ov-schatten:licht': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      ov(sim).schatten = 'schaden';
      text = 'Licht gewählt: +6 % Schaden, solange du über 70 % Leben hast.';
      break;
    }
    case 'ov-schatten:schatten': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      ov(sim).schatten = 'schutz';
      text = 'Schatten gewählt: 6 % weniger erlittener Schaden, solange du unter 30 % Leben hast.';
      break;
    }
    case 'ov-schraub:tauschen': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      const t = ovSchraubTausch(encId, sim, opts.visitKey);
      if (!t) return { ok: false, grund: 'gesperrt', text: 'Kein Tausch möglich.' };
      sim.artefacts.delete(t.alt); sim.artefacts.add(t.neu);
      text = `Getauscht: ${t.alt} gegen ${t.neu}.`;
      break;
    }
    case 'ov-ticktack:tick': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      ov(sim).tick = true; ov(sim).tack = false;
      text = 'Tick gibt den Takt: Alle 8 s für 1 s +12 % Angriffstempo.';
      break;
    }
    case 'ov-ticktack:tack': {
      if (!sim) return { ok: false, grund: 'nur-im-kampf', text: 'Geht nur im Kampf.' };
      ov(sim).tack = true; ov(sim).tick = false;
      text = 'Tack gibt den Schutz: Alle 8 s für 1 s 12 % weniger erlittener Schaden.';
      break;
    }
    case 'ov-molli:weiter': case 'ov-russbert:weiter': case 'ov-spiegler:weiter': case 'ov-boe:weiter': case 'ov-boe-2:weiter':
    case 'ov-schatten:weiter': case 'ov-schraub:behalten': case 'ov-ticktack:weiter':
      text = 'Alles bleibt wie es ist.';
      break;
    default: return { ok: false, grund: 'unbekannt', text: 'Diese Wahl gibt es nicht.' };
  }
  ovState.wahlen[key] = optionId; ovPersist();
  return { ok: true, text };
}

/** einmalig je Sieg: Knosp-Heilung auszahlen und Spieglers zusätzlichen Beute-Wurf würfeln (deterministisch über `sim.rnd`). */
export function ovBeiSieg(sim: Sim): { knosp: number; artefact: ArtefactId | null } {
  ovEnsure();
  let knosp = 0, artefact: ArtefactId | null = null;
  if (ovState.knospHeil > 0) {
    knosp = ovState.knospHeil; ovState.knospHeil = 0; ovPersist();
    for (const b of sim.blobs) if (b.alive) {
      const vor = b.hp, menge = Math.max(1, Math.round(b.max * (knosp / 100)));
      b.hp = Math.min(b.max, vor + menge);
      sim.messung?.heilung('Knosp', menge, b.hp - vor, !b.main);
    }
  }
  if (sim.ov.spiegler === 'wurf') {
    sim.ov.spiegler = undefined;
    const erlaubt = (sim.station?.artefakte ?? []) as ArtefactId[];
    const frei = erlaubt.filter((a) => !sim.artefacts.has(a));
    if (frei.length && sim.rnd() < 0.5) { artefact = frei[Math.floor(sim.rnd() * frei.length)] ?? null; if (artefact) sim.artefacts.add(artefact); }
  }
  return { knosp, artefact };
}

// ---------------------------------------------------------------- reine Faktoren für den Kampf (Sim/heldenkampf lesen sie)
/** Angriffstempo-Faktor aus Begegnungen: Rußbert-Fenster, Tick-Fenster (je 8 s die erste Sekunde) und Zugaben */
export function ovAngriffTempoFaktor(ov: OvLauf | null | undefined, t: number): number {
  if (!ov) return 1;
  let f = 1;
  if (ov.russbert === 'tempo') f *= t < 12 ? 1.1 : t < 24 ? 0.95 : 1;
  if (ov.tick && (t % 8) < 1) f *= 1.12;
  if (ov.tempoExtra) f *= 1 + ov.tempoExtra;
  return f;
}
/** Faktor auf erlittenen Schaden: Schattenhändler unter 30 % Leben und Tacks 1-s-Fenster alle 8 s */
export function ovSchutzFaktor(ov: OvLauf | null | undefined, t: number, hpAnteil: number): number {
  if (!ov) return 1;
  let f = 1;
  if (ov.schatten === 'schutz' && hpAnteil < 0.3) f *= 0.94;
  if (ov.tack && (t % 8) < 1) f *= 0.88;
  return f;
}
/** Faktor auf ausgeteilten Schaden: Schattenhändlers Licht über 70 % Leben */
export function ovSchadenFaktor(ov: OvLauf | null | undefined, hpAnteil: number): number {
  if (!ov) return 1;
  return ov.schatten === 'schaden' && hpAnteil > 0.7 ? 1.06 : 1;
}
/** Faktor auf das Bewegungstempo (Mollis Preis) */
export function ovBewegungFaktor(ov: OvLauf | null | undefined): number {
  return ov?.molliTempo ? 0.92 : 1;
}
