/** Runde 3, Schritt 3: die Gegner-KI – Rollen, ihre Zahlen und die zehn Gegnertypen an EINER Stelle.
 *
 * Eine **Rolle** sagt, wie ein Gegner kämpft (src/game/sim.ts `enemyStep` liest nur von hier):
 * - `nah` – Nahkämpfer: verteilen sich im Ring um den Helden (jeder bekommt einen eigenen Winkel), kein Pulk auf einer Seite.
 * - `fern` – Fernkämpfer: halten ihren Abstand in einem Band (rücken nach, weichen zurück – nie endlos).
 * - `heiler` – heilen den am schwersten Verletzten und bleiben hinter der Front.
 * - `tank` – stellen sich zwischen den Helden und die eigenen Fernkämpfer/Heiler/Beschwörer (ohne solche: Nahkampf).
 * - `springer` – kündigen den Sprung an (Ausholen + Zielmarke), Schaden erst bei der Landung; dazwischen wie `nah`.
 * - `beschwoerer` – halten weiten Abstand und rufen kleine Helfer, nie mehr als `limit` lebende zugleich.
 *
 * Ohne Typ ergibt sich die Rolle aus der Art und den Werkstatt-Schaltern (`rolleAus`): Heiler-Schalter → heiler, Fernkampf → fern,
 * Sprungbeine → springer, Panzerkäfer → tank, sonst nah. Die GM-Schalter `ranged`/`healer` entscheiden immer, WAS er kann (schießen,
 * heilen): ein Heiler-Typ ohne Heiler-Schalter kämpft nach seinen Schaltern.
 *
 * Ein **Gegnertyp** ist eine Art + Rolle + Werte + Änderungen (`mods`, src/game/aliens.ts – sie sind auch sein Look, kein neues Modell).
 * Der Ablauf (src/game/helden.ts `ABLAUF`) nennt Typen; die Sim baut daraus Art und eigene Werte (`Tune`). */
import type { Species } from './data.ts';
import type { ModId } from './aliens.ts';
import { NEUE_GEGNER } from './erweiterungDaten.ts';

export type Rolle = 'nah' | 'fern' | 'heiler' | 'tank' | 'springer' | 'beschwoerer';
export const ROLLE_NAMEN: Readonly<Record<Rolle, string>> = {
  nah: 'Nahkämpfer', fern: 'Fernkämpfer', heiler: 'Heiler', tank: 'Tank', springer: 'Springer', beschwoerer: 'Beschwörer',
};

/** Alle Zahlen der Gegner-KI. Zeiten in s, Wege in m (Kantenabstand = zwischen den Körperkanten), Anteile 0–1. */
export const GEGNER_KI = {
  /** Ausholen bis zum Treffer: Nahkampf / Schuss (die Figur in src/creatures/beetles.ts holt genau so lange aus) */
  ausholen: { nah: 0.5, fern: 0.55 },
  /** Lenken: so schnell folgt die Laufrichtung dem Wunsch (1/s; gedämpft, kein Zucken). Ankommen: näher als `ruhe` m am Ziel bleibt er
   * stehen und läuft erst wieder ab `los` m (Hysterese); unter `bremse` m wird er sanft langsamer */
  lenk: 7, ruhe: 0.2, los: 0.5, bremse: 0.9,
  /** Nahkämpfer-Ring: alle `plan` s neu verteilt (gleichmäßig nach ihrer Reihenfolge rundum, so kreuzt keiner den anderen); der Platz eines
   * Gegners dreht höchstens `dreh` rad/s; er steht `steh` × Reichweite vor dem Helden (mind. `stehMin` m Kantenabstand); auf dem Weg
   * dorthin läuft er höchstens `bogen` rad je Wegpunkt um den Helden herum; passen nicht alle in den Ring, warten die übrigen
   * `ring2` m weiter außen (Warteschlange). Runde 3, Schritt 4: wen ein Nahkampf-Held angeht, wer dabei näher als `stellt` m (Kantenabstand)
   * ist und `stelltNach` s lang nicht getroffen wurde, bleibt auf seinem Winkel und stellt sich (vorher liefen kleine Helfer endlos um den
   * langsamen BORK herum: ein Lauf hing 5 Minuten) */
  ring: { plan: 0.25, dreh: 1.6, steh: 0.45, stehMin: 0.12, bogen: 0.55, platz: 0.25, ring2: 1.4, stellt: 3, stelltNach: 1.5 },
  /** Fernkämpfer: Wunschband als Anteil der Reichweite (unten/oben); zurück nur, wenn er unter `nah` ist, höchstens `weg` s am Stück, danach
   * `rast` s kein Zurückweichen; so nah am Rand (m) weicht er seitlich statt zurück */
  fern: { nah: 0.5, fern: 0.85, weg: 1.6, rast: 2, rand: 1.8 },
  /** Heiler: sucht Verletzte bis `blick` m weit (der Verletzteste zuerst; ein neuer muss `wechsel` Lebensanteil schlechter dran sein), heilt
   * bis `reich` m (Mitte zu Mitte) `menge` + `jeLevel` × Level alle `cd` s, steht `hinter` m hinter seinem Schützling (vom Helden aus) und
   * nie näher als `fern.nah` × Reichweite am Helden; ohne Front und Schützling hält er sein Band wie ein Fernkämpfer */
  heiler: { blick: 14, reich: 5, wechsel: 0.15, menge: 9, jeLevel: 2, cd: 3.2, hinter: 1.6 },
  /** Tank: steht `vor` m vor seinen Schützlingen (zum Helden hin); kommt der Held näher als `greift` m (Kantenabstand), greift er an, und
   * erst ab `loest` m geht er zurück in die Linie */
  tank: { vor: 1.8, greift: 1.4, loest: 3 },
  /** Springer (jeder mit Sprungbeinen): Sprung bei `min`–`max` m Kantenabstand, alle `cd` s; `ansage` s Ausholen mit Zielmarke (wo der
   * Held stand), `flug` s in der Luft, Landung trifft jeden Blob bis `radius` m um die Marke mit `anteil` seines Schlags und stößt `stoss`
   * weg; danach `erholt` s Pause */
  springer: { min: 2.4, max: 7.5, cd: 3.5, ansage: 0.6, flug: 0.45, radius: 1.1, anteil: 0.8, stoss: 4, erholt: 0.5 },
  /** Beschwörer: hält `band` m (Kantenabstand) zum Helden; ruft alle `cd` s (der erste nach `erst` s wach) mit `ruf` s Ansage `n` Helfer der
   * Art `art` (Leben × `leben`, Schlag × `schlag`, Größe × `groesse`, keine Erfahrung) – nie mehr als `limit` lebende zugleich. Fällt er,
   * zerfallen seine Helfer */
  beschwoerer: { band: [5, 7.2] as readonly [number, number], cd: 5.5, erst: 1.5, ruf: 0.8, n: 1, limit: 2, art: 'zwick' as Species, leben: 0.35, schlag: 0.6, groesse: 0.7 },
  /** Feststecken: will er laufen, kommt aber `zeit` s lang auf weniger als `anteil` seines Wegs, nimmt er die andere Seite um das Hindernis
   * und läuft `umweg` s seitlich daran vorbei; steckt er binnen `wieder` s erneut, sucht er einen Weg drumherum (Raster `raster` m) und
   * folgt ihm höchstens `pfadZeit` s */
  stecken: { zeit: 0.45, anteil: 0.35, umweg: 0.9, wieder: 3, raster: 0.6, pfadZeit: 6 },
  /** Trennung: kein Körper steckt im anderen – nach allen Schritten `runden` Durchgänge; der Held gibt `held` des Schubs selbst nach */
  trennung: { runden: 5, held: 0.15 },
  /** Trampelfüße, Würgeschleim und Stachelkamm hatten kein Ausholen (Stampfer bzw. Wurf sofort): jetzt Ansage, der Stampfer kommt `stampf` s
   * später, der Wurf `wurf` s später */
  stampf: 0.45, wurf: 0.35,
} as const;

export type BasisGegnerTypId = 'kebo' | 'flitzkebo' | 'fwuop' | 'hopsbock' | 'peckmo' | 'helmpeckmo' | 'trisdy' | 'gweep' | 'brutrufer' | 'gribber';
/** Gespräch 2: die neuen Arten der zehn neuen Planeten kommen als eigene Typen dazu (src/game/erweiterungDaten.ts) */
export type GegnerTypId = string;
export interface GegnerTyp {
  id: GegnerTypId; name: string; sp: Species; rolle: Rolle;
  /** seine Änderungen obendrauf (auf die der Art) – Wirkung und Look */
  mods: readonly ModId[];
  /** Faktoren auf die Art: Leben, Schlag, Größe, Erfahrung */
  hpMul: number; dmgMul: number; sizeMul: number; xpMul: number;
  /** was ihn besonders macht / welche Aufgabe er stellt (ein Satz) */
  text: string;
}
const BASIS_TYPEN: Readonly<Record<BasisGegnerTypId, GegnerTyp>> = {
  kebo: { id: 'kebo', name: 'Kebo', sp: 'zwick', rolle: 'nah', mods: [], hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1,
    text: 'Der Grundgegner: kommt im Rudel und umzingelt dich von allen Seiten.' },
  flitzkebo: { id: 'flitzkebo', name: 'Flitzkebo', sp: 'zwick', rolle: 'nah', mods: ['flink', 'glas'], hpMul: 0.85, dmgMul: 0.8, sizeMul: 0.85, xpMul: 1.1,
    text: 'Flink und gläsern: ist sofort da und beißt hart, hält aber kaum etwas aus – zuerst erwischen.' },
  fwuop: { id: 'fwuop', name: 'Fwuop', sp: 'falter', rolle: 'nah', mods: [], hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1,
    text: 'Flattert über Steine und Wasser hinweg und sucht sich eine freie Seite.' },
  hopsbock: { id: 'hopsbock', name: 'Hopsbock', sp: 'zwick', rolle: 'springer', mods: ['sprung', 'hoerner'], hpMul: 1.1, dmgMul: 1, sizeMul: 1.1, xpMul: 1.3,
    text: 'Duckt sich, zeigt mit einer Marke, wo er landet, und springt – wer dort noch steht, wird getroffen und weggestoßen.' },
  peckmo: { id: 'peckmo', name: 'Peckmo', sp: 'panzer', rolle: 'tank', mods: [], hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1,
    text: 'Langsam und zäh: stellt sich vor die Schützen und Heiler seiner Gruppe.' },
  helmpeckmo: { id: 'helmpeckmo', name: 'Helmpeckmo', sp: 'panzer', rolle: 'tank', mods: ['helm', 'saugfuesse'], hpMul: 0.9, dmgMul: 0.85, sizeMul: 1.05, xpMul: 1.3,
    text: 'Eine Mauer mit Helm: von vorn kaum zu knacken und nicht wegzuschieben – von der Seite angreifen oder erst die dahinter.' },
  trisdy: { id: 'trisdy', name: 'Trisdy', sp: 'spucker', rolle: 'fern', mods: [], hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1,
    text: 'Hält Abstand und spuckt; kommst du näher, weicht er ein Stück zurück.' },
  gweep: { id: 'gweep', name: 'Gweep', sp: 'heiler', rolle: 'heiler', mods: [], hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1,
    text: 'Heilt immer den am schwersten Verletzten und versteckt sich hinter der Front.' },
  brutrufer: { id: 'brutrufer', name: 'Brutrufer', sp: 'spucker', rolle: 'beschwoerer', mods: ['kreisch'], hpMul: 1.2, dmgMul: 0.8, sizeMul: 1.1, xpMul: 1.5,
    text: 'Bleibt weit weg und ruft kleine Kebos herbei (höchstens zwei zugleich) – fällt er, zerfallen sie.' },
  gribber: { id: 'gribber', name: 'Gribber', sp: 'nippel', rolle: 'nah', mods: [], hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1,
    text: 'Langer Zwickarm und Hypnoblick: starrt dich an, dann reicht sein Zwick weiter und trifft sicher.' },
};
// Gespräch 2: die neuen Gegnertypen (Art + Rolle + Änderungen) – sie zeigen auf die neuen UMA-Arten
const NEUE_TYPEN: Record<string, GegnerTyp> = Object.fromEntries(NEUE_GEGNER.map((g) => [g.id, {
  id: g.id, name: g.name, sp: g.sp as Species, rolle: g.rolle, mods: g.mods as readonly ModId[], hpMul: g.hpMul, dmgMul: g.dmgMul, sizeMul: g.sizeMul, xpMul: g.xpMul, text: g.text,
}]));
export const GEGNER_TYPEN: Readonly<Record<GegnerTypId, GegnerTyp>> = { ...BASIS_TYPEN, ...NEUE_TYPEN };
export const GEGNER_TYP_IDS: readonly GegnerTypId[] = [...(Object.keys(BASIS_TYPEN) as BasisGegnerTypId[]), ...Object.keys(NEUE_TYPEN)];
export const BASIS_GEGNER_TYP_IDS: readonly BasisGegnerTypId[] = Object.keys(BASIS_TYPEN) as BasisGegnerTypId[];
export const isGegnerTyp = (v: unknown): v is GegnerTypId => typeof v === 'string' && Object.hasOwn(GEGNER_TYPEN, v);

/** die Rolle eines Gegners aus seinem Typ (falls einer) und seinen Werten (Werkstatt-Schalter, Änderungen). Ein Typ-Heiler ohne Heiler-
 * Schalter bzw. ein Typ-Fernkämpfer ohne Fernkampf fällt auf die Schalter zurück (die GM-Werkstatt gilt immer) */
export function rolleAus(sp: Species, def: { ranged?: boolean; healer?: boolean; mods?: readonly string[] }, typ?: GegnerTypId): Rolle {
  const t = typ ? GEGNER_TYPEN[typ] : undefined;
  if (t && !(t.rolle === 'heiler' && !def.healer) && !(t.rolle === 'fern' && !def.ranged)) return t.rolle;
  if (def.healer) return 'heiler';
  if (def.ranged) return 'fern';
  if (def.mods?.includes('sprung')) return 'springer';
  if (sp === 'panzer') return 'tank';
  return 'nah';
}
