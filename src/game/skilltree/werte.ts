/** Gespräch 6 (Lowkey Skilltree): EINE Stelle für alle Zahlen des neuen Entwicklungssystems.
 * Punktekosten, Höchstzahl, Schwellen und Sonderfähigkeiten – wer balanciert, ändert nur diese Datei. */

/** DNA → dauerhafte Skillpunkte. Die Kosten steigen mit der Zahl der bereits erworbenen Punkte (linear, ganze DNA). */
export const SKILL_PUNKTE = {
  /** höchstens so viele Punkte lassen sich dauerhaft erwerben (mindestens drei Pfade voll = 3 × 70) */
  max: 250,
  /** erster Punkt kostet so viel DNA … */
  start: 20,
  /** … und jeder weitere so viel mehr */
  schritt: 10,
  /** höchstens so viele Punkte auf einmal kaufen (Schutz vor Vertippern) */
  stapel: 10,
} as const;

/** DNA-Kosten des nächsten Punktes, wenn schon `gekauft` Punkte erworben sind (0-basiert) */
export function punktKosten(gekauft: number): number {
  const n = Math.max(0, Math.floor(gekauft));
  return SKILL_PUNKTE.start + SKILL_PUNKTE.schritt * n;
}
/** was `punkte` erworbene Punkte zusammen an DNA gekostet haben */
export function punkteDna(punkte: number): number {
  let s = 0;
  for (let i = 0; i < Math.max(0, Math.floor(punkte)); i++) s += punktKosten(i);
  return s;
}

/** Schwellen der Hybrid-Synergien: so viele Punkte in BEIDEN verbundenen Pfaden.
 * Je Pfad-Paar gibt es drei eigene Hybride – klein ab 5, mittel ab 10, groß ab 15 (alte 15er bleiben unverändert). */
export const HYBRID_SCHWELLEN = { klein: 5, mittel: 10, gross: 15 } as const;
/** alte Konstante = höchste Hybrid-Schwelle (15); die einzelnen Skills tragen ihre Schwelle in `SkillDef.schwelle` */
export const HYBRID_PUNKTE = HYBRID_SCHWELLEN.gross;

/** Alle Werte der situationsabhängigen Fähigkeiten. Anteile 0–1, Zeiten in Sekunden, Maße in m. */
export const SKILL_WERTE = {
  // ---------------------------------------------------------------- Leben
  riesenzelle: {
    /** Schwellen in Vielfachen des Basis-Lebens; nur die höchste erreichte Schwelle gilt */
    schwellen: [
      { ab: 1.5, regen: 0.002 },
      { ab: 2.0, regen: 0.004 },
      { ab: 3.0, regen: 0.007 },
      { ab: 5.0, regen: 0.010 },
    ],
  },
  biomasse: { anteil: 0.03, maxAnteil: 0.03 },
  haeutung: { status: 1 },
  ruhephase: { sekunden: 5, faktor: 2 },
  lazarus: { anteil: 0.20 },

  // ---------------------------------------------------------------- Muskeln
  kampfrausch: { proStapel: 0.01, maxStapel: 10, dauer: 6 },
  eskalation: { proStufe: 0.01, maxStufen: 10 },
  massentraegheit: { proMeter: 0.025, max: 0.25 },
  hinrichtung: { schwelle: 0.15, bonus: 0.15 },
  apex: { jede: 5, anteil: 0.5, radius: 3.2, knock: 6 },

  // ---------------------------------------------------------------- Nerven
  ballistischeSynapsen: { anteil: 0.5 },
  ueberreaktion: { tempo: 0.10, dauer: 2 },
  doppelschaltung: { jede: 10, anteil: 0.40 },
  geschwindigkeitsrausch: { schwelle: 1.5, tempo: 0.10 },
  adrenalin: { proStapel: 0.015, maxStapel: 10, max: 0.15, dauer: 2.5 },

  // ---------------------------------------------------------------- Geist
  manamembran: { schwelle: 0.30, anteil: 0.15 },
  geistesblitz: { mana: 4 },
  ueberladung: { bonus: 0.15 },
  konzentration: { sekunden: 5, bonus: 0.10 },
  overmind: { jede: 3, anteil: 0.5, /** auch Schild-Spezial zählt als geeignet */ schild: true },

  // ---------------------------------------------------------------- Erbgut
  dominantesGen: { bonus: 0.10 },
  evolutionsdruck: { schwelle: 0.30, bonus: 0.25 },
  symbiose: { ab: 2, bonus: 0.08 },
  fehlbildung: { chance: 0.15 },
  chimera: { anteil: 0.40 },

  // ---------------------------------------------------------------- Hybrid-Synergien (15 Punkte: die großen unter „Hybrid-Synergien“)
  koloss: { kante: 0.10, max: 0.06 },
  seelenmembran: { anteil: 0.10 },
  fluchtinstinkt: { schwelle: 0.30, tempo: 0.25 },
  stammzelltherapie: { anteil: 0.10 },
  kinetischeEnergie: { kante: 0.10, max: 0.06 },
  kampfmeditation: { bonus: 0.20 },
  fleischformung: { bonus: 0.25 },
  synapsenfeuer: { sekunden: 0.2 },
  beschleunigteEvolution: { anteil: 0.15 },
  genmanipulation: { neu: 1 },

  // ---------------------------------------------------------------- Hybride ab 5 Punkten (klein)
  zellkraft: { schwelle: 0.70, bonus: 0.03 },
  schnellkonter: { dauer: 2.5, tempo: 0.04 },
  funkenschlag: { mana: 1 },
  mutationsfunke: { mana: 8 },
  heilimpuls: { dauer: 4, bonus: 0.04 },
  ausweichdrang: { schwelle: 0.50, tempo: 0.06 },
  fokusfaden: { bonus: 0.05 },
  flinkesErbe: { anteil: 0.04 },
  manadhaut: { anteil: 0.02 },
  organkraft: { bonus: 0.06 },

  // ---------------------------------------------------------------- Hybride ab 10 Punkten (mittel)
  kampfreserve: { schwelle: 0.50, bonus: 0.04, tempo: 0.02 },
  jagdfieber: { dauer: 3, tempo: 0.05, lauf: 0.05 },
  synapsensturm: { mana: 2, cd: 0.05 },
  erkenntnisschub: { mana: 12, heilung: 0.02 },
  lebensdrang: { dauer: 4, tempo: 0.06, lauf: 0.04 },
  instinktschub: { schwelle: 0.40, tempo: 0.10, angriff: 0.05 },
  geisteshieb: { bonus: 0.10, tempo: 0.04, dauer: 2.5 },
  rascherWandel: { anteil: 0.06, tempo: 0.03 },
  seelenfluss: { anteil: 0.05 },
  fleischkraft: { bonus: 0.12 },
} as const;
