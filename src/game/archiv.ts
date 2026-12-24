/** Runde 3, Phase 3/3 (Gespräch 10): das Forschungsarchiv – welche Kreaturen und Mutationen der Spieler kennt, dauerhaft gezählt.
 * Rein: kein DOM, kein three (die Oberfläche ist src/ui/archiv.ts, die Bilder src/ui/archivbilder.ts).
 *
 * ## Einträge
 *   - **Kreaturen** (`KREATUREN`, Reihenfolge = Reihenfolge im Buch): die zehn Gegnertypen (src/game/gegnertypen.ts), der Elitegegner des
 *     Ablaufs (`ABLAUF.elite`, src/game/helden.ts) und der Endboss der Planeten (src/game/boss.ts). Namen, Rollen, Änderungen und Zahlen
 *     kommen von dort (eine Änderung dort zeigt das Archiv mit); hier stehen nur die Texte des Buchs (`TEXTE`).
 *   - **Mutationen** (`MUTATION_IDS`): alle Mutationen, die der Blob im Lauf wählen kann (`PARTS` ohne den Tackle) – je Platz (Kopf, Körper, Hand, Rücken, Füße, Spezial) mehrere.
 *
 * ## Meilensteine (nur hier, `ARCHIV_MEILENSTEINE`)
 *   1 Begegnung → Name, Abbildung und Grunddaten · 5 besiegt → Verhalten · 10 besiegt → mögliche Mutationen · 25 besiegt → erweiterte
 *   biologische Daten. Eine neue Stufe (z. B. 50 / 100 besiegt) ist EIN Eintrag mehr in der Tabelle; ihr Text je Kreatur kommt aus
 *   `TEXTE[id].extra[stufe]` (fehlt er, steht im Buch „Noch keine Aufzeichnungen.“). Der Forschungsfortschritt folgt der Tabelle.
 *
 * ## Zählen (localStorage `ab.archiv.v1`)
 *   - Begegnung = der Gegner erscheint im eigenen Lauf; besiegt = er wurde getötet. Jeder Gegner zählt je Lauf höchstens einmal als Begegnung
 *     und einmal als besiegt (`ArchivLauf` merkt sich die Gegner-Ids), ein besiegter, der nie als erschienen gemeldet war, zählt beides.
 *   - **Zählen nicht:** Helfer (die Mini-Kebos des Brutrufers, Minis aus „Teilen“/„Ruft Hilfe“), die Brut des Endbosses (sonst ließe sich
 *     die Kebo-Forschung farmen – wie bei der DNA), die Echo-Puppen nach einer neuen Mutation, und der ganze GM-Testlauf (game.ts legt
 *     dann keinen `ArchivLauf` an).
 *   - Gegner ohne Typ (andere Planeten, Wächter, Anführer, Set-Mutanten) zählen zum Grundtyp ihrer Art (`GRUND_TYP`).
 *   - Mutationen: „erhalten“ = sie kam im Lauf neu an den Blob (die Startteile des Blobs zählen nicht); „Stufe“ = die höchste je erreichte.
 *   - Geschrieben wird höchstens einmal je Bild (`ArchivLauf.frame`), immer lesen – ändern – schreiben (zwei Tabs). Neuladen beginnt einen
 *     neuen Lauf; ein Ereignis des alten wird nie noch einmal gelesen, also nie doppelt gezählt.
 *
 * ## Neu im Archiv
 *   `gelesen[schluessel]` = wie viele Stufen eines Eintrags der Spieler im Buch schon gesehen hat. Mehr erreicht als gelesen = „Neu“
 *   (Punkt an der Lobby-Kachel, Band am Eintrag); das Aufschlagen des Eintrags setzt ihn auf gelesen. */
import { BASE_SPECIES, PARTS, type PartId, type Species } from './data.ts';
import { GEGNER_TYPEN, GEGNER_TYP_IDS, ROLLE_NAMEN, type GegnerTypId } from './gegnertypen.ts';
import { ERW_GRUND_TYP, ERW_TYP_PLANET } from './erweiterungDaten.ts';
import { modDef, type ModId } from './aliens.ts';
import { mergeMods } from './encounters.ts';
import { sameSpecies } from './alienSets.ts';
import { ABLAUF } from './helden.ts';
import { currentBoss, FAEHIGKEITEN } from './boss.ts';
import { DNA_BELOHNUNG } from './dna.ts';
import { PLANETS } from '../ui/lobbydata.ts';

// ---------------------------------------------------------------- Meilensteine
export type Zaehler = 'begegnet' | 'besiegt';
export interface Meilenstein {
  /** Schlüssel des Abschnitts im Buch */
  id: string;
  zaehler: Zaehler;
  /** ab so vielen (Begegnungen bzw. besiegten Exemplaren) */
  ab: number;
  /** Überschrift des Abschnitts */
  name: string;
  /** was er freischaltet (für „Noch 3 besiegte Exemplare bis …“) */
  zeigt: string;
}
/** DIE Tabelle der Forschungsstufen (aufsteigend). Eine weitere Stufe = ein Eintrag mehr, z. B.
 *   `{ id: 'geheimnis', zaehler: 'besiegt', ab: 50, name: 'Geheimnisse', zeigt: 'seltene Beobachtungen' }` */
export const ARCHIV_MEILENSTEINE: readonly Meilenstein[] = [
  { id: 'entdeckt', zaehler: 'begegnet', ab: 1, name: 'Grunddaten', zeigt: 'Name, Abbildung und Grunddaten' },
  { id: 'verhalten', zaehler: 'besiegt', ab: 5, name: 'Verhalten', zeigt: 'Verhaltensbeschreibung' },
  { id: 'mutationen', zaehler: 'besiegt', ab: 10, name: 'Mögliche Mutationen', zeigt: 'mögliche Mutationen' },
  { id: 'biologie', zaehler: 'besiegt', ab: 25, name: 'Erweiterte biologische Daten', zeigt: 'erweiterte biologische Daten' },
];

export interface KZahl { begegnet: number; besiegt: number }
const zahlVon = (z: KZahl | undefined, m: Meilenstein) => (z ? z[m.zaehler] : 0);
/** ist dieser Meilenstein erreicht? */
export const erreicht = (z: KZahl | undefined, m: Meilenstein | string): boolean => {
  const ms = typeof m === 'string' ? ARCHIV_MEILENSTEINE.find((x) => x.id === m) : m;
  return !!ms && zahlVon(z, ms) >= ms.ab;
};
/** wie viele Meilensteine erreicht sind (in Folge: eine Stufe zählt erst, wenn alle davor erreicht sind) */
export function stufenErreicht(z: KZahl | undefined): number {
  let n = 0;
  for (const m of ARCHIV_MEILENSTEINE) { if (!erreicht(z, m)) break; n++; }
  return n;
}
/** der nächste offene Meilenstein und wie viel bis dahin fehlt (null = alles erforscht) */
export function naechsterMeilenstein(z: KZahl | undefined): { m: Meilenstein; fehlt: number } | null {
  const i = stufenErreicht(z), m = ARCHIV_MEILENSTEINE[i];
  return m ? { m, fehlt: Math.max(0, m.ab - zahlVon(z, m)) } : null;
}
/** Forschungsfortschritt 0–1: erreichte Stufen + der Weg zur nächsten (ab dem vorigen Ziel desselben Zählers), geteilt durch alle Stufen */
export function fortschritt(z: KZahl | undefined): number {
  const all = ARCHIV_MEILENSTEINE.length, i = stufenErreicht(z);
  if (i >= all) return 1;
  const m = ARCHIV_MEILENSTEINE[i];
  const vorher = ARCHIV_MEILENSTEINE.slice(0, i).filter((x) => x.zaehler === m.zaehler).reduce((a, x) => Math.max(a, x.ab), 0);
  const teil = Math.min(1, Math.max(0, (zahlVon(z, m) - vorher) / Math.max(1, m.ab - vorher)));
  return Math.min(1, (i + teil) / all);
}

// ---------------------------------------------------------------- Kreaturen
export type KreaturId = GegnerTypId | 'elite' | 'boss';
export type KreaturArt = 'typ' | 'elite' | 'boss';
export const KREATUR_IDS: readonly KreaturId[] = [...GEGNER_TYP_IDS, 'elite', 'boss'];
export const isKreatur = (v: unknown): v is KreaturId => typeof v === 'string' && (KREATUR_IDS as readonly string[]).includes(v);

/** der Typ, zu dem ein Gegner ohne eigenen Typ zählt (andere Planeten, Wächter, Anführer) */
export const GRUND_TYP: Readonly<Record<Species, GegnerTypId>> = { zwick: 'kebo', falter: 'fwuop', panzer: 'peckmo', spucker: 'trisdy', heiler: 'gweep', nippel: 'gribber', schimmerfalter: 'fwuop', schimmerlaeufer: 'kebo', schimmerkriecher: 'trisdy', ...ERW_GRUND_TYP } as Record<Species, GegnerTypId>;

interface Text {
  /** Aussehen, Körperbau (Grunddaten) */
  beschreibung: string;
  /** wo auf dem Planeten er lebt */
  biom: string;
  /** Feldnotiz zur Biologie (ab 25 besiegt) */
  notiz: string;
  /** Texte weiterer Stufen (Meilenstein-Id → Text), z. B. für 50/100 besiegt */
  extra?: Readonly<Record<string, string>>;
}
const TEXTE: Readonly<Record<KreaturId, Text>> = {
  kebo: { biom: 'Moosweiden um den Landeplatz',
    beschreibung: 'Kleiner Panzerkäfer mit zwei Kneifzangen und bernsteinfarbenem Rückenschild.',
    notiz: 'Lebt in Rudeln von drei bis acht Tieren. Die Zangen wachsen mit jeder Häutung ein Stück – alte Kebos zwicken am härtesten.' },
  flitzkebo: { biom: 'Moosweiden, offene Laufwege',
    beschreibung: 'Ein schlanker Kebo auf langen Laufbeinen, der Panzer dünn und fast durchsichtig.',
    notiz: 'Der Glaspanzer ist dünn wie Zuckerguss: schnell gebildet, schnell zerbrochen. Sein Stoffwechsel brennt heiß – er hält nie still.' },
  fwuop: { biom: 'Über dem Leuchtteich',
    beschreibung: 'Falter mit vier schillernden Flügeln und pelzigem Leib; schwebt knapp über dem Boden.',
    notiz: 'Die Flügelschuppen leuchten im Dunkeln und verwirren Jäger. Er landet nie lange – am Boden wäre er leichte Beute.' },
  hopsbock: { biom: 'Pilzfeld, zwischen den Hutstielen',
    beschreibung: 'Stämmiger Kebo mit gebogenen Hörnern und kräftigen, gefalteten Sprungbeinen.',
    notiz: 'Die Sprungbeine speichern Kraft wie eine gespannte Feder. Vor jedem Satz duckt er sich tief – das ist sein Zeichen.' },
  peckmo: { biom: 'Steinfelder am Teichufer',
    beschreibung: 'Breiter Panzerkäfer mit dicken, türkisfarbenen Schildplatten, langsam und schwer.',
    notiz: 'Die Platten bestehen aus verdichtetem Moos und Kalk. Er schluckt kleine Steine, um sie härter zu machen.' },
  helmpeckmo: { biom: 'Pilzfeld, an den Engstellen',
    beschreibung: 'Ein Peckmo mit wuchtigem Stirnhelm und breiten Saugfüßen.',
    notiz: 'Die Saugfüße halten ihn wie festgeklebt am Boden. Der Helm ist nur vorn dick – seine Flanken bleiben weich.' },
  trisdy: { biom: 'Sporenhänge am Rand der Lichtung',
    beschreibung: 'Rundlicher Spucker mit einem prallen Drüsensack auf dem Rücken.',
    notiz: 'Der Drüsensack mischt Sporen mit Schleim. Ein voller Sack reicht für etwa ein Dutzend Schüsse, dann muss er nachreifen.' },
  gweep: { biom: 'Feuchte Mulden hinter den Rudeln',
    beschreibung: 'Weiche, helle Heilmade mit zwei leuchtenden Fühlern.',
    notiz: 'Aus den Fühlern tritt ein Heilschleim. Gweeps pflegen jeden Verletzten in ihrer Nähe – auch Tiere fremder Arten.' },
  brutrufer: { biom: 'Pilzfeld, im Schatten großer Hüte',
    beschreibung: 'Großer Spucker mit einem weit aufreißbaren Kreischmaul.',
    notiz: 'Unter seiner Haut reifen Eier; sein Schrei lässt sie schlüpfen. Ohne seinen Ruf zerfällt die Brut in Sekunden.' },
  gribber: { biom: 'Pilzfeld und Moosweiden',
    beschreibung: 'Birnenförmiges Wesen mit riesigen Spiralaugen, langen Zwickarmen und winzigen Füßen.',
    notiz: 'Sein Hypnoblick lähmt Beute für einen Herzschlag. Die Füße sind zu klein für den schweren Bauch – darum bleibt er langsam.' },
  elite: { biom: 'Pilzfeld, Ende der zweiten Stufe',
    beschreibung: 'Ein Gribber in Gold mit Krone, deutlich größer als seine Artgenossen.',
    notiz: 'Vermutlich das Leittier eines Gribber-Stocks. Mineralien vergolden ihre Haut mit dem Alter – je goldener, desto älter und zäher.' },
  boss: { biom: 'Brutkammern unter der Oberfläche',
    beschreibung: 'Riesige Brutmutter mit dickem Panzer, Hammerarmen und einem glühenden Kern.',
    notiz: 'Sie wechselt im Kampf ihre Gestalt und wirft dabei immer neue Brut aus. Ihr Kern glüht heißer, je stärker sie verletzt ist.' },
};

export interface BioWert { name: string; wert: string }
export interface KreaturDef {
  id: KreaturId; art: KreaturArt; name: string; sp: Species;
  /** die Änderungen, die er trägt (Look und Wirkung; schon mit denen der Art zusammengelegt) */
  mods: readonly ModId[];
  /** Elite-Look (Gold, Krone) */
  variant: 'elite' | null;
  flies: boolean;
  /** Farbe des Eintrags */
  farbe: string;
  planet: string; biom: string;
  /** Gegnertyp (Rolle) */
  rolle: string;
  beschreibung: string;
  /** besondere Verhaltensweise */
  verhalten: string;
  /** wo im Lauf er auftaucht (aus dem Ablauf gelesen) */
  auftritt: string;
  /** was er beim Sieg geben kann: Mutationen (Körperteile) und DNA je Exemplar */
  beute: readonly PartId[]; dna: number;
  /** erweiterte biologische Daten (ab 25 besiegt) */
  bio: readonly BioWert[]; notiz: string;
  extra: Readonly<Record<string, string>>;
}

const zahl = (n: number, d = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const planetName = (id: string) => PLANETS.find((p) => p.id === id)?.name ?? id;
/** was eine Art beim Sieg geben kann: die Teile, die von ihr stammen, sonst ihr Beute-Teil */
const beuteVon = (sp: Species): PartId[] => {
  const von = (Object.keys(PARTS) as PartId[]).filter((p) => p !== 'tackle' && PARTS[p].from === sp);
  return von.length ? von : [BASE_SPECIES[sp].gives];
};
/** in welchen Stufen des Ablaufs ein Typ vorkommt (z. B. „Stufe 1 · Landung, Stufe 2 · Pilzfeld“) */
function auftrittVon(id: GegnerTypId): string {
  const st = ABLAUF.stufen.map((s, i) => (s.wellen.some((w) => (w.arten as readonly string[]).includes(id)) ? `Stufe ${i + 1} · ${s.name}` : '')).filter(Boolean);
  if ((ABLAUF.elite.begleiter as readonly string[]).includes(id) && !st.length) st.push('mit dem Elitegegner');
  if ((ABLAUF.test.arten as readonly string[]).includes(id)) st.push('Testwelle');
  return st.length ? st.join(', ') : 'noch nirgends gesichtet';
}

function typDef(id: GegnerTypId): KreaturDef {
  const t = GEGNER_TYPEN[id], s = BASE_SPECIES[t.sp], tx = TEXTE[id];
  const pl = ERW_TYP_PLANET[id] ?? ABLAUF.planet;
  if (!tx) {
    // Gespräch 2: die neuen Gegnertypen der zehn neuen Planeten (Texte aus ihren Daten)
    return {
      id, art: 'typ', name: t.name, sp: t.sp, mods: mergeMods(s.mods, t.mods), variant: null, flies: !!s.flies, farbe: s.colour,
      planet: `Planet ${PLANETS.find((p) => p.id === pl)?.nr ?? 1} · ${planetName(pl)}`, biom: planetName(pl), rolle: ROLLE_NAMEN[t.rolle],
      beschreibung: t.text, verhalten: t.text, auftritt: auftrittVon(id), beute: beuteVon(t.sp), dna: DNA_BELOHNUNG.gegner,
      bio: [
        { name: 'Leben', wert: zahl(Math.round(s.hp * t.hpMul)) }, { name: 'Schlag', wert: zahl(s.dmg * t.dmgMul, 1) },
        { name: 'Tempo', wert: `${zahl(s.speed, 1)} m/s` }, { name: 'Körpergröße', wert: `${zahl(s.r * t.sizeMul * 2, 1)} m` },
        { name: 'Reichweite', wert: `${zahl(s.range, 1)} m` }, { name: 'Erfahrung', wert: zahl(Math.round(s.xp * t.xpMul)) },
      ],
      notiz: `${t.name} lebt auf ${planetName(pl)}.`, extra: {},
    };
  }
  return {
    id, art: 'typ', name: t.name, sp: t.sp, mods: mergeMods(s.mods, t.mods), variant: null, flies: !!s.flies, farbe: s.colour,
    planet: `Planet ${PLANETS.find((p) => p.id === ABLAUF.planet)?.nr ?? 1} · ${planetName(ABLAUF.planet)}`, biom: tx.biom, rolle: ROLLE_NAMEN[t.rolle],
    beschreibung: tx.beschreibung, verhalten: t.text, auftritt: auftrittVon(id), beute: beuteVon(t.sp), dna: DNA_BELOHNUNG.gegner,
    bio: [
      { name: 'Leben', wert: zahl(Math.round(s.hp * t.hpMul)) },
      { name: 'Schlag', wert: zahl(s.dmg * t.dmgMul, 1) },
      { name: 'Tempo', wert: `${zahl(s.speed, 1)} m/s` },
      { name: 'Körpergröße', wert: `${zahl(s.r * t.sizeMul * 2, 1)} m` },
      { name: 'Reichweite', wert: `${zahl(s.range, 1)} m` },
      { name: 'Erfahrung', wert: zahl(Math.round(s.xp * t.xpMul)) },
    ],
    notiz: tx.notiz, extra: tx.extra ?? {},
  };
}
function eliteDef(): KreaturDef {
  const E = ABLAUF.elite, s = BASE_SPECIES[E.sp], tx = TEXTE.elite;
  const mit = E.begleiter.map((b) => GEGNER_TYPEN[b]?.name ?? b).join(', ');
  return {
    id: 'elite', art: 'elite', name: E.name, sp: E.sp, mods: mergeMods(s.mods, []), variant: 'elite', flies: !!s.flies, farbe: '#ffd35a',
    planet: `Planet ${PLANETS.find((p) => p.id === ABLAUF.planet)?.nr ?? 1} · ${planetName(ABLAUF.planet)}`, biom: tx.biom, rolle: `Elitegegner (${ROLLE_NAMEN.nah})`,
    beschreibung: tx.beschreibung, verhalten: `${E.text}.${mit ? ` Kommt mit Begleitung (${mit}) am Ende von Stufe ${ABLAUF.stufen.length}.` : ''}`,
    auftritt: `Ende von Stufe ${ABLAUF.stufen.length} · ${ABLAUF.stufen[ABLAUF.stufen.length - 1]?.name ?? ''}`.trim(),
    beute: beuteVon(E.sp), dna: DNA_BELOHNUNG.elite,
    bio: [
      { name: 'Leben', wert: `${zahl(Math.round(s.hp * E.hpMul))} (dazu Elite-Panzer)` },
      { name: 'Schlag', wert: zahl(s.dmg * E.dmgMul, 1) },
      { name: 'Tempo', wert: `${zahl(s.speed, 1)} m/s` },
      { name: 'Körpergröße', wert: `${zahl(s.r * E.sizeMul * 2, 1)} m` },
      { name: 'Reichweite', wert: `${zahl(s.range, 1)} m` },
      { name: 'Erfahrung', wert: zahl(Math.round(s.xp * E.xpMul)) },
    ],
    notiz: tx.notiz, extra: tx.extra ?? {},
  };
}
function bossDef(): KreaturDef {
  const B = currentBoss(), tx = TEXTE.boss;
  const an = PLANETS.filter((p) => B.planeten[p.id]?.an !== false && p.id !== ABLAUF.planet).map((p) => p.name);
  const faehig = [...new Set(B.phasen.flatMap((p) => p.faehigkeiten.map((f) => FAEHIGKEITEN[f.id]?.name).filter(Boolean)))];
  return {
    id: 'boss', art: 'boss', name: B.name, sp: 'panzer', mods: [], variant: null, flies: false, farbe: '#ff8a3a',
    planet: an.length ? `Endboss auf ${an.join(', ')}` : 'Endboss der Planeten', biom: tx.biom, rolle: 'Endboss',
    beschreibung: tx.beschreibung,
    verhalten: `${B.text}. ${B.phasen.length} Gestalten: ${B.phasen.map((p) => p.name).join(' → ')}. Sie kann: ${faehig.join(', ')} – und wirft Brut aus, die sie heilt.`,
    auftritt: 'am Ende eines Planeten (nicht auf Planet 1)', beute: [], dna: DNA_BELOHNUNG.endboss,
    bio: [
      { name: 'Leben', wert: zahl(B.leben) },
      { name: 'Schlag', wert: zahl(B.schaden, 1) },
      { name: 'Tempo', wert: `${zahl(B.tempo, 1)} m/s` },
      { name: 'Körpergröße', wert: `${zahl(B.groesse * 2, 1)} m` },
      { name: 'Gestalten', wert: zahl(B.phasen.length) },
      { name: 'Erfahrung', wert: zahl(B.erfahrung) },
    ],
    notiz: tx.notiz, extra: tx.extra ?? {},
  };
}
/** ein Eintrag (frisch gebaut: Namen und Zahlen folgen dem Spiel) */
export function kreatur(id: KreaturId): KreaturDef { return id === 'elite' ? eliteDef() : id === 'boss' ? bossDef() : typDef(id); }
export const kreaturen = (): KreaturDef[] => KREATUR_IDS.map(kreatur);

/** Gespräch 7: Was mehr als 4 gleiche Mutationen trägt, ist dieselbe Spezies. Der UMA-Dex zeigt je Spezies einen Eintrag
 * (z. B. Gribber und der Elite-Gribber sind eine Spezies); die Zähler aller Vertreter werden dabei zusammengelegt. */
function baueArten(): { ids: KreaturId[]; von: Record<KreaturId, KreaturId> } {
  const ids: KreaturId[] = [], von = {} as Record<KreaturId, KreaturId>;
  for (const id of KREATUR_IDS) {
    const mods = kreatur(id).mods;
    const rep = ids.find((r) => sameSpecies(kreatur(r).mods, mods));
    if (rep) von[id] = rep; else { ids.push(id); von[id] = id; }
  }
  return { ids, von };
}
const ARTEN = baueArten();
/** die Spezies-Einträge des UMA-Dex (je mehr als 4 gleiche Mutationen nur der erste Vertreter) */
export const ARTEN_IDS: readonly KreaturId[] = ARTEN.ids;
/** jeder Kreatur-Eintrag → sein Spezies-Eintrag im UMA-Dex */
export const ART_VON: Readonly<Record<KreaturId, KreaturId>> = ARTEN.von;
export const artVon = (id: KreaturId): KreaturId => ART_VON[id] ?? id;
/** die Änderungen eines Eintrags mit Namen und Text */
export const modsMitText = (k: KreaturDef) => k.mods.map((m) => modDef(m)).filter((m): m is NonNullable<typeof m> => !!m);

// ---------------------------------------------------------------- Mutationen
export type MutationId = Exclude<PartId, 'tackle'>;
export const MUTATION_IDS: readonly MutationId[] = (Object.keys(PARTS) as PartId[]).filter((p): p is MutationId => p !== 'tackle');
export const isMutation = (v: unknown): v is MutationId => typeof v === 'string' && (MUTATION_IDS as readonly string[]).includes(v);
export interface MZahl { erhalten: number; stufe: number }
/** höchste Stufe einer Mutation */
export const MUTATION_STUFEN = 3;
/** die drei Stufen einer Mutation (Text je Stufe) */
export const mutationStufen = (p: MutationId): string[] => [PARTS[p].intro, PARTS[p].up[0], PARTS[p].up[1]];
/** von welchen Kreaturen eine Mutation kommt */
export const mutationHerkunft = (p: MutationId): KreaturId[] => { const k = ARTEN_IDS.filter((x) => kreatur(x).beute.includes(p)); return k.length ? k : ['kebo']; };

// ---------------------------------------------------------------- Speicher
export const ARCHIV_KEY = 'ab.archiv.v1';
export const ARCHIV_GRENZE = 9_999_999;
export interface ArchivStand {
  version: 1;
  kreaturen: Partial<Record<KreaturId, KZahl>>;
  mutationen: Partial<Record<MutationId, MZahl>>;
  /** je Eintrag ('k:kebo', 'm:schere'): so viele Stufen hat der Spieler im Buch schon gesehen */
  gelesen: Record<string, number>;
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const ganz = (v: unknown, hi = ARCHIV_GRENZE): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : 0);
const leer = (): ArchivStand => ({ version: 1, kreaturen: {}, mutationen: {}, gelesen: {} });

/** jede Eingabe (kaputt, alt, JSON-Text) → ein gültiger Stand; wirft nie. Besiegt ist nie mehr als begegnet. */
export function sanitizeArchiv(raw: unknown): ArchivStand {
  try {
    let d = raw;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return leer(); } }
    if (!obj(d)) return leer();
    const out = leer();
    if (obj(d.kreaturen)) for (const id of KREATUR_IDS) {
      const z = d.kreaturen[id];
      if (!obj(z)) continue;
      const besiegt = ganz(z.besiegt), begegnet = Math.max(ganz(z.begegnet), besiegt);
      if (begegnet > 0) out.kreaturen[id] = { begegnet, besiegt };
    }
    if (obj(d.mutationen)) for (const id of MUTATION_IDS) {
      const z = d.mutationen[id];
      if (!obj(z)) continue;
      const stufe = ganz(z.stufe, MUTATION_STUFEN), erhalten = ganz(z.erhalten);
      if (erhalten > 0 || stufe > 0) out.mutationen[id] = { erhalten, stufe: Math.max(stufe, erhalten > 0 ? 1 : 0) };
    }
    if (obj(d.gelesen)) for (const [k, v] of Object.entries(d.gelesen)) if (/^[km]:[a-z]{2,20}$/.test(k) && ganz(v, 99) > 0) out.gelesen[k] = ganz(v, 99);
    return out;
  } catch { return leer(); }
}

let store: Store | null = null;
let current: ArchivStand = leer();
let geladen = false;
const listeners = new Set<() => void>();
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function lies(): ArchivStand {
  let t: string | null = null;
  try { t = store?.getItem(ARCHIV_KEY) ?? null; } catch { t = null; }
  return t ? sanitizeArchiv(t) : (store ? leer() : current);
}
function schreib(next: ArchivStand) {
  current = next;
  try { store?.setItem(ARCHIV_KEY, JSON.stringify(next)); } catch { /* Speicher voll/gesperrt: gilt bis die Seite zugeht */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* ein Zuhörer darf das Speichern nicht brechen */ } });
}
function aendere(fn: (d: ArchivStand) => void): ArchivStand {
  if (!geladen) ladeArchiv();
  const d = lies();
  fn(d);
  schreib(sanitizeArchiv(d));
  return current;
}
/** den Stand laden (Standard: localStorage; null = nur im Speicher, z. B. in Prüfungen) */
export function ladeArchiv(storage: Store | null = defaultStore()): ArchivStand {
  store = storage;
  geladen = true;
  current = store ? lies() : leer();
  return current;
}
export const archivStand = (): ArchivStand => { if (!geladen) ladeArchiv(); return current; };
export function onArchiv(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export const kZahl = (id: KreaturId, s: ArchivStand = archivStand()): KZahl => s.kreaturen[id] ?? { begegnet: 0, besiegt: 0 };
/** die zusammengelegten Zahlen einer Spezies (alle Vertreter, die >4 gleiche Mutationen teilen) */
export function artZahl(id: KreaturId, s: ArchivStand = archivStand()): KZahl {
  const rep = artVon(id);
  let begegnet = 0, besiegt = 0;
  for (const x of KREATUR_IDS) if (artVon(x) === rep) { const z = kZahl(x, s); begegnet += z.begegnet; besiegt += z.besiegt; }
  return { begegnet, besiegt };
}
export const mZahl = (id: MutationId, s: ArchivStand = archivStand()): MZahl => s.mutationen[id] ?? { erhalten: 0, stufe: 0 };
/** bekannt = mindestens einmal begegnet / erhalten (sonst: Silhouette) */
export const kreaturBekannt = (id: KreaturId, s?: ArchivStand) => artZahl(id, s).begegnet > 0;
export const mutationBekannt = (id: MutationId, s?: ArchivStand) => mZahl(id, s).stufe > 0;

/** der Schlüssel eines Eintrags für „gelesen“ */
export const schluessel = (art: 'k' | 'm', id: string) => `${art}:${id}`;
/** wie viele Stufen ein Eintrag erreicht hat (Kreatur: Meilensteine; Mutation: ihre höchste Stufe) */
export function stufenVon(key: string, s: ArchivStand = archivStand()): number {
  const [art, id] = key.split(':');
  if (art === 'k' && isKreatur(id)) return stufenErreicht(artZahl(id, s));
  if (art === 'm' && isMutation(id)) return mZahl(id, s).stufe;
  return 0;
}
export const istNeu = (key: string, s: ArchivStand = archivStand()) => stufenVon(key, s) > (s.gelesen[key] ?? 0);
/** alle Einträge mit etwas Neuem (Schlüssel) */
export const neueEintraege = (s: ArchivStand = archivStand()): string[] =>
  [...ARTEN_IDS.map((k) => schluessel('k', k)), ...MUTATION_IDS.map((m) => schluessel('m', m))].filter((k) => istNeu(k, s));
/** der Spieler hat den Eintrag aufgeschlagen: alles bis jetzt gilt als gelesen */
export function markiereGelesen(key: string) {
  if (!istNeu(key)) return;
  aendere((d) => { d.gelesen[key] = stufenVon(key, d); });
}

// ---------------------------------------------------------------- der Lauf (game.ts)
/** was das Archiv von einem Gegner der Sim braucht (sim.ts `Enemy`, nur gelesen) */
export interface ArchivGegner {
  id: number; sp: Species; dummy?: boolean; mini?: boolean; boss?: boolean; brood?: boolean; herr?: number;
  unique?: { elite?: boolean } | null; tune?: { typ?: GegnerTypId } | null;
}
/** zu welchem Eintrag ein Gegner zählt; null = er zählt nicht (Helfer, Brut, Echo-Puppe) */
export function kreaturVon(e: ArchivGegner): KreaturId | null {
  if (e.dummy || e.mini || e.brood || e.herr) return null;
  if (e.boss) return 'boss';
  if (e.unique?.elite) return 'elite';
  const t = e.tune?.typ;
  if (t && Object.hasOwn(GEGNER_TYPEN, t)) return t;
  return GRUND_TYP[e.sp] ?? null;
}
export interface ArchivSim { enemies: readonly ArchivGegner[]; parts: ReadonlyMap<PartId, number> }
/** ein Ereignis der Sim (nur 'spawn' und 'kill' mit ihrer Gegner-Id werden gelesen) */
type ArchivEv = { e: string; id?: number | string };

/** Ein Spieler-Lauf fürs Archiv. game.ts: `new ArchivLauf(sim)` in `newSim` (nur `spielen`, nie im GM-Testlauf), `event(sim, ev)` je
 * Ereignis (vorn in `onEvent`), `frame(sim)` je Bild (schreibt höchstens einmal), `ende(sim)` bei Sieg/Niederlage und bevor ein
 * neuer Lauf beginnt. Nach `ende` zählt nichts mehr. */
export class ArchivLauf {
  /** die Gegner dieses Laufs, die schon als Begegnung zählen (Id → Eintrag) bzw. als besiegt */
  private gesehen = new Map<number, KreaturId>();
  private besiegt = new Set<number>();
  /** Gegner, die nicht zählen (Helfer …) */
  private nie = new Set<number>();
  /** Stufen der Mutationen in diesem Lauf (Start: was der Blob schon hatte – das zählt nicht) */
  private teile = new Map<PartId, number>();
  private plus: { k: Partial<Record<KreaturId, KZahl>>; m: Partial<Record<MutationId, MZahl>> } = { k: {}, m: {} };
  private offen = false;
  private fertig = false;
  /** Einträge, die in diesem Lauf eine neue Stufe erreicht haben (für „Neu im Archiv“) */
  readonly neu = new Set<string>();
  constructor(sim?: ArchivSim) { if (sim) for (const [p, l] of sim.parts) this.teile.set(p, l); }

  private zaehle(e: ArchivGegner, tot: boolean) {
    if (this.fertig || this.nie.has(e.id)) return;
    let k = this.gesehen.get(e.id);
    if (!k) {
      const id = kreaturVon(e);
      if (!id) { this.nie.add(e.id); return; }
      k = id;
      this.gesehen.set(e.id, k);
      (this.plus.k[k] ??= { begegnet: 0, besiegt: 0 }).begegnet++;
      this.offen = true;
    }
    if (tot && !this.besiegt.has(e.id)) {
      this.besiegt.add(e.id);
      (this.plus.k[k] ??= { begegnet: 0, besiegt: 0 }).besiegt++;
      this.offen = true;
    }
  }
  /** ein Ereignis der Sim: 'spawn' = Begegnung, 'kill' = besiegt (Gegner aus `sim.enemies`). game.ts ruft es vorn in `onEvent` */
  event(sim: ArchivSim, ev: ArchivEv) {
    if (this.fertig || (ev.e !== 'spawn' && ev.e !== 'kill') || typeof ev.id !== 'number') return;
    const e = sim.enemies.find((x) => x.id === ev.id);
    if (e) this.zaehle(e, ev.e === 'kill');
    else if (ev.e === 'kill' && this.gesehen.has(ev.id)) this.zaehle({ id: ev.id, sp: 'zwick' }, true);
  }
  /** mehrere Ereignisse auf einmal (wie `event` je Ereignis) */
  feed(sim: ArchivSim, events: readonly ArchivEv[]) { for (const ev of events) this.event(sim, ev); }
  /** je Bild: neu sichtbare Gegner (falls ein 'spawn' fehlte), neue/verbesserte Mutationen; dann höchstens ein Schreiben */
  frame(sim: ArchivSim) {
    if (this.fertig) return;
    for (const e of sim.enemies) if ((e as { alive?: boolean }).alive !== false && !this.gesehen.has(e.id) && !this.nie.has(e.id)) this.zaehle(e, false);
    for (const [p, l] of sim.parts) {
      if (!isMutation(p)) continue;
      const vor = this.teile.get(p) ?? 0;
      if (l <= vor) continue;
      this.teile.set(p, l);
      const m = (this.plus.m[p] ??= { erhalten: 0, stufe: 0 });
      if (vor === 0) m.erhalten++;
      m.stufe = Math.max(m.stufe, Math.min(MUTATION_STUFEN, l));
      this.offen = true;
    }
    this.schreiben();
  }
  private schreiben() {
    if (!this.offen) return;
    const plus = this.plus;
    this.plus = { k: {}, m: {} };
    this.offen = false;
    aendere((d) => {
      const vorArt = new Map(ARTEN_IDS.map((rep) => [rep, stufenErreicht(artZahl(rep, d))]));
      for (const id of KREATUR_IDS) {
        const p = plus.k[id];
        if (!p) continue;
        const z = d.kreaturen[id] ?? { begegnet: 0, besiegt: 0 };
        z.begegnet = Math.min(ARCHIV_GRENZE, z.begegnet + p.begegnet);
        z.besiegt = Math.min(ARCHIV_GRENZE, z.besiegt + p.besiegt);
        d.kreaturen[id] = z;
      }
      for (const rep of ARTEN_IDS) if (stufenErreicht(artZahl(rep, d)) > (vorArt.get(rep) ?? 0)) this.neu.add(schluessel('k', rep));
      for (const id of MUTATION_IDS) {
        const p = plus.m[id];
        if (!p) continue;
        const z = d.mutationen[id] ?? { erhalten: 0, stufe: 0 }, vor = z.stufe;
        z.erhalten = Math.min(ARCHIV_GRENZE, z.erhalten + p.erhalten);
        z.stufe = Math.max(z.stufe, p.stufe);
        d.mutationen[id] = z;
        if (z.stufe > vor) this.neu.add(schluessel('m', id));
      }
    });
  }
  /** der Lauf ist vorbei (Sieg, Niederlage, Abbruch): den Rest schreiben, danach zählt nichts mehr. Gibt die neuen Einträge zurück. */
  ende(sim?: ArchivSim): string[] {
    if (!this.fertig) { if (sim) this.frame(sim); else this.schreiben(); this.fertig = true; }
    return [...this.neu];
  }
}
