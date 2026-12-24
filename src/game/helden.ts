/** Gespräch 10 (Demo v0.1, Phase 1): die drei spielbaren Blobs UMA, PIP und BORK und alle Kampf-Balancewerte an EINER Stelle.
 *
 * Alles Balancing der Helden steht hier (Werte, Primärangriff, Spezialfähigkeit, Mana, Kampf-KI). sim.ts, die Optik und die Oberfläche lesen
 * nur von hier; wer balanciert, ändert nur diese Datei.
 *
 * Einheiten: Zeiten in Sekunden, Anteile 0–1 (5 % = 0.05), `speed` in Prozent (100 = das bisherige Lauftempo des Blobs), `range` in Metern
 * der Spielwelt, Schaden als Faktor auf den Wert `scale` (1 = 100 % STR bzw. AGI).
 *
 * Gewählter Held: `currentHero()` / `setHero(id)` (Speicher `ab.held.v1`, nur auf diesem Gerät; unbekannt → 'uma'). */
import type { GegnerTypId } from './gegnertypen.ts';

export type HeroId = 'uma' | 'pip' | 'bork';
export const HERO_IDS: readonly HeroId[] = ['uma', 'pip', 'bork'];

/** die Grundattribute (Kernplan: sieben) */
export interface HeroStats {
  /** Leben */
  hp: number;
  /** Stärke: Nahkampfschaden */
  str: number;
  /** Intelligenz: jeder Punkt über dem Grundwert stärkt die Spezialfähigkeit und lädt Mana schneller (`INT_WIRKUNG`) */
  int: number;
  /** Beweglichkeit: zusätzlich Fernkampfschaden (physisch); AGI-Wahlen geben auch Angriffstempo (`AGI_WIRKUNG`) */
  agi: number;
  /** größtes Mana */
  mana: number;
  /** Lauftempo in Prozent (100 = bisheriges Tempo) */
  speed: number;
  /** Krit-Chance 0–1 */
  crit: number;
}

export type ScaleStat = 'str' | 'agi';

export interface PrimaryDef {
  name: string;
  /** Nahkampf (Tackle) oder Geschoss */
  kind: 'melee' | 'shot';
  /** Schaden = `power` × Wert `scale` */
  scale: ScaleStat; power: number;
  /** Angriffsintervall */
  interval: number;
  /** Reichweite (Nahkampf: Abstand der Körperkanten; Geschoss: Schussweite) */
  range: number;
  /** Rückstoß auf den Gegner (m/s) */
  knock: number;
  /** nur Geschoss: Flugtempo (m/s) */
  shotSpeed?: number;
  /** Ausholzeit: so lange zieht sich der Blob zusammen, bevor der Treffer landet (Schaden kommt genau zum sichtbaren Aufprall) */
  windup: number;
}

export type SpecialKind = 'slam' | 'barrage' | 'fortress';
export interface SpecialDef {
  kind: SpecialKind;
  name: string;
  /** ein Satz für Karte und Knopf */
  text: string;
  mana: number; cooldown: number;
  /** slam / barrage: Schaden = `power` × Wert `scale` (barrage: je Geschoss) */
  scale?: ScaleStat; power?: number;
  /** slam: Radius der Fläche; Sprungdauer bis zum Aufschlag; Rückstoß */
  radius?: number; leap?: number; knock?: number;
  /** barrage: Anzahl Geschosse, Abstand zwischen zwei Schüssen, Streuung (Bogenmaß gesamt) */
  shots?: number; gap?: number; spread?: number;
  /** fortress: Schild = `shieldShare` × max. Leben, hält `duration` s */
  shieldShare?: number; duration?: number;
}

export interface HeroLook {
  /** Hautfarbe, Schatten darunter, Kern / Leuchten */
  skin: string; deep: string; heart: string;
  /** reine Optik: Körperbreite / -höhe (1 = bisher), Augen, Augengröße */
  width: number; height: number; eyes: number; eyeSize: number;
}

export interface HeroDef {
  id: HeroId;
  name: string;
  /** Rolle in zwei, drei Wörtern */
  role: string;
  /** Beschreibung fürs Auswahlblatt */
  text: string;
  stats: HeroStats;
  /** eingehender Schaden wird um diesen Anteil verringert (BORK passiv) */
  reduction: number;
  primary: PrimaryDef;
  special: SpecialDef;
  look: HeroLook;
  /** Kampf-KI: Fernkämpfer halten Abstand (`keep`: Wunschabstand, `keepBand`: Spielraum, `wall`: so nah an der Arenagrenze kein Zurückweichen mehr) */
  keep?: { dist: number; band: number; wall: number; maxBack: number };
}

/** gemeinsame Kampfwerte aller Helden */
export const COMBAT = {
  /** Mana pro Sekunde */
  manaRegen: 4,
  /** Mana beim Start (Anteil vom Maximum) */
  manaStart: 1,
  /** Krit-Schaden: Faktor */
  critMul: 1.8,
  /** Bewegungstempo bei speed 100 (das bisherige Tempo des Blobs, m/s: vor Gespräch 10 fest 3,5 in sim.ts) */
  speedBase: 3.5,
  /** Zielwahl: ein neues Ziel muss so viel besser sein (Anteil), bevor gewechselt wird; frühestens alle `retargetMin` s ein Wechsel; ein Ziel
   * in Reichweite des Primärangriffs + `stickReach` m bleibt (nur eine höhere Stufe des Befehls oder Antippen nimmt es weg) */
  retargetMargin: 0.25, retargetMin: 0.6, stickReach: 1,
  /** Feststecken: bewegt sich der Blob `stuckTime` s weniger als `stuckDist` m, weicht er seitlich aus */
  stuckTime: 0.8, stuckDist: 0.15,
  /** Nahkampf: der Aufprall trifft, wenn zwischen den Körperkanten höchstens `meleeLand` m liegen; der Satz beginnt nach `lungeAt` der
   * Ausholzeit (davor zieht sich der Blob zusammen); nach dem Aufprall `recover` s Nachfedern, dann der Rückprall `bounce` (m/s) */
  meleeLand: 0.55, lungeAt: 0.55, recover: 0.24, bounce: 3.2,
  /** Nahkampf: so nah (Kantenabstand) läuft der Blob heran; mit Schere etwas näher */
  meleeStop: 0.8, meleeStopSchere: 0.55,
  /** Geschoss: trifft sein Ziel, wenn es so nah an dessen Körperkante ist; fliegt höchstens Schussweite + `shotSlack` m */
  shotHit: 0.25, shotSlack: 2,
  /** Zielwahl: so weit (m) schauen „Fernkämpfer / Heiler / wenig LP zuerst“; ein Meteor wird nur gejagt, wenn er näher als `meteorSee` m ist
   * und kein Gegner näher als `meteorFoe` m (oder der Meteor) */
  prioRange: 13, meteorSee: 7.5, meteorFoe: 3.2,
  /** von selbst heilen: Leben pro Sekunde (nicht vergiftet / blutend; wie vor Gespräch 10) */
  lifeRegen: 2,
  /** jedes Level über 1: STR, INT und AGI wachsen um diesen Anteil des Grundwerts (0,1 = wie vor Gespräch 10 der Mutations-Grundschaden:
   * 6 + 0,6 je Level) */
  levelGrowth: 0.1,
  /** Verteidigung (GM-Profil, Panzer-Teil): jeder Punkt nimmt einem Treffer so viel weg (vor der Verringerung in Prozent) */
  armourPerPoint: 0.7,
  /** geteilt (GM-Profil „Teilen“): jeder kleine Blob trifft mit diesem Anteil */
  splitShare: 0.55,
} as const;

/** Runde 3 (v0.2): was INT tut – je Punkt INT über dem Grundwert des Helden (`stats.int`; er wächst mit dem Level und der INT-Karte):
 * Spezialfähigkeit × (1 + `spezial` × Punkte) (Body-Slam- und Barrage-Schaden, Schild der Zellfestung), Mana pro Sekunde
 * × (1 + `mana` × Punkte). Mit dem Grund-INT bleibt alles wie vorher (src/game/heldenkampf.ts `intFaktor`). */
export const INT_WIRKUNG = { spezial: 0.04, mana: 0.03 } as const;

/** Runde 3, Schritt 4: was AGI-Wahlen (Level-up-Karte AGI und Zufallsgaben, `boni.agi`) am Angriffstempo tun: je Wahl + `tempo` (3 %),
 * zusammen höchstens + `max` (15 %). Wessen Primärangriff schon mit AGI wächst (PIP: Bio Shot und Barrage × AGI), bekommt nur `eigen`
 * (die Hälfte) davon – sonst zählte AGI bei ihm doppelt (Schaden × Tempo). Vorher gab AGI gar kein Tempo.
 *   DPS je AGI-Wahl (Primärangriff, ohne Krit): PIP vorher +4 %, ungedeckelt +7,1 %, jetzt +5,6 % (ab der 6. Wahl nur noch +4 %);
 *   UMA/BORK vorher +0 %, jetzt +3 % (bis +15 %). tools/pacing-check.mts rechnet die Kurve nach. */
export const AGI_WIRKUNG = { tempo: 0.03, max: 0.15, eigen: 0.5 } as const;
/** der Faktor aufs Angriffstempo aus `n` AGI-Wahlen */
export const agiTempo = (h: HeroDef, n: number): number =>
  1 + Math.min(AGI_WIRKUNG.max, AGI_WIRKUNG.tempo * Math.max(0, n)) * (h.primary.scale === 'agi' ? AGI_WIRKUNG.eigen : 1);

/** was Level-up-Verstärkungen (PERKS in data.ts) an einem Helden tun – je gewählter Stufe */
export const PERK_HERO = {
  /** Dicke Haut: + Leben (sofort geheilt) */
  leben: 35,
  /** Urkraft: + STR und + AGI */
  kraft: 2,
  /** Scharfe Sinne: + Krit-Chance */
  krit: 0.1,
  /** Zuckmuskel: + Angriffstempo (Anteil; Intervall ÷ (1 + n × Wert)) */
  tempo: 0.15,
} as const;

/** Mutationen (PARTS in data.ts) am Helden. Ihr Grundschaden ist `share` × Mittel aus STR und AGI (UMA: 6/11 × 11 = 6 – genau der alte
 * feste Grundwert 6; PIP 6,5, BORK 4,9), × `power` des Teils × (1 + `perLevel` × (Stufe − 1)). Das Teil „tackle“ ist der Primärangriff des Helden: jede Stufe darüber
 * gibt + `perLevel` Schaden, ab Stufe 3 kommt die Aufprallwelle (`splash`: Radius, Anteil) – beim Geschoss platzt es beim Treffer. Schere: + `schereKrit`. */
export const PART_HERO = { share: 6 / 11, perLevel: 0.45, splashR: 1.8, splashShare: 0.5, schereKrit: 0.1, flySpeed: 1.2 } as const;

/** das GM-Blobprofil (Charaktereditor, src/game/blobprofile.ts) wirkt als Zuschlag auf den Helden: Leben × (Profil-Leben / `hpBase`),
 * Schaden-Bonus + STR und + AGI, Angriffstempo × (Intervall ÷), Lauftempo ×, Krit +, Verteidigung + (je `COMBAT.armourPerPoint`).
 * Das Werk-Profil ändert nichts. */
export const GM_HERO = { hpBase: 170 } as const;

/** PIP: seitliches Ausweichen beim Schießen im Wunschabstand (Anteil vom Lauftempo), Seitenwechsel spätestens nach `strafeFlip` s; gerade
 * zurückweichen darf er erst wieder, wenn das Zurückgewichene mit `backHeal` m/s abgebaut ist (so weicht er nie endlos zurück). Ist er danach
 * noch zu nah, läuft er im Bogen: `spiral` Bogenmaß schräg zur Fluchtrichtung (0,95 ≈ 54°: nach außen cos = 0,58 × Tempo – bei PIPs 4,55 m/s
 * 2,6 m/s, mehr als ein Zwickkäfer läuft – und zugleich um den Verfolger herum). Ist der Bogen versperrt (Stein, Wasser, Rand), nimmt er den
 * ersten freien Winkel aus `escape` (flacher, seitwärts, zuletzt schräg am Verfolger vorbei). `look`: so weit (m) prüft er, ob der Weg frei ist */
export const KITE = { strafe: 0.35, strafeFlip: 2.2, backHeal: 0.75, look: 1.2, spiral: 0.95, escape: [0.45, 1.35, Math.PI / 2, 2.1] } as const;

export const HEROES: Readonly<Record<HeroId, HeroDef>> = {
  uma: {
    id: 'uma', name: 'UMA', role: 'Ausgeglichene Nahkämpferin',
    text: 'Elastischer Blob mit leuchtendem Kern und einem großen, neugierigen Auge. Wirft sich mit ganzem Körper auf die Beute.',
    stats: { hp: 140, str: 13, int: 10, agi: 10, mana: 80, speed: 100, crit: 0.05 },
    reduction: 0,
    primary: { name: 'Tackle', kind: 'melee', scale: 'str', power: 1, interval: 1, range: 1.15, knock: 6, windup: 0.22 },
    special: {
      kind: 'slam', name: 'Body Slam', text: 'Springt hoch und schlägt auf: Schaden an allen Gegnern rundum.',
      mana: 30, cooldown: 8, scale: 'str', power: 2.2, radius: 3.2, leap: 0.55, knock: 9,
    },
    look: { skin: '#b06cff', deep: '#4a1a9e', heart: '#ffe27a', width: 1, height: 1, eyes: 1, eyeSize: 1.45 },
  },
  pip: {
    id: 'pip', name: 'PIP', role: 'Flinker Fernkämpfer',
    text: 'Schlanker türkiser Blob auf dünnen Beinen, mit zwei beweglichen Augen und einem Röhrenmund. Schießt aus sicherem Abstand.',
    stats: { hp: 80, str: 8, int: 8, agi: 16, mana: 90, speed: 130, crit: 0.1 },
    reduction: 0,
    primary: { name: 'Bio Shot', kind: 'shot', scale: 'agi', power: 0.65, interval: 0.85, range: 6.5, knock: 1.5, shotSpeed: 16, windup: 0.12 },
    special: {
      kind: 'barrage', name: 'Organic Barrage', text: 'Feuert fünf schnelle Geschosse kurz hintereinander.',
      mana: 35, cooldown: 7, scale: 'agi', power: 0.65, shots: 5, gap: 0.09, spread: 0.35,
    },
    look: { skin: '#3ee8d0', deep: '#0b6a72', heart: '#b8fff0', width: 0.8, height: 1.15, eyes: 2, eyeSize: 1 },
    keep: { dist: 4.5, band: 1.2, wall: 2.5, maxBack: 3 },
  },
  bork: {
    id: 'bork', name: 'BORK', role: 'Gemütlicher Panzer',
    text: 'Breiter bernsteinfarbener Blob mit dicker Haut und winzigen Augen. Steckt viel ein und schützt sich mit einer Zellfestung.',
    stats: { hp: 155, str: 11, int: 8, agi: 7, mana: 100, speed: 95, crit: 0.03 },
    reduction: 0.1,
    primary: { name: 'Heavy Tackle', kind: 'melee', scale: 'str', power: 1.7, interval: 1.0, range: 1.2, knock: 8, windup: 0.3 },
    special: {
      kind: 'fortress', name: 'Cellular Fortress', text: 'Eine leuchtende Zellhülle fängt Schaden ab.',
      mana: 35, cooldown: 10, shieldShare: 0.25, duration: 5,
    },
    look: { skin: '#ffb43a', deep: '#a8561a', heart: '#fff0b0', width: 1.3, height: 0.85, eyes: 2, eyeSize: 0.55 },
  },
};

/** Schaden eines Treffers vor Krit: `power` × Wert */
export const heroDamage = (h: HeroDef, scale: ScaleStat, power: number) => power * h.stats[scale];

const KEY = 'ab.held.v1';
export const isHero = (v: unknown): v is HeroId => typeof v === 'string' && (HERO_IDS as readonly string[]).includes(v);
export function currentHero(): HeroId {
  try { const v = globalThis.localStorage?.getItem(KEY); return isHero(v) ? v : 'uma'; } catch { return 'uma'; }
}
export function setHero(id: HeroId) {
  try { globalThis.localStorage?.setItem(KEY, id); } catch { /* kein Speicher: nur dieser Lauf */ }
}
export const heroOf = (id: unknown): HeroDef => HEROES[isHero(id) ? id : 'uma'];

// ================================================================ Gespräch 10, Phase 3: der ganze Ablauf (Schritt 5)
/** Die sieben Werte-Level-ups. Jedes Level-up bietet `ATTR_WAHL` VERSCHIEDENE davon zufällig an (der Rest der Liste aus dem Auftrag kam nicht an –
 * diese sieben reichen). `art` 'mul': der Wert wächst um `wert` × seinen jetzigen Betrag ohne Level-ups (je Wahl gleich viel, nicht
 * zinseszins); 'add': Krit +`wert` (2 Prozentpunkte). Leben und Mana: das Plus kommt sofort dazu (aufgefüllt um den Zuwachs).
 * „Tempo“ ist das Lauftempo (wie in der Heldenwahl). STR/INT/AGI wachsen zusätzlich wie bisher je Level (`COMBAT.levelGrowth`).
 * Auftrag 003 (Gespräch 9): alle Zahlen halbiert und auf ganze Prozent/Punkte abgerundet (vorher 10/10/15/8/15/10/5); dazu nach jeder Wahl
 * ein Zufallswert obendrauf (`ZUFALL_PLUS`, src/game/ablauf.ts `zufallsWert`). */
export type AttrId = 'str' | 'int' | 'hp' | 'agi' | 'mana' | 'speed' | 'crit';
export const ATTR_IDS: readonly AttrId[] = ['str', 'int', 'hp', 'agi', 'mana', 'speed', 'crit'];
export interface AttrUp { name: string; kurz: string; wert: number; art: 'mul' | 'add'; text: string; colour: string }
export const ATTR_UP: Readonly<Record<AttrId, AttrUp>> = {
  str: { name: 'Stärke', kurz: 'STR', wert: 0.05, art: 'mul', text: 'Mehr Nahkampfschaden', colour: '#ffb02e' },
  int: { name: 'Intelligenz', kurz: 'INT', wert: 0.05, art: 'mul', text: 'Stärkerer Spezialangriff, schneller Mana', colour: '#b98aff' },
  hp: { name: 'Leben', kurz: 'HP', wert: 0.07, art: 'mul', text: 'Mehr Leben, sofort aufgefüllt', colour: '#46e07a' },
  agi: { name: 'Beweglichkeit', kurz: 'AGI', wert: 0.04, art: 'mul', text: 'Mehr Fernkampfschaden, schneller angreifen', colour: '#3ee8d0' },
  mana: { name: 'Mana', kurz: 'Mana', wert: 0.07, art: 'mul', text: 'Mehr Mana für den Spezialangriff', colour: '#6ad8ff' },
  speed: { name: 'Tempo', kurz: 'Tempo', wert: 0.05, art: 'mul', text: 'Schneller laufen', colour: '#9ad8ff' },
  crit: { name: 'Krit', kurz: 'Krit', wert: 0.02, art: 'add', text: 'Öfter kritische Treffer', colour: '#ff5f8f' },
};
/** der Zuwachs einer Karte als Text: „+5 %“ bzw. bei Krit „+2 %-Pkt.“ (Karten, Zahl über dem Blob – nichts hart kodiert) */
export const attrPlus = (id: AttrId, nb = ' '): string => `+${Math.round(ATTR_UP[id].wert * 100)}${nb}${ATTR_UP[id].art === 'add' ? '%-Pkt.' : '%'}`;
/** Auftrag 003: der Zufallswert nach jeder Wahl. Grundchance je Wert 1/7; jede eigene Wahl eines Werts hebt seine Chance um so viel
 * (1,5 Prozentpunkte), die anderen geben gleichmäßig ab (src/game/ablauf.ts `zufallsChancen`). Zufallsgaben zählen nicht als Wahl. */
export const ZUFALL_PLUS = 0.015;
/** so viele Karten zeigt ein Werte-Level-up */
export const ATTR_WAHL = 3;
/** wie oft jeder Wert gewählt wurde */
export type AttrBoni = Record<AttrId, number>;
export const keineBoni = (): AttrBoni => ({ str: 0, int: 0, hp: 0, agi: 0, mana: 0, speed: 0, crit: 0 });
/** der Faktor (bzw. bei Krit der Zuschlag) aus `n` Wahlen */
export const attrFaktor = (id: AttrId, n: number): number => (ATTR_UP[id].art === 'add' ? ATTR_UP[id].wert * n : 1 + ATTR_UP[id].wert * n);

/** Gespräch 10, Runde 2: solange das Werte-Feld links offen ist, läuft der Kampf in Zeitlupe – so schnell (0,5 = halbes Tempo). Wirkt mal dem
 * Tempo 1×/2× (2× + offen = 1×); Pause, Level-up-Wahl, Ergebnis bleiben, wie sie sind (game.ts wendet es nur im laufenden Kampf an). */
export const WERTE_ZEITLUPE: number = 0.5;
/** das Tempo des Kampfs aus dem Tempo-Knopf und dem Werte-Feld (offen = Zeitlupe) */
export const kampfTempo = (speed: number, zeitlupe: boolean): number => (zeitlupe ? speed * WERTE_ZEITLUPE : speed);

/** eine Welle des Ablaufs: diese Gegnertypen (in Folge, je einer; src/game/gegnertypen.ts – Art, Rolle, Werte, Look), auf diesem Level
 * (1–3: Leben/Schlag wie die Stufen des Planeten). Sie brechen um den Blob aus dem Boden; die nächste derselben Stufe kommt als Nachschub (`ABLAUF.nachschub`), sonst wenn alle besiegt sind (nach
 * `ABLAUF.pause` s). Runde 3, Schritt 3: vorher Arten, jetzt Typen (eine Art allein ist ihr Grundtyp: zwick = kebo …) */
export interface AblaufWelle {
  arten: readonly GegnerTypId[]; level: number;
  /** Runde 3, Schritt 4: so viel öfter greifen ihre Gegner an (Zeit zwischen zwei Schlägen ÷ `tempo`; fehlt = 1) – die Steigerung in der Stufe */
  tempo?: number;
}
/** eine Stufe: Name, Gegnerleben × `leben`, Gegnerschlag × `schaden` (für alle ihre Wellen, die Elite und – letzte Stufe – die Testwelle; die
 * Erfahrung bleibt), die Wellen in Folge */
export interface AblaufStufe { name: string; leben: number; schaden: number; wellen: readonly AblaufWelle[] }
/** Der Demo-Ablauf (Phase 3) auf Planet `planet` für Spieler (kein GM-Testlauf): Stufe 1 (Tutorial in der ersten Welle) → Wahl 1 aus 3
 * Mutationen → Stufe 2 → Elitegegner → Mutationsverbesserung → Testwelle → Ergebnis. Kein Boss, kein Schlussschwarm.
 *
 * Erfahrung (Gegner geben wie immer `xp` × (1 + 0,1 × (Level − 1)), Elite × `VARIANT_NUMBERS.eliteXp`; Schwellen `XP_STEPS` in data.ts:
 * Level 2 bei 18, 3 bei 58, 4 bei 120, 5 bei 202, 6 bei 302, 7 bei 432 EP gesamt). Ziel (Runde 3, Schritt 4): Stufe 1 = drei Level-ups,
 * Stufe 2 = zwei bis drei – alle 10–20 s etwas zu entscheiden.
 *   Stufe 1: 12 Gegner = 132 EP → Level 4 (drei Level-ups)
 *   Stufe 2: 13 Gegner + Elite und Begleiter = 241 EP → 373 gesamt → Level 6 (zwei)
 *   Testwelle: 34 EP → 407, bleibt Level 6.
 * Runde 3, Schritt 3: die Wellen nennen Gegnertypen (src/game/gegnertypen.ts); alle zehn kommen auf Planet 1 vor.
 * Runde 3, Schritt 4 (Pacing): erster Kontakt nach ~2 s (`start`, `spawn.erst`); in einer Stufe kommt die nächste Welle als Nachschub
 * (`nachschub`), das Feld wird nie leer; jede Welle der Stufe bringt mehr Gegner zugleich, mehr Rollen (Springer, Beschwörer später) und
 * greift öfter an (`tempo`). Gemessen von tools/pacing-check.mts (Kontaktzeit, Lücken, Entscheidungen, Steigerung, Siegquoten).
 * tools/ablauf-check.mts rechnet das nach und spielt es mit allen drei Helden. */
export const ABLAUF = {
  /** nur auf diesem Planeten (Lobby-Id), nur für Spieler-Läufe */
  planet: 'moosmond',
  /** Sekunden nach der Landung bis zur ersten Welle; Pause auf leerem Feld vor Wahl, Elite und Testwelle (Runde 3, Schritt 4: 1,2 → 0,5 und
   * 1,6 → 0,9 – erster Kontakt nach ~2 s) */
  start: 0.5, pause: 0.9,
  /** Runde 3, Schritt 4: in einer Stufe kommt die nächste Welle als Nachschub, sobald nur noch `rest` Gegner der laufenden übrig sind (Helfer
   * eines Beschwörers zählen nicht), spätestens `nach` s nach dem Beginn der laufenden – das Feld wird nie leer, es wird voller */
  nachschub: { rest: 1, nach: 14 },
  /** Runde 3, Schritt 4: so lange (s, im ganzen Lauf) hält das Tutorial die nächste Welle höchstens zurück, dann geht es weiter */
  tutorial: 4,
  /** Stellschraube fürs Pacing: der erste einer Welle bricht `erst` s nach ihrem Beginn aus dem Boden, jeder weitere `abstand` s später, die
   * Elite `elite` s nach dem letzten Begleiter; `ring`: so weit (m, von–bis) um den Blob brechen sie aus (Mitte zu Mitte) */
  spawn: { erst: 0.4, abstand: 0.32, elite: 0.5, ring: [4.6, 6.4] as readonly [number, number] },
  stufen: [
    { name: 'Landung', leben: 1, schaden: 1.0, wellen: [
      { arten: ['kebo', 'kebo', 'kebo'], level: 1 },
      { arten: ['kebo', 'fwuop', 'flitzkebo', 'fwuop'], level: 1, tempo: 1.1 },
      { arten: ['peckmo', 'trisdy', 'kebo', 'trisdy', 'flitzkebo'], level: 1, tempo: 1.2 },
    ] },
    { name: 'Pilzfeld', leben: 1.08, schaden: 1.5, wellen: [
      { arten: ['kebo', 'gweep', 'trisdy', 'kebo'], level: 2 },
      { arten: ['hopsbock', 'gribber', 'brutrufer', 'kebo'], level: 2, tempo: 1.1 },
      { arten: ['helmpeckmo', 'hopsbock', 'flitzkebo', 'kebo'], level: 2, tempo: 1.2 },
    ] },
  ] as readonly AblaufStufe[],
  /** der Elitegegner am Ende von Stufe 2: eine stärkere, klar erkennbare Variante eines vorhandenen Gegners – der Gribber als Elite
   * (Gold mit Krone, src/creatures/nippel.ts), größer, mit Namen und Ring über/unter sich. Faktoren auf die Art (wie ein Wächter):
   * Leben × `hpMul` (dazu die Elite-Variante × 1,6), Schlag × `dmgMul`, Größe × `sizeMul`, Erfahrung × `xpMul` (dazu × 1,4). `begleiter`
   * (Gegnertypen) kommen mit (normal, gleiches Level). */
  elite: {
    sp: 'nippel', level: 2, name: 'Elite-Gribber', text: 'Gold mit Krone: zäh, greift weit und starrt dich an',
    hpMul: 2.2, dmgMul: 1.35, sizeMul: 1.3, xpMul: 2.5, begleiter: ['kebo'] as readonly GegnerTypId[], tempo: 1.1,
  } as const,
  /** die kurze Testwelle nach der Mutationsverbesserung: die neue Kraft ausprobieren */
  test: { arten: ['kebo', 'fwuop', 'flitzkebo'], level: 2 } as AblaufWelle,
} as const;
