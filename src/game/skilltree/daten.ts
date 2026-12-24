/** Gespräch 6 (Lowkey Skilltree): der komplette neue Entwicklungsbaum – 5 Pfade, 100 Pfad-Skills, 30 Hybrid-Synergien.
 *
 * Aufbau je Pfad (70 investierbare Ränge):
 *   10 passive Skills × 5 Ränge      = 50   (kleine Kreise, einfache Werte)
 *    5 Spezialisierungen × 3 Ränge   = 15   (größere Kreise, Werte-Mix)
 *    3 besondere Synergien × 1 Rang  =  3   (Sechsecke, situationsabhängig)
 *    2 ultimative Evolutionen × 1    =  2   (große pulsierende Zellkerne)
 * Dazu je zwei Pfaden drei Hybrid-Synergien × 1 Rang: ab 5 Punkten (klein), ab 10 Punkten (mittel) und ab 15 Punkten (groß)
 * in beiden verbundenen Pfaden – 10 Pfad-Paare × 3 = 30 Hybride. Gesamt: 130 Skills, 380 Ränge. Die alten Knoten-IDs (membran … urahn) leben als passive Skills weiter; alte Spielstände
 * werden in src/game/evolution.ts übernommen.
 *
 * Koordinaten (`lage`) sind Netz-Einheiten um den Zellkern (0,0), y nach unten. Jeder Knoten hat einen freien Platz, die
 * Prüfung (tools/skilltree-check.mts) rechnet nach, dass sich keine zwei Knoten überlappen. */
import { HYBRID_PUNKTE, SKILL_WERTE } from './werte.ts';

// ---------------------------------------------------------------- Werte (Stat-Boni)
export type EvoWert = 'leben' | 'panzer' | 'heilung' | 'heilmenge' | 'heilcd' | 'str' | 'agi' | 'int' | 'mana' | 'abkling' | 'tempo' | 'lauf' | 'krit' | 'ep' | 'mutation';
export const EVO_WERTE: readonly EvoWert[] = ['leben', 'panzer', 'heilung', 'heilmenge', 'heilcd', 'str', 'agi', 'int', 'mana', 'abkling', 'tempo', 'lauf', 'krit', 'ep', 'mutation'];
/** wie ein Wert heißt und gezählt wird: 'prozent' = Anteil (0,03 = +3 %), 'pkt' = Prozentpunkte (Krit), 'punkte' = Punkte (Panzer) */
export const EVO_WERT_INFO: Readonly<Record<EvoWert, { name: string; art: 'prozent' | 'pkt' | 'punkte' }>> = {
  leben: { name: 'Leben', art: 'prozent' },
  panzer: { name: 'Panzer', art: 'punkte' },
  heilung: { name: 'Heilung', art: 'prozent' },
  heilmenge: { name: 'Heilmenge', art: 'prozent' },
  heilcd: { name: 'Heil-Abklingzeit', art: 'prozent' },
  str: { name: 'Stärke', art: 'prozent' },
  agi: { name: 'Beweglichkeit', art: 'prozent' },
  int: { name: 'Intelligenz', art: 'prozent' },
  mana: { name: 'Mana', art: 'prozent' },
  abkling: { name: 'Abklingzeit', art: 'prozent' },
  tempo: { name: 'Angriffstempo', art: 'prozent' },
  lauf: { name: 'Lauftempo', art: 'prozent' },
  krit: { name: 'Krit', art: 'pkt' },
  ep: { name: 'Erfahrung', art: 'prozent' },
  mutation: { name: 'Mutationsschaden', art: 'prozent' },
};
export type EvoBoni = Record<EvoWert, number>;
export const keineEvo = (): EvoBoni => ({ leben: 0, panzer: 0, heilung: 0, heilmenge: 0, heilcd: 0, str: 0, agi: 0, int: 0, mana: 0, abkling: 0, tempo: 0, lauf: 0, krit: 0, ep: 0, mutation: 0 });
/** Abklingzeit höchstens so viel kürzer (Sicherung gegen Endlos-Spam) */
export const EVO_GRENZEN = { abkling: 0.5, heilcd: 0.5 } as const;

// ---------------------------------------------------------------- Pfade
export type PfadId = 'zellwand' | 'muskel' | 'nerven' | 'geist' | 'erbgut';
export interface ZweigDef {
  id: PfadId; name: string;
  /** worum es geht, zwei, drei Wörter */
  kurz: string;
  farbe: string;
  /** Richtung vom Kern in Grad (0 = rechts, −90 = oben) */
  winkel: number;
  symbol: string;
}
export const ZWEIGE: readonly ZweigDef[] = [
  { id: 'zellwand', name: 'Leben', kurz: 'Leben und Schutz', farbe: '#46e07a', winkel: -90, symbol: 'herz' },
  { id: 'muskel', name: 'Muskeln', kurz: 'Stärke und Wucht', farbe: '#ffb02e', winkel: -18, symbol: 'faust' },
  { id: 'nerven', name: 'Nerven', kurz: 'Tempo und Krit', farbe: '#3ee8d0', winkel: 54, symbol: 'blitz' },
  { id: 'geist', name: 'Geist', kurz: 'Mana und Spezial', farbe: '#b98aff', winkel: 126, symbol: 'auge' },
  { id: 'erbgut', name: 'Erbgut', kurz: 'Erfahrung und Erbe', farbe: '#ff7ab0', winkel: 198, symbol: 'dna' },
];

export type SkillArt = 'passiv' | 'spez' | 'synergie' | 'ultimativ' | 'hybrid';
export const SKILL_ART_INFO: Readonly<Record<SkillArt, { name: string; mehrzahl: string }>> = {
  passiv: { name: 'Passiv', mehrzahl: 'Passive' },
  spez: { name: 'Spezialisierung', mehrzahl: 'Spezialisierungen' },
  synergie: { name: 'Synergie', mehrzahl: 'Synergien' },
  ultimativ: { name: 'Ultimative Evolution', mehrzahl: 'Ultimative Evolutionen' },
  hybrid: { name: 'Hybrid-Synergie', mehrzahl: 'Hybrid-Synergien' },
};

export interface SkillVoraus { id: string; rang: number }
export interface SkillDef {
  id: string;
  pfad: PfadId | 'hybrid';
  /** bei Hybrid-Synergien: die beiden verbundenen Pfade */
  paar?: readonly [PfadId, PfadId];
  /** bei Hybrid-Synergien: so viele Punkte in BEIDEN verbundenen Pfaden (5, 10 oder 15) */
  schwelle?: number;
  art: SkillArt;
  name: string;
  /** ein, zwei Sätze fürs Detailblatt */
  text: string;
  /** Höchstrang (Passive 5, Spez 3, Synergie/Ultimativ/Hybrid 1) */
  rang: number;
  /** was JEDER Rang an Werten gibt (leer bei Situations-Skills) */
  wirkung: Readonly<Partial<EvoBoni>>;
  voraus: readonly SkillVoraus[];
  /** Platz im Zellnetz */
  lage: { x: number; y: number };
  /** Aktivierungsbedingung in Alltagswörtern */
  bedingung: string;
  symbol: string;
  /** false = Effekt noch nicht im Kampf gebaut → nicht kaufbar */
  implementiert: boolean;
  /** Schlüssel für die Kampf-Logik (src/game/skilltree/lauf.ts), missing bei reinen Werte-Skills */
  effekt?: string;
}

// ---------------------------------------------------------------- Platzierung
const RAD = Math.PI / 180;
/** lokale Pfad-Koordinaten (u = nach außen, v = seitlich) in Netz-Einheiten je Kunst */
const PLATZ = {
  passiv: [[185, -58], [185, 0], [185, 58], [255, -87], [255, -29], [255, 29], [255, 87], [325, -58], [325, 0], [325, 58]],
  spez: [[392, -62], [392, 62], [462, -105], [462, 0], [462, 105]],
  synergie: [[540, -80], [540, 0], [540, 80]],
  ultimativ: [[636, -105], [636, 105]],
} as const;
function pfadLage(pfad: PfadId, u: number, v: number): { x: number; y: number } {
  const a = (ZWEIGE.find((z) => z.id === pfad)!.winkel) * RAD, c = Math.cos(a), s = Math.sin(a);
  return { x: Math.round(c * u - s * v), y: Math.round(s * u + c * v) };
}
const POLAR = (winkel: number, r: number) => ({ x: Math.round(Math.cos(winkel * RAD) * r), y: Math.round(Math.sin(winkel * RAD) * r) });

/** Beschreibungen der Situations-Skills aus den Werten ableiten, damit Text und Zahl nie auseinanderlaufen */
const pz = (v: number) => `${Math.round(v * 1000) / 10} %`;
const S = SKILL_WERTE;

interface Roh { id: string; name: string; text: string; wirkung?: Partial<EvoBoni>; voraus?: [string, number][]; bedingung?: string; symbol?: string; effekt?: string; impl?: boolean; paar?: [PfadId, PfadId] }

/** baut die Knoten eines Pfads: Passive (10), Spez (5), Synergien (3), Ultimatives (2) in dieser Reihenfolge */
function bauePfad(pfad: PfadId, passiv: Roh[], spez: Roh[], syn: Roh[], ult: Roh[]): SkillDef[] {
  const symb = ZWEIGE.find((z) => z.id === pfad)!.symbol;
  const mache = (art: SkillArt, roh: Roh, lage: { x: number; y: number }, rang: number): SkillDef => ({
    id: roh.id, pfad, art, name: roh.name, text: roh.text, rang, wirkung: roh.wirkung ?? {}, voraus: (roh.voraus ?? []).map(([id, r]) => ({ id, rang: r })),
    lage, bedingung: roh.bedingung ?? 'Immer aktiv', symbol: roh.symbol ?? (art === 'ultimativ' ? 'kern' : art === 'synergie' ? 'netz' : symb),
    implementiert: roh.impl !== false, effekt: roh.effekt,
  });
  const out: SkillDef[] = [];
  passiv.forEach((r, i) => { const [u, v] = PLATZ.passiv[i]; out.push(mache('passiv', r, pfadLage(pfad, u, v), 5)); });
  spez.forEach((r, i) => { const [u, v] = PLATZ.spez[i]; out.push(mache('spez', r, pfadLage(pfad, u, v), 3)); });
  syn.forEach((r, i) => { const [u, v] = PLATZ.synergie[i]; out.push(mache('synergie', r, pfadLage(pfad, u, v), 1)); });
  ult.forEach((r, i) => { const [u, v] = PLATZ.ultimativ[i]; out.push(mache('ultimativ', r, pfadLage(pfad, u, v), 1)); });
  return out;
}

// ---------------------------------------------------------------- Die 5 Pfade (alte IDs bleiben erhalten)
const LEBEN: Roh[] = [
  { id: 'membran', name: 'Dicke Membran', text: 'Eine festere Zellhaut: mehr Leben.', wirkung: { leben: 0.03 }, symbol: 'schild' },
  { id: 'selbstheilung', name: 'Selbstheilung', text: 'Wunden schließen sich schneller: mehr Heilung pro Sekunde.', wirkung: { heilung: 0.015 }, symbol: 'heilung' },
  { id: 'chitin', name: 'Chitinplatten', text: 'Harte Plättchen in der Haut nehmen jedem Treffer etwas weg.', wirkung: { panzer: 0.05 }, symbol: 'schild' },
  { id: 'verdichtung', name: 'Zellverdichtung', text: 'Mehr Zellen auf gleichem Raum: noch mehr Leben.', wirkung: { leben: 0.008 }, voraus: [['membran', 2]] },
  { id: 'heilknopf', name: 'Starke Heilung', text: 'Dein Heil-Knopf heilt mehr Leben und lädt schneller wieder auf.', wirkung: { heilmenge: 0.04, heilcd: 0.02 }, voraus: [['selbstheilung', 1]], symbol: 'heilung' },
  { id: 'fettreserve', name: 'Fettreserve', text: 'Gespeicherte Vorräte polstern den Blob von innen: etwas mehr Leben.', wirkung: { leben: 0.005 }, voraus: [['selbstheilung', 1]] },
  { id: 'wundverschluss', name: 'Wundverschluss', text: 'Zähe Fäden ziehen Wunden zu und verstärken jede Heilung.', wirkung: { heilung: 0.01, heilmenge: 0.02 }, voraus: [['chitin', 1]] },
  { id: 'urhuelle', name: 'Urhülle', text: 'Die älteste Schutzschicht: mehr Leben und stärkere Heilung.', wirkung: { leben: 0.009, heilung: 0.01 }, voraus: [['verdichtung', 2], ['heilknopf', 1]] },
  { id: 'membranschaum', name: 'Membranschaum', text: 'Schaumige Doppelmembran: wehrt Treffer ab und trägt Leben.', wirkung: { panzer: 0.05, leben: 0.005 }, voraus: [['fettreserve', 2], ['wundverschluss', 1]] },
  { id: 'zellteilung', name: 'Zellteilung', text: 'Regelmäßige Teilung hält den Blob voller Leben.', wirkung: { leben: 0.006 }, voraus: [['wundverschluss', 2]] },
];
const LEBEN_SPEC: Roh[] = [
  { id: 'regenerationskammer', name: 'Regenerationskammer', text: 'Eine Kammer voller heilender Zellen: schnellere und etwas stärkere Heilung.', wirkung: { heilung: 0.008, leben: 0.005 }, voraus: [['urhuelle', 1]] },
  { id: 'schildhuelle', name: 'Schildhülle', text: 'Verdickte Außenhaut in Schichten: mehr Panzer und Leben.', wirkung: { panzer: 0.05, leben: 0.008 }, voraus: [['membranschaum', 2]] },
  { id: 'heilquelle', name: 'Heilquelle', text: 'Dein Heilknopf gibt mehr Leben und ist schneller wieder bereit.', wirkung: { heilmenge: 0.02, heilcd: 0.012 }, voraus: [['heilknopf', 2]] },
  { id: 'zellvorrat', name: 'Zellvorrat', text: 'Ein großer Vorrat an Zellen: mehr Leben und laufende Heilung.', wirkung: { leben: 0.009, heilung: 0.005 }, voraus: [['zellteilung', 2]] },
  { id: 'notfallreserve', name: 'Notfallreserve', text: 'Für schwere Treffer: Leben und ein Stück Panzer.', wirkung: { leben: 0.006, panzer: 0.05 }, voraus: [['urhuelle', 2]] },
];
const LEBEN_SYN: Roh[] = [
  { id: 'biomasse', name: 'Überschüssige Biomasse', text: `Überschüssige Biomasse: ${pz(S.biomasse.anteil)} überschüssiger Heilung werden zu einem Schild. Maximal ${pz(S.biomasse.maxAnteil)} der maximalen HP.`, voraus: [['heilquelle', 1]], bedingung: 'Wenn Heilung das volle Leben übersteigt', effekt: 'biomasse' },
  { id: 'haeutung', name: 'Häutung', text: 'Bei vollständiger Zerstörung eines Schildes wird ein negativer Statuseffekt entfernt.', voraus: [['schildhuelle', 1], ['zellvorrat', 1]], bedingung: 'Wenn dein Schild vollständig zerbricht', effekt: 'haeutung' },
  { id: 'ruhephase', name: 'Ruhephase', text: `Nach ${S.ruhephase.sekunden} Sekunden ohne Schaden verdoppelt sich die natürliche Regeneration.`, voraus: [['notfallreserve', 1], ['regenerationskammer', 1]], bedingung: `Ab ${S.ruhephase.sekunden} s ohne erlittenen Schaden`, effekt: 'ruhephase' },
];
const LEBEN_ULT: Roh[] = [
  { id: 'riesenzelle', name: 'Riesenzelle', text: `Ab ${pz(S.riesenzelle.schwellen[0].ab)} Basis-HP regeneriert UMA ${pz(S.riesenzelle.schwellen[0].regen)} HP/Sek., ab ${pz(S.riesenzelle.schwellen[1].ab)} ${pz(S.riesenzelle.schwellen[1].regen)}, ab ${pz(S.riesenzelle.schwellen[2].ab)} ${pz(S.riesenzelle.schwellen[2].regen)}, ab ${pz(S.riesenzelle.schwellen[3].ab)} ${pz(S.riesenzelle.schwellen[3].regen)}. Nur die höchste erreichte Schwelle gilt.`, voraus: [['biomasse', 1], ['ruhephase', 1]], bedingung: 'Ab 150 / 200 / 300 / 500 % Basis-Leben', effekt: 'riesenzelle' },
  { id: 'lazarus', name: 'Lazarus', text: `Einmal pro Run nach einem tödlichen Treffer mit ${pz(S.lazarus.anteil)} HP wiederbeleben.`, voraus: [['haeutung', 1], ['ruhephase', 1]], bedingung: 'Einmal pro Run, bei einem tödlichen Treffer', effekt: 'lazarus' },
];

const MUSKELN: Roh[] = [
  { id: 'faserbuendel', name: 'Faserbündel', text: 'Mehr Muskelfasern: mehr Stärke.', wirkung: { str: 0.012 } },
  { id: 'wucht', name: 'Wuchtmuskel', text: 'Mutationen schlagen kräftiger zu.', wirkung: { mutation: 0.015 }, symbol: 'flamme' },
  { id: 'zaehfasern', name: 'Zähe Fasern', text: 'Muskeln, die viel aushalten: etwas mehr Leben.', wirkung: { leben: 0.005 } },
  { id: 'kraftfasern', name: 'Kraftfasern', text: 'Dicke, schnelle Fasern: noch mehr Stärke.', wirkung: { str: 0.012 }, voraus: [['faserbuendel', 2]] },
  { id: 'urkraft', name: 'Urkraft-Gen', text: 'Ein uraltes Kraft-Gen: Stärke und Mutationsschaden.', wirkung: { str: 0.007, mutation: 0.008 }, voraus: [['wucht', 1]], symbol: 'flamme' },
  { id: 'sehnenstrang', name: 'Sehnenstrang', text: 'Feste Sehnen übertragen jede Bewegung in Kraft.', wirkung: { str: 0.007 }, voraus: [['zaehfasern', 1]] },
  { id: 'muskelgedaechtnis', name: 'Muskelgedächtnis', text: 'Der Körper erinnert sich an jeden Schlag: stärkere Mutationen.', wirkung: { mutation: 0.01 }, voraus: [['wucht', 1]], symbol: 'flamme' },
  { id: 'druckkammer', name: 'Druckkammer', text: 'Aufgestaute Spannung: Stärke und ein Polster Leben.', wirkung: { str: 0.007, leben: 0.005 }, voraus: [['kraftfasern', 2]] },
  { id: 'schnellkraft', name: 'Schnellkraft', text: 'Fasern, die blitzschnell zupacken: mehr Angriffstempo.', wirkung: { tempo: 0.006 }, voraus: [['urkraft', 1], ['sehnenstrang', 1]] },
  { id: 'bisskraft', name: 'Bisskraft', text: 'Zupackende Muskeln: Stärke und Mutationsschaden.', wirkung: { str: 0.007, mutation: 0.008 }, voraus: [['muskelgedaechtnis', 2]] },
];
const MUSKELN_SPEC: Roh[] = [
  { id: 'wutmuskel', name: 'Wutmuskel', text: 'Aufgerichtete Kampfmuskeln: mehr Stärke und Mutationsschaden.', wirkung: { str: 0.014, mutation: 0.013 }, voraus: [['druckkammer', 1]] },
  { id: 'panzerfaust', name: 'Panzerfaust', text: 'Gehärtete Schlagflächen: Stärke und ein Stück Panzer.', wirkung: { str: 0.012, panzer: 0.05 }, voraus: [['urkraft', 1]] },
  { id: 'beschleuniger', name: 'Beschleuniger', text: 'Ein zweiter Antrieb: mehr Angriffs- und Lauftempo.', wirkung: { tempo: 0.008, lauf: 0.012 }, voraus: [['schnellkraft', 2]] },
  { id: 'massenmuskel', name: 'Massenmuskel', text: 'Masse, die trägt und schlägt: mehr Leben und Stärke.', wirkung: { leben: 0.008, str: 0.012 }, voraus: [['druckkammer', 2]] },
  { id: 'reflexmuskel', name: 'Reflexmuskel', text: 'Fein abgestimmte Fasern: Beweglichkeit und Angriffstempo.', wirkung: { agi: 0.012, tempo: 0.006 }, voraus: [['bisskraft', 2]] },
];
const MUSKELN_SYN: Roh[] = [
  { id: 'eskalation', name: 'Eskalation', text: `Aufeinanderfolgende Angriffe auf dasselbe Ziel erhöhen den Schaden um jeweils ${pz(S.eskalation.proStufe)}. Maximum ${pz(S.eskalation.maxStufen * S.eskalation.proStufe)}.`, voraus: [['wutmuskel', 1], ['panzerfaust', 1]], bedingung: 'Bei Treffern auf dasselbe Ziel in Folge', effekt: 'eskalation' },
  { id: 'massentraegheit', name: 'Massenträgheit', text: `Zurückgelegte Distanz verstärkt den nächsten Tackle um maximal ${pz(S.massentraegheit.max)}.`, voraus: [['beschleuniger', 1]], bedingung: 'Nach zurückgelegtem Weg, beim nächsten Tackle', effekt: 'massentraegheit' },
  { id: 'hinrichtung', name: 'Hinrichtung', text: `${pz(S.hinrichtung.bonus)} mehr Schaden gegen Gegner unter ${pz(S.hinrichtung.schwelle)} HP.`, voraus: [['panzerfaust', 1], ['reflexmuskel', 1]], bedingung: 'Gegner unter 15 % Leben', effekt: 'hinrichtung' },
];
const MUSKELN_ULT: Roh[] = [
  { id: 'kampfrausch', name: 'Kampfrausch', text: `Besiegte Gegner gewähren kurzzeitig ${pz(S.kampfrausch.proStapel)} Schaden. Maximal zehn Stapel.`, voraus: [['eskalation', 1], ['massentraegheit', 1]], bedingung: 'Je besiegtem Gegner, 6 s lang (10 Stapel)', effekt: 'kampfrausch' },
  { id: 'apex', name: 'Apex Predator', text: 'Jeder fünfte Tackle erzeugt eine Schockwelle.', voraus: [['hinrichtung', 1], ['eskalation', 1]], bedingung: 'Jeder 5. Tackle-Treffer', effekt: 'apex' },
];

const NERVEN: Roh[] = [
  { id: 'reflexbahn', name: 'Reflexbahnen', text: 'Schnellere Leitungen: mehr Beweglichkeit.', wirkung: { agi: 0.012 } },
  { id: 'zuckfasern', name: 'Zuckfasern', text: 'Der Blob holt schneller aus: mehr Angriffstempo.', wirkung: { tempo: 0.008 } },
  { id: 'sinneszellen', name: 'Sinneszellen', text: 'Schwachstellen fallen ins Auge: öfter kritische Treffer.', wirkung: { krit: 0.006 }, symbol: 'auge' },
  { id: 'synapsen', name: 'Schnelle Synapsen', text: 'Die Beine hören schneller zu: mehr Lauftempo.', wirkung: { lauf: 0.02 }, voraus: [['reflexbahn', 2]] },
  { id: 'blitzreflex', name: 'Blitzreflex', text: 'Alles auf einmal: Angriffstempo und Krit.', wirkung: { tempo: 0.006, krit: 0.003 }, voraus: [['zuckfasern', 1]] },
  { id: 'axonschutz', name: 'Axonschutz', text: 'Isolierte Nervenbahnen: Beweglichkeit und etwas Leben.', wirkung: { agi: 0.007, leben: 0.005 }, voraus: [['reflexbahn', 1]] },
  { id: 'feinmotorik', name: 'Feinmotorik', text: 'Präzise Bewegungen: Angriffstempo und Krit.', wirkung: { tempo: 0.005, krit: 0.003 }, voraus: [['sinneszellen', 1]] },
  { id: 'gleichgewicht', name: 'Gleichgewicht', text: 'Sicherer Stand: mehr Lauftempo und Beweglichkeit.', wirkung: { lauf: 0.012, agi: 0.005 }, voraus: [['synapsen', 2]] },
  { id: 'reizfilter', name: 'Reizfilter', text: 'Nur das Wichtige kommt durch: öfter kritische Treffer.', wirkung: { krit: 0.006 }, voraus: [['blitzreflex', 1], ['axonschutz', 1]], symbol: 'auge' },
  { id: 'reaktionskette', name: 'Reaktionskette', text: 'Ein Reiz zündet den nächsten: Angriffstempo und Beweglichkeit.', wirkung: { tempo: 0.005, agi: 0.007 }, voraus: [['feinmotorik', 2]] },
];
const NERVEN_SPEC: Roh[] = [
  { id: 'blitzbahn', name: 'Blitzbahn', text: 'Kurze Wege für jeden Reiz: Angriffstempo und Beweglichkeit.', wirkung: { tempo: 0.008, agi: 0.012 }, voraus: [['gleichgewicht', 1]] },
  { id: 'zielsucher', name: 'Zielsucher', text: 'Ein Nervennetz für den einen Punkt: mehr Krit und Beweglichkeit.', wirkung: { krit: 0.006, agi: 0.007 }, voraus: [['reizfilter', 1]] },
  { id: 'flinkbeine', name: 'Flinkbeine', text: 'Leichte, schnelle Beine: mehr Lauftempo und Beweglichkeit.', wirkung: { lauf: 0.02, agi: 0.007 }, voraus: [['gleichgewicht', 2]] },
  { id: 'feuerwerk', name: 'Feuerwerk', text: 'Jeder Treffer zündet Funken: Angriffstempo und Krit.', wirkung: { tempo: 0.006, krit: 0.003 }, voraus: [['reaktionskette', 2]] },
  { id: 'ausweichnerv', name: 'Ausweichnerv', text: 'Ein Nerv nur für den Sprung zur Seite: Lauftempo und Leben.', wirkung: { lauf: 0.012, leben: 0.005 }, voraus: [['reizfilter', 2]] },
];
const NERVEN_SYN: Roh[] = [
  { id: 'ballistischeSynapsen', name: 'Ballistische Synapsen', text: `${pz(S.ballistischeSynapsen.anteil)} des zusätzlichen Bewegungstempos werden als zusätzliche Projektilgeschwindigkeit gewährt.`, voraus: [['blitzbahn', 1], ['flinkbeine', 1]], bedingung: 'Bei Schüssen, mit mehr Tempo als der Grundwert', effekt: 'ballistischeSynapsen' },
  { id: 'ueberreaktion', name: 'Überreaktion', text: `Kritische Treffer erhöhen das Bewegungstempo für ${S.ueberreaktion.dauer} Sekunden um ${pz(S.ueberreaktion.tempo)}.`, voraus: [['zielsucher', 1]], bedingung: 'Nach einem kritischen Treffer, 2 s', effekt: 'ueberreaktion' },
  { id: 'geschwindigkeitsrausch', name: 'Geschwindigkeitsrausch', text: `Ab ${pz(S.geschwindigkeitsrausch.schwelle)} Basisbewegungstempo zusätzlich ${pz(S.geschwindigkeitsrausch.tempo)} Angriffsgeschwindigkeit.`, voraus: [['flinkbeine', 1], ['feuerwerk', 1]], bedingung: 'Ab 150 % des Grund-Bewegungstempos', effekt: 'geschwindigkeitsrausch' },
];
const NERVEN_ULT: Roh[] = [
  { id: 'doppelschaltung', name: 'Doppelschaltung', text: `Jeder zehnte Primärangriff wird mit ${pz(S.doppelschaltung.anteil)} Schaden wiederholt.`, voraus: [['ballistischeSynapsen', 1], ['ueberreaktion', 1]], bedingung: 'Jeder 10. Primärangriff', effekt: 'doppelschaltung' },
  { id: 'adrenalin', name: 'Adrenaline Rush', text: `Aufeinanderfolgende Treffer erhöhen das Angriffstempo um maximal ${pz(S.adrenalin.max)}.`, voraus: [['ueberreaktion', 1], ['geschwindigkeitsrausch', 1]], bedingung: 'Je Treffer in Folge, bis 10 Stapel', effekt: 'adrenalin' },
];

const GEIST: Roh[] = [
  { id: 'denkknoten', name: 'Denkknoten', text: 'Ein zweites kleines Hirn: mehr Intelligenz (stärkeres Spezial, schneller Mana).', wirkung: { int: 0.008 } },
  { id: 'manadruese', name: 'Manadrüse', text: 'Eine Drüse, die Mana speichert: mehr Mana.', wirkung: { mana: 0.013 } },
  { id: 'fokus', name: 'Fokus', text: 'Der Spezialangriff ist schneller wieder bereit.', wirkung: { abkling: 0.005 } },
  { id: 'gedankennetz', name: 'Gedankennetz', text: 'Viele Knoten denken zusammen: noch mehr Intelligenz.', wirkung: { int: 0.008 }, voraus: [['manadruese', 1]] },
  { id: 'schwarmgeist', name: 'Schwarmgeist', text: 'Das Wissen aller Blobs: etwas Mana und kürzere Abklingzeit.', wirkung: { mana: 0.008, abkling: 0.003 }, voraus: [['gedankennetz', 2]] },
  { id: 'traumfokus', name: 'Traumfokus', text: 'Im Halbschlaf ordnen sich Gedanken: mehr Intelligenz.', wirkung: { int: 0.003 }, voraus: [['denkknoten', 1]] },
  { id: 'manapumpe', name: 'Manapumpe', text: 'Pumpt Mana aus dem Gewebe: mehr Mana.', wirkung: { mana: 0.008 }, voraus: [['manadruese', 1]] },
  { id: 'ruhefokus', name: 'Ruhefokus', text: 'Innere Ruhe verkürzt die Abklingzeit der Spezialfähigkeit.', wirkung: { abkling: 0.003 }, voraus: [['gedankennetz', 2]] },
  { id: 'meditationskammer', name: 'Meditationskammer', text: 'Ein stiller Ort im Kopf: Intelligenz und Mana.', wirkung: { int: 0.003, mana: 0.005 }, voraus: [['schwarmgeist', 1], ['traumfokus', 1]] },
  { id: 'willenskraft', name: 'Willenskraft', text: 'Ein fester Wille hält den Manastrom: Mana und Abklingzeit.', wirkung: { mana: 0.006, abkling: 0.002 }, voraus: [['manapumpe', 2]] },
];
const GEIST_SPEC: Roh[] = [
  { id: 'tiefenmane', name: 'Tiefenmane', text: 'Ein tiefer Manavolumen: viel Mana und Intelligenz.', wirkung: { mana: 0.015, int: 0.005 }, voraus: [['meditationskammer', 1]] },
  { id: 'schnelldenker', name: 'Schnelldenker', text: 'Gedanken überholen sich: Intelligenz und kürzere Abklingzeit.', wirkung: { int: 0.007, abkling: 0.006 }, voraus: [['ruhefokus', 1]] },
  { id: 'spezialkern', name: 'Spezialkern', text: 'Ein Kern nur für Spezialfähigkeiten: Intelligenz, Mana und Abklingzeit.', wirkung: { int: 0.005, mana: 0.008, abkling: 0.003 }, voraus: [['meditationskammer', 2]] },
  { id: 'wissensspeicher', name: 'Wissensspeicher', text: 'Gelerntes bleibt hängen: mehr Erfahrung und Intelligenz.', wirkung: { ep: 0.008, int: 0.003 }, voraus: [['traumfokus', 2]] },
  { id: 'fokusaura', name: 'Fokusaura', text: 'Ruhe strahlt auf den ganzen Blob: kürzere Abklingzeit und stärkere Heilung.', wirkung: { abkling: 0.008, heilmenge: 0.02 }, voraus: [['ruhefokus', 2]] },
];
const GEIST_SYN: Roh[] = [
  { id: 'geistesblitz', name: 'Geistesblitz', text: `Kritische Treffer regenerieren ${S.geistesblitz.mana} Mana.`, voraus: [['schnelldenker', 1]], bedingung: 'Bei kritischen Treffern', effekt: 'geistesblitz' },
  { id: 'ueberladung', name: 'Überladung', text: `Bei vollem Mana sind Spezialfähigkeiten ${pz(S.ueberladung.bonus)} stärker.`, voraus: [['tiefenmane', 1]], bedingung: 'Spezial bei vollem Mana', effekt: 'ueberladung' },
  { id: 'konzentration', name: 'Konzentration', text: `Nach ${S.konzentration.sekunden} Sekunden ohne Spezialfähigkeit ist die nächste Aktivierung ${pz(S.konzentration.bonus)} stärker.`, voraus: [['fokusaura', 1]], bedingung: 'Ab 5 s ohne Spezialfähigkeit', effekt: 'konzentration' },
];
const GEIST_ULT: Roh[] = [
  { id: 'manamembran', name: 'Manamembran', text: `Unter ${pz(S.manamembran.schwelle)} HP können bis zu ${pz(S.manamembran.anteil)} des eingehenden Schadens durch Mana absorbiert werden.`, voraus: [['ueberladung', 1], ['geistesblitz', 1]], bedingung: 'Unter 30 % Leben', effekt: 'manamembran' },
  { id: 'overmind', name: 'Overmind', text: `Jede dritte geeignete Spezialfähigkeit wird mit halber Stärke wiederholt.`, voraus: [['konzentration', 1], ['ueberladung', 1]], bedingung: 'Jede 3. Spezialfähigkeit', effekt: 'overmind' },
];

const ERBGUT: Roh[] = [
  { id: 'lernzellen', name: 'Lernzellen', text: 'Der Blob lernt schneller: mehr Erfahrung je Gegner.', wirkung: { ep: 0.004 } },
  { id: 'anpassung', name: 'Anpassung', text: 'Mutationen wachsen besser an: mehr Mutationsschaden.', wirkung: { mutation: 0.013 } },
  { id: 'erbgedaechtnis', name: 'Erbgedächtnis', text: 'Erinnerungen der Vorfahren: noch mehr Erfahrung.', wirkung: { ep: 0.004 } },
  { id: 'stammzellen', name: 'Stammzellen', text: 'Zellen, die alles werden können: etwas Stärke, Beweglichkeit und Intelligenz.', wirkung: { str: 0.007, agi: 0.007, int: 0.003 }, voraus: [['lernzellen', 2]] },
  { id: 'urahn', name: 'Erbe des Urahns', text: 'Das Erbe des ersten Blobs: Erfahrung und etwas Leben.', wirkung: { ep: 0.003, leben: 0.005 }, voraus: [['anpassung', 1]] },
  { id: 'genarchiv', name: 'Genarchiv', text: 'Jede Erfahrung wird archiviert: mehr Erfahrung.', wirkung: { ep: 0.003 }, voraus: [['lernzellen', 1]] },
  { id: 'mutationsdruck', name: 'Mutationsdruck', text: 'Der Erbcode drängt nach Veränderung: stärkere Mutationen.', wirkung: { mutation: 0.008 }, voraus: [['anpassung', 1]] },
  { id: 'anpassungsgabe', name: 'Anpassungsgabe', text: 'Der Körper passt sich an jede Lage an: Stärke und Beweglichkeit.', wirkung: { str: 0.007, agi: 0.005 }, voraus: [['stammzellen', 1]] },
  { id: 'instinktcode', name: 'Instinktcode', text: 'Uralte Instinkte: mehr Intelligenz.', wirkung: { int: 0.004 }, voraus: [['urahn', 1], ['genarchiv', 1]] },
  { id: 'wandelgen', name: 'Wandelgen', text: 'Ein Gen für Veränderung: Mutationsschaden und etwas Leben.', wirkung: { mutation: 0.005, leben: 0.005 }, voraus: [['mutationsdruck', 2]] },
];
const ERBGUT_SPEC: Roh[] = [
  { id: 'mutationsschmiede', name: 'Mutationsschmiede', text: 'Hier entstehen starke Mutationen: Mutationsschaden und Erfahrung.', wirkung: { mutation: 0.02, ep: 0.004 }, voraus: [['wandelgen', 1]] },
  { id: 'erfahrungsgen', name: 'Erfahrungsgen', text: 'Jeder Kampf brennt sich ein: mehr Erfahrung und Intelligenz.', wirkung: { ep: 0.008, int: 0.003 }, voraus: [['genarchiv', 1]] },
  { id: 'kraftgen', name: 'Kraftgen', text: 'Ein Erbteil voller Kraft: Stärke und Beweglichkeit.', wirkung: { str: 0.012, agi: 0.012 }, voraus: [['anpassungsgabe', 1]] },
  { id: 'lebensgen', name: 'Lebensgen', text: 'Ein zähes Erbteil: mehr Leben und Heilung.', wirkung: { leben: 0.008, heilung: 0.004 }, voraus: [['stammzellen', 2]] },
  { id: 'wandelkern', name: 'Wandelkern', text: 'Ein Kern, der sich ständig neu erfindet: Mutationsschaden und Leben.', wirkung: { mutation: 0.015, leben: 0.005 }, voraus: [['instinktcode', 1]] },
];
const ERBGUT_SYN: Roh[] = [
  { id: 'evolutionsdruck', name: 'Evolutionärer Druck', text: `Unter ${pz(S.evolutionsdruck.schwelle)} HP werden Mutationen ${pz(S.evolutionsdruck.bonus)} effektiver.`, voraus: [['mutationsschmiede', 1], ['wandelkern', 1]], bedingung: 'Unter 30 % Leben', effekt: 'evolutionsdruck' },
  { id: 'symbiose', name: 'Symbiose', text: `Mutationen derselben biologischen Kategorie (${S.symbiose.ab} oder mehr) erhalten ${pz(S.symbiose.bonus)} gemeinsamen Bonus.`, voraus: [['lebensgen', 1], ['erfahrungsgen', 1]], bedingung: 'Ab zwei Mutationen derselben Kategorie', effekt: 'symbiose' },
  { id: 'fehlbildung', name: 'Fehlbildung', text: `Geringe Chance (${pz(S.fehlbildung.chance)}) auf einen zusätzlichen positiven Nebeneffekt bei einer neuen Mutation.`, voraus: [['wandelkern', 1]], bedingung: 'Bei jeder neuen Mutation', effekt: 'fehlbildung' },
];
const ERBGUT_ULT: Roh[] = [
  { id: 'dominantesGen', name: 'Dominantes Gen', text: `Die erste im Run erhaltene Mutation ist ${pz(S.dominantesGen.bonus)} stärker.`, voraus: [['evolutionsdruck', 1], ['erfahrungsgen', 1]], bedingung: 'Erste neue Mutation im Run', effekt: 'dominantesGen' },
  { id: 'chimera', name: 'Chimera', text: `Zwei kompatible Mutationen desselben Körperbereichs dürfen gleichzeitig verwendet werden. Die zweite besitzt ${pz(S.chimera.anteil)} Effektivität.`, voraus: [['symbiose', 1], ['fehlbildung', 1]], bedingung: 'Zwei Angriffs-Mutationen im selben Körperbereich', effekt: 'chimera' },
];

// ---------------------------------------------------------------- 30 Hybrid-Synergien: je Pfad-Paar ab 5, 10 und 15 Punkten
interface HybridRoh extends Roh { paar: [PfadId, PfadId]; schwelle: number }
const HYBRIDE: HybridRoh[] = [
  // ---- die alten großen Hybride ab 15 Punkten (unverändert in Name, Text und Wirkung)
  { id: 'koloss', name: 'Koloss', paar: ['zellwand', 'muskel'], schwelle: 15, text: `Zusätzliche HP verstärken deine Angriffe (${pz(S.koloss.kante)} des Überschusses, höchstens ${pz(S.koloss.max)}).`, voraus: [], bedingung: `15 Punkte in Leben und Muskeln`, effekt: 'koloss' },
  { id: 'kinetischeEnergie', name: 'Kinetische Energie', paar: ['muskel', 'nerven'], schwelle: 15, text: `Bewegungstempo verbessert deinen Schaden (${pz(S.kinetischeEnergie.kante)} des Tempoüberschusses, höchstens ${pz(S.kinetischeEnergie.max)}).`, voraus: [], bedingung: '15 Punkte in Muskeln und Nerven', effekt: 'kinetischeEnergie' },
  { id: 'synapsenfeuer', name: 'Synapsenfeuer', paar: ['nerven', 'geist'], schwelle: 15, text: `Kritische Treffer verkürzen die Abklingzeit der Spezialfähigkeit um ${S.synapsenfeuer.sekunden.toLocaleString('de-DE')} s.`, voraus: [], bedingung: '15 Punkte in Nerven und Geist · bei kritischen Treffern', effekt: 'synapsenfeuer' },
  { id: 'genmanipulation', name: 'Genmanipulation', paar: ['geist', 'erbgut'], schwelle: 15, text: 'Ein zusätzliches Neuwürfeln einer Mutationsverbesserung pro Run.', voraus: [], bedingung: '15 Punkte in Geist und Erbgut · einmal pro Run', effekt: 'genmanipulation' },
  { id: 'stammzelltherapie', name: 'Stammzelltherapie', paar: ['erbgut', 'zellwand'], schwelle: 15, text: `Neue Mutationen heilen ${pz(S.stammzelltherapie.anteil)} HP.`, voraus: [], bedingung: '15 Punkte in Erbgut und Leben · bei neuer Mutation', effekt: 'stammzelltherapie' },
  { id: 'fluchtinstinkt', name: 'Fluchtinstinkt', paar: ['zellwand', 'nerven'], schwelle: 15, text: `Unter ${pz(S.fluchtinstinkt.schwelle)} HP mehr Bewegungstempo (+${pz(S.fluchtinstinkt.tempo)}).`, voraus: [], bedingung: '15 Punkte in Leben und Nerven · unter 30 % Leben', effekt: 'fluchtinstinkt' },
  { id: 'kampfmeditation', name: 'Kampfmeditation', paar: ['muskel', 'geist'], schwelle: 15, text: `Spezialfähigkeiten verstärken den nächsten Primärangriff um ${pz(S.kampfmeditation.bonus)}.`, voraus: [], bedingung: '15 Punkte in Muskeln und Geist · nach jeder Spezialfähigkeit', effekt: 'kampfmeditation' },
  { id: 'beschleunigteEvolution', name: 'Beschleunigte Evolution', paar: ['nerven', 'erbgut'], schwelle: 15, text: `Kürzere Abklingzeiten für Mutationen (−${pz(S.beschleunigteEvolution.anteil)}).`, voraus: [], bedingung: '15 Punkte in Nerven und Erbgut · immer aktiv', effekt: 'beschleunigteEvolution' },
  { id: 'seelenmembran', name: 'Seelenmembran', paar: ['geist', 'zellwand'], schwelle: 15, text: `${pz(S.seelenmembran.anteil)} des verbrauchten Manas werden zu Heilung.`, voraus: [], bedingung: '15 Punkte in Geist und Leben · bei Spezialfähigkeiten', effekt: 'seelenmembran' },
  { id: 'fleischformung', name: 'Fleischformung', paar: ['erbgut', 'muskel'], schwelle: 15, text: `Körperliche Mutationen (Körper-Slot) sind ${pz(S.fleischformung.bonus)} stärker.`, voraus: [], bedingung: '15 Punkte in Erbgut und Muskeln · Körper-Mutationen', effekt: 'fleischformung' },

  // ---- kleine Hybride ab 5 Punkten: sanfte, alltägliche Querverbindungen
  { id: 'zellkraft', name: 'Zellkraft', paar: ['zellwand', 'muskel'], schwelle: 5, text: `Über ${pz(S.zellkraft.schwelle)} Leben: ${pz(S.zellkraft.bonus)} mehr Schaden.`, voraus: [], bedingung: '5 Punkte in Leben und Muskeln · über 70 % Leben', effekt: 'zellkraft' },
  { id: 'schnellkonter', name: 'Schnellkonter', paar: ['muskel', 'nerven'], schwelle: 5, text: `Besiegst du einen Gegner: ${S.schnellkonter.dauer} s lang +${pz(S.schnellkonter.tempo)} Lauftempo.`, voraus: [], bedingung: '5 Punkte in Muskeln und Nerven · nach einem besiegten Gegner', effekt: 'schnellkonter' },
  { id: 'funkenschlag', name: 'Funkenschlag', paar: ['nerven', 'geist'], schwelle: 5, text: `Kritische Treffer geben ${S.funkenschlag.mana} Mana.`, voraus: [], bedingung: '5 Punkte in Nerven und Geist · bei kritischen Treffern', effekt: 'funkenschlag' },
  { id: 'mutationsfunke', name: 'Mutationsfunke', paar: ['geist', 'erbgut'], schwelle: 5, text: `Jede neue Mutation gibt ${S.mutationsfunke.mana} Mana.`, voraus: [], bedingung: '5 Punkte in Geist und Erbgut · bei neuer Mutation', effekt: 'mutationsfunke' },
  { id: 'heilimpuls', name: 'Heilimpuls', paar: ['erbgut', 'zellwand'], schwelle: 5, text: `Nach einer Heilung: ${S.heilimpuls.dauer} s lang ${pz(S.heilimpuls.bonus)} mehr Schaden.`, voraus: [], bedingung: '5 Punkte in Erbgut und Leben · nach jeder Heilung', effekt: 'heilimpuls' },
  { id: 'ausweichdrang', name: 'Ausweichdrang', paar: ['zellwand', 'nerven'], schwelle: 5, text: `Unter ${pz(S.ausweichdrang.schwelle)} Leben: +${pz(S.ausweichdrang.tempo)} Lauftempo.`, voraus: [], bedingung: '5 Punkte in Leben und Nerven · unter 50 % Leben', effekt: 'ausweichdrang' },
  { id: 'fokusfaden', name: 'Fokusfaden', paar: ['muskel', 'geist'], schwelle: 5, text: `Spezialfähigkeiten verstärken den nächsten Primärangriff um ${pz(S.fokusfaden.bonus)}.`, voraus: [], bedingung: '5 Punkte in Muskeln und Geist · nach jeder Spezialfähigkeit', effekt: 'fokusfaden' },
  { id: 'flinkesErbe', name: 'Flinkes Erbe', paar: ['nerven', 'erbgut'], schwelle: 5, text: `Kürzere Abklingzeiten für Mutationen (−${pz(S.flinkesErbe.anteil)}).`, voraus: [], bedingung: '5 Punkte in Nerven und Erbgut · immer aktiv', effekt: 'flinkesErbe' },
  { id: 'manadhaut', name: 'Manadhaut', paar: ['geist', 'zellwand'], schwelle: 5, text: `${pz(S.manadhaut.anteil)} des verbrauchten Manas werden zu Heilung.`, voraus: [], bedingung: '5 Punkte in Geist und Leben · bei Spezialfähigkeiten', effekt: 'manadhaut' },
  { id: 'organkraft', name: 'Organkraft', paar: ['erbgut', 'muskel'], schwelle: 5, text: `Körperliche Mutationen (Körper-Slot) sind ${pz(S.organkraft.bonus)} stärker.`, voraus: [], bedingung: '5 Punkte in Erbgut und Muskeln · Körper-Mutationen', effekt: 'organkraft' },

  // ---- mittlere Hybride ab 10 Punkten: doppelt so spürbar, aber unter den großen 15ern
  { id: 'kampfreserve', name: 'Kampfreserve', paar: ['zellwand', 'muskel'], schwelle: 10, text: `Unter ${pz(S.kampfreserve.schwelle)} Leben: ${pz(S.kampfreserve.bonus)} mehr Schaden und +${pz(S.kampfreserve.tempo)} Angriffstempo.`, voraus: [], bedingung: '10 Punkte in Leben und Muskeln · unter 50 % Leben', effekt: 'kampfreserve' },
  { id: 'jagdfieber', name: 'Jagdfieber', paar: ['muskel', 'nerven'], schwelle: 10, text: `Besiegst du einen Gegner: ${S.jagdfieber.dauer} s lang +${pz(S.jagdfieber.tempo)} Angriffstempo und +${pz(S.jagdfieber.lauf)} Lauftempo.`, voraus: [], bedingung: '10 Punkte in Muskeln und Nerven · nach einem besiegten Gegner', effekt: 'jagdfieber' },
  { id: 'synapsensturm', name: 'Synapsensturm', paar: ['nerven', 'geist'], schwelle: 10, text: `Kritische Treffer geben ${S.synapsensturm.mana} Mana und verkürzen die Spezial-Abklingzeit um ${S.synapsensturm.cd.toLocaleString('de-DE')} s.`, voraus: [], bedingung: '10 Punkte in Nerven und Geist · bei kritischen Treffern', effekt: 'synapsensturm' },
  { id: 'erkenntnisschub', name: 'Erkenntnisschub', paar: ['geist', 'erbgut'], schwelle: 10, text: `Jede neue Mutation gibt ${S.erkenntnisschub.mana} Mana und heilt ${pz(S.erkenntnisschub.heilung)} Leben.`, voraus: [], bedingung: '10 Punkte in Geist und Erbgut · bei neuer Mutation', effekt: 'erkenntnisschub' },
  { id: 'lebensdrang', name: 'Lebensdrang', paar: ['erbgut', 'zellwand'], schwelle: 10, text: `Nach einer Heilung: ${S.lebensdrang.dauer} s lang +${pz(S.lebensdrang.tempo)} Angriffstempo und +${pz(S.lebensdrang.lauf)} Lauftempo.`, voraus: [], bedingung: '10 Punkte in Erbgut und Leben · nach jeder Heilung', effekt: 'lebensdrang' },
  { id: 'instinktschub', name: 'Instinktschub', paar: ['zellwand', 'nerven'], schwelle: 10, text: `Unter ${pz(S.instinktschub.schwelle)} Leben: +${pz(S.instinktschub.tempo)} Lauftempo und +${pz(S.instinktschub.angriff)} Angriffstempo.`, voraus: [], bedingung: '10 Punkte in Leben und Nerven · unter 40 % Leben', effekt: 'instinktschub' },
  { id: 'geisteshieb', name: 'Geisteshieb', paar: ['muskel', 'geist'], schwelle: 10, text: `Spezialfähigkeiten verstärken den nächsten Primärangriff um ${pz(S.geisteshieb.bonus)} und geben dir ${S.geisteshieb.dauer} s +${pz(S.geisteshieb.tempo)} Angriffstempo.`, voraus: [], bedingung: '10 Punkte in Muskeln und Geist · nach jeder Spezialfähigkeit', effekt: 'geisteshieb' },
  { id: 'rascherWandel', name: 'Rascher Wandel', paar: ['nerven', 'erbgut'], schwelle: 10, text: `Kürzere Abklingzeiten für Mutationen (−${pz(S.rascherWandel.anteil)}) und +${pz(S.rascherWandel.tempo)} Angriffstempo.`, voraus: [], bedingung: '10 Punkte in Nerven und Erbgut · immer aktiv', effekt: 'rascherWandel' },
  { id: 'seelenfluss', name: 'Seelenfluss', paar: ['geist', 'zellwand'], schwelle: 10, text: `${pz(S.seelenfluss.anteil)} des verbrauchten Manas werden zu Heilung.`, voraus: [], bedingung: '10 Punkte in Geist und Leben · bei Spezialfähigkeiten', effekt: 'seelenfluss' },
  { id: 'fleischkraft', name: 'Fleischkraft', paar: ['erbgut', 'muskel'], schwelle: 10, text: `Körperliche Mutationen (Körper-Slot) sind ${pz(S.fleischkraft.bonus)} stärker.`, voraus: [], bedingung: '10 Punkte in Erbgut und Muskeln · Körper-Mutationen', effekt: 'fleischkraft' },
];
/** Schwelle eines Hybrids in Punkten je verbundenem Pfad (alte/fehlende Angaben fallen sicher auf 15 zurück) */
export const hybridSchwelle = (k: Pick<SkillDef, 'art' | 'schwelle'>): number => (k.art === 'hybrid' ? (Number.isFinite(k.schwelle) && (k.schwelle ?? 0) > 0 ? Math.round(k.schwelle!) : HYBRID_PUNKTE) : 0);
/** welche Pfade ein Hybrid verbindet → Korridor zwischen ihren Richtungen und Ringplatz nach seiner Schwelle (5 innen, 10 Mitte, 15 außen) */
function hybridLage(p: [PfadId, PfadId], schwelle: number): { x: number; y: number } {
  const i = ZWEIGE.findIndex((z) => z.id === p[0]), j = ZWEIGE.findIndex((z) => z.id === p[1]);
  const a = Math.min(i, j), b = Math.max(i, j);
  const angrenzend = b - a === 1 || (a === 0 && b === ZWEIGE.length - 1);
  // Korridor: bei angrenzenden Pfaden der Korridor zwischen ihnen (a); bei übersprungenem Pfad der Korridor direkt hinter ihm
  const corridor = angrenzend ? (a === 0 && b === ZWEIGE.length - 1 ? ZWEIGE.length - 1 : a) : (b - a === 2 ? a + 1 : (b + 1) % ZWEIGE.length);
  const w0 = ZWEIGE[corridor].winkel, w1 = corridor === ZWEIGE.length - 1 ? ZWEIGE[0].winkel + 360 : ZWEIGE[corridor + 1].winkel;
  const stufe = schwelle <= 5 ? 0 : schwelle <= 10 ? 1 : 2;
  // Sechs Plätze je Korridor, abwechselnd übersprungen (innen) und angrenzend (außen): 118 / 204 / 290 / 376 / 462 / 548
  const radii = angrenzend ? [204, 376, 548] : [118, 290, 462];
  return POLAR((w0 + w1) / 2, radii[stufe]);
}
function macheHybrid(h: HybridRoh): SkillDef {
  const schwelle = h.schwelle ?? HYBRID_PUNKTE;
  const lage = hybridLage(h.paar, schwelle);
  return {
    id: h.id, pfad: 'hybrid', paar: h.paar, schwelle, art: 'hybrid', name: h.name, text: h.text, rang: 1, wirkung: {}, voraus: [], lage,
    bedingung: h.bedingung ?? `${schwelle} Punkte in den beiden Pfaden`, symbol: 'spirale', implementiert: h.impl !== false, effekt: h.effekt,
  };
}

// ---------------------------------------------------------------- alle 130 Skills
const PFAD_SKILLS: SkillDef[] = [
  ...bauePfad('zellwand', LEBEN, LEBEN_SPEC, LEBEN_SYN, LEBEN_ULT),
  ...bauePfad('muskel', MUSKELN, MUSKELN_SPEC, MUSKELN_SYN, MUSKELN_ULT),
  ...bauePfad('nerven', NERVEN, NERVEN_SPEC, NERVEN_SYN, NERVEN_ULT),
  ...bauePfad('geist', GEIST, GEIST_SPEC, GEIST_SYN, GEIST_ULT),
  ...bauePfad('erbgut', ERBGUT, ERBGUT_SPEC, ERBGUT_SYN, ERBGUT_ULT),
];
export const EVO_KNOTEN: readonly SkillDef[] = [...PFAD_SKILLS, ...HYBRIDE.map(macheHybrid)];

const NACH_ID = new Map(EVO_KNOTEN.map((k) => [k.id, k]));
export const knoten = (id: string): SkillDef | undefined => NACH_ID.get(id);
export const zweig = (id: PfadId): ZweigDef => ZWEIGE.find((z) => z.id === id)!;
/** Lage eines Knotens im Netz (x, y; Kern = 0, 0; y nach unten) */
export const knotenXY = (k: Pick<SkillDef, 'lage'>): { x: number; y: number } => ({ x: k.lage.x, y: k.lage.y });

/** Sichtbare Größe je Art (Netz-Einheiten), für Zeichnen, Antippen und Überlappungsprüfung */
export const SKILL_RADIUS: Readonly<Record<SkillArt, number>> = { passiv: 22, spez: 34, synergie: 30, ultimativ: 45, hybrid: 31 };
/** Eckenradius eines Sechsecks mit gleicher Breite wie der Kreisradius (Ecke = r / cos30°) */
export const ECK_RADIUS = (r: number) => r / Math.cos(Math.PI / 6);

/** Voraussetzungen eines Hybrids: so viele Punkte in beiden Pfaden (Sonderfall; `voraus` bleibt leer) */
export const hybridBedingung = (k: SkillDef, punkteIm: (p: PfadId) => number): boolean =>
  k.art === 'hybrid' && !!k.paar && k.paar.every((p) => punkteIm(p) >= hybridSchwelle(k));

/** alle Fehler der Tabelle (leer = gültig): doppelte Ids, unbekannte Pfade/Voraussetzungen, falsche Ränge/Wirkungen, Kreise, nicht erreichbar, Überlappungen */
export function pruefeBaum(liste: readonly SkillDef[] = EVO_KNOTEN): string[] {
  const out: string[] = [];
  const ids = new Map<string, SkillDef>();
  for (const k of liste) {
    if (ids.has(k.id)) out.push(`doppelte Id ${k.id}`);
    ids.set(k.id, k);
    if (k.pfad !== 'hybrid' && !ZWEIGE.some((z) => z.id === k.pfad)) out.push(`${k.id}: unbekannter Pfad ${k.pfad}`);
    if (k.art === 'passiv' && k.rang !== 5) out.push(`${k.id}: Passiv braucht 5 Ränge (hat ${k.rang})`);
    if (k.art === 'spez' && k.rang !== 3) out.push(`${k.id}: Spezialisierung braucht 3 Ränge (hat ${k.rang})`);
    if ((k.art === 'synergie' || k.art === 'ultimativ' || k.art === 'hybrid') && k.rang !== 1) out.push(`${k.id}: ${k.art} braucht 1 Rang (hat ${k.rang})`);
    if (!(Number.isInteger(k.rang) && k.rang >= 1)) out.push(`${k.id}: Rang ${k.rang}`);
    if (!k.name.trim() || !k.text.trim() || !k.bedingung.trim()) out.push(`${k.id}: Name/Text/Bedingung fehlt`);
    for (const [w, v] of Object.entries(k.wirkung)) if (!(EVO_WERTE as readonly string[]).includes(w) || !(typeof v === 'number' && v > 0)) out.push(`${k.id}: Wirkung ${w}=${v}`);
    if (!k.implementiert && k.effekt && k.wirkung && Object.keys(k.wirkung).length) out.push(`${k.id}: nicht implementiert, aber Wirkung eingetragen`);
    if (k.pfad === 'hybrid') {
      if (!k.paar || k.paar.length !== 2 || k.paar[0] === k.paar[1]) out.push(`${k.id}: Hybrid braucht zwei verschiedene Pfade`);
      if (!(Number.isInteger(k.schwelle) && (k.schwelle ?? 0) > 0)) out.push(`${k.id}: Hybrid-Schwelle fehlt`);
      if (k.voraus.length) out.push(`${k.id}: Hybrid-Voraussetzung ist der Punkte-Konto-Weg, keine Knotenliste`);
    } else if (k.paar) out.push(`${k.id}: nur Hybride haben ein Pfad-Paar`);
    if (!Number.isFinite(k.lage.x) || !Number.isFinite(k.lage.y)) out.push(`${k.id}: Lage fehlt`);
  }
  for (const k of liste) for (const v of k.voraus) {
    const z = ids.get(v.id);
    if (!z) out.push(`${k.id}: Voraussetzung ${v.id} fehlt`);
    else if (!(Number.isInteger(v.rang) && v.rang >= 1 && v.rang <= z.rang)) out.push(`${k.id}: Voraussetzung ${v.id} Rang ${v.rang} (hat ${z.rang})`);
    else if (z.pfad === 'hybrid') out.push(`${k.id}: Hybrid kann nicht Voraussetzung sein`);
  }
  // Kreise (Tiefensuche)
  const farbe = new Map<string, 0 | 1 | 2>();
  const besuch = (id: string, weg: string[]): void => {
    const f = farbe.get(id) ?? 0;
    if (f === 2) return;
    if (f === 1) { out.push(`Kreis: ${[...weg, id].join(' → ')}`); return; }
    farbe.set(id, 1);
    for (const v of ids.get(id)?.voraus ?? []) if (ids.has(v.id)) besuch(v.id, [...weg, id]);
    farbe.set(id, 2);
  };
  for (const k of liste) besuch(k.id, []);
  // erreichbar: ohne Voraussetzung frei, sonst wenn alle Voraussetzungen erreichbar
  const da = new Set<string>();
  for (let neu = true; neu;) {
    neu = false;
    for (const k of liste) if (!da.has(k.id) && k.voraus.every((v) => da.has(v.id))) { da.add(k.id); neu = true; }
  }
  for (const k of liste) if (!da.has(k.id)) out.push(`${k.id}: nicht erreichbar`);
  // Überlappung: Kreise / Sechsecke mit vollem Eckenradius, plus 6 Einheiten Luft
  const kanten = (k: SkillDef): number => (k.art === 'hybrid' || k.art === 'synergie' ? ECK_RADIUS(SKILL_RADIUS[k.art]) : SKILL_RADIUS[k.art]);
  for (let i = 0; i < liste.length; i++) for (let j = i + 1; j < liste.length; j++) {
    const a = liste[i], b = liste[j], d = Math.hypot(a.lage.x - b.lage.x, a.lage.y - b.lage.y);
    if (d < kanten(a) + kanten(b) + 6) out.push(`Überlappung ${a.id} / ${b.id}: Abstand ${Math.round(d)} < ${Math.round(kanten(a) + kanten(b) + 6)}`);
  }
  const kernR = 64;
  for (const k of liste) if (Math.hypot(k.lage.x, k.lage.y) < kernR + kanten(k) + 4) out.push(`${k.id}: zu nah am Zellkern`);
  return out;
}
