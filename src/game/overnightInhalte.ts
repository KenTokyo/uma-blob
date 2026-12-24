/** Overnight 01 (Teil 02/03): vorbereitete Katalogdaten für Mutationen-Sets (Abschnitt 07) und die acht
 * zufälligen Begegnungen (Abschnitt 08). Die Sets/Begegnungen sind hier vollständig mit stabilen IDs, Quellen,
 * Zahlen und Platzierungen beschrieben; die Artefakte aus Abschnitt 09 stehen bereits spielbar in
 * `NEUE_ARTEFAKTE` (src/game/erweiterungDaten.ts). Alles trägt die Markierung „Overnight 01“. */

export interface SetMutationDef { id: string; name: string; slot: 'kopf' | 'koerper' | 'hand' | 'ruecken' | 'fuesse' | 'spezial'; quelle: string; wirkung: string; }
export interface SetDef { planet: string; name: string; mutationen: readonly [SetMutationDef, SetMutationDef]; bonus: string; quellenStationen: readonly [string, string]; }

export const OVERNIGHT_SETS: readonly SetDef[] = [
  { planet: 'moosmond', name: 'Sumpfläufer', quellenStationen: ['moosmond-2', 'moosmond-3'],
    mutationen: [
      { id: 'set_faecherkiemen', name: 'Fächerkiemen', slot: 'kopf', quelle: 'Fächerassel', wirkung: 'Bodenverlangsamungen um 25 % kürzer' },
      { id: 'set_sprungsehnen', name: 'Sprungsehnen', slot: 'fuesse', quelle: 'Wurzelhüpfer', wirkung: 'Nach einem Zielwechsel kürzerer Anlauf, 5 s Abklingzeit' },
    ], bonus: 'Der Sprung hinterlässt 2 s eine kleine Sporenwolke, die Gegner um 15 % bremst.' },
  { planet: 'zuckerfrost', name: 'Zuckerguss', quellenStationen: ['zuckerfrost-2', 'zuckerfrost-3'],
    mutationen: [
      { id: 'set_sirupsohle', name: 'Sirupsohle', slot: 'fuesse', quelle: 'Sirupschnecke', wirkung: 'Alle 5 s eine kurze klebrige Spur' },
      { id: 'set_froststachel', name: 'Froststachel', slot: 'hand', quelle: 'Reifmücke', wirkung: 'Jeder vierte Treffer kühlt und verlangsamt das Ziel kurz' },
    ], bonus: 'Ein gekühlter Gegner in der Spur bleibt einmal 0,5 s kleben; 6 s Sperre je Ziel.' },
  { planet: 'glutklumpen', name: 'Druckkocher', quellenStationen: ['glutklumpen-2', 'glutklumpen-3'],
    mutationen: [
      { id: 'set_flammenkrallen', name: 'Flammenkrallen', slot: 'hand', quelle: 'Schlackengreifer', wirkung: 'Jeder dritte Nahkampftreffer entzündet das Ziel' },
      { id: 'set_feuerspucker', name: 'Feuerspucker', slot: 'kopf', quelle: 'Blasebalgkröte', wirkung: 'Sammelt beim Atmen Druck und stößt alle 7 s einen Feuerkegel aus' },
    ], bonus: 'Trifft der Kegel ein brennendes Ziel, wird er 1,2 s zum Flammenwerfer (max. +25 % Gesamtschaden, keine Selbstverlängerung).' },
  { planet: 'kristallgarten', name: 'Doppelbild', quellenStationen: ['kristallgarten-3', 'kristallgarten-6'],
    mutationen: [
      { id: 'set_spiegelhaut', name: 'Spiegelhaut', slot: 'ruecken', quelle: 'Spiegelassel', wirkung: 'Wirft einen Teil eines Projektiltreffers zurück' },
      { id: 'set_brechlinse', name: 'Brechlinse', slot: 'kopf', quelle: 'Prismenauge', wirkung: 'Markiert alle 6 s ein Ziel für 3 s' },
    ], bonus: 'Reflektierter Schaden teilt sich zwischen Angreifer und markiertem Ziel auf; bei nur einem Ziel bleibt er ungeteilt.' },
  { planet: 'sturmriese', name: 'Wirbelpanzer', quellenStationen: ['sturmriese-2', 'sturmriese-3'],
    mutationen: [
      { id: 'set_wirbelschuppen', name: 'Wirbelschuppen', slot: 'ruecken', quelle: 'Segelschupper', wirkung: 'Je 1,5 s Bewegung eine Windladung, maximal 3' },
      { id: 'set_drehgelenk', name: 'Drehgelenk', slot: 'koerper', quelle: 'Kreiselkäfer', wirkung: 'Alle 6 s ein Rundumschlag' },
    ], bonus: 'Bei drei Ladungen dreht sich der Blob beim nächsten Rundumschlag 1,5 s weiter: drei Treffer zu je 20 % Grundtreffer; danach sind die Ladungen verbraucht.' },
  { planet: 'ewigschein', name: 'Sonnenfinsternis', quellenStationen: ['ewigschein-2', 'ewigschein-3'],
    mutationen: [
      { id: 'set_sonnenhaut', name: 'Sonnenhaut', slot: 'koerper', quelle: 'Dämmerfalter', wirkung: 'Nach 4 s Bewegung eine Lichtladung' },
      { id: 'set_schattenlid', name: 'Schattenlid', slot: 'kopf', quelle: 'Nachtmaul', wirkung: 'Alle 8 s 10 % weniger Schaden beim nächsten eingehenden Treffer' },
    ], bonus: 'Bei Auslösung verbraucht das Lid die Ladung und blendet den Angreifer 1 s: dessen nächster Angriff macht 10 % weniger Schaden.' },
  { planet: 'eisvii', name: 'Tiefendruck', quellenStationen: ['eisvii-2', 'eisvii-3'],
    mutationen: [
      { id: 'set_druckblase', name: 'Druckblase', slot: 'koerper', quelle: 'Druckkröte', wirkung: 'Speichert einen Teil erlittenen Schadens, maximal 4 % Maximalleben' },
      { id: 'set_stempelbein', name: 'Stempelbein', slot: 'fuesse', quelle: 'Säulenläufer', wirkung: 'Stößt alle 7 s den nächsten Gegner leicht zurück' },
    ], bonus: 'Das Bein entlädt den Speicher als 2 s kurzen Schild; kein Aufladen durch eigenen Schaden.' },
  { planet: 'eisenregen', name: 'Schrottsammler', quellenStationen: ['eisenregen-2', 'eisenregen-3'],
    mutationen: [
      { id: 'set_magnetmagen', name: 'Magnetmagen', slot: 'koerper', quelle: 'Erzfresser', wirkung: 'Nach jedem dritten besiegten Gegner ein Metallsplitter' },
      { id: 'set_nietenkamm', name: 'Nietenkamm', slot: 'kopf', quelle: 'Nietenschwein', wirkung: 'Verschießt alle 5 s eine Niete' },
    ], bonus: 'Ein Splitter lässt die nächste Niete einen zweiten Gegner mit 40 % Restschaden durchschlagen; maximal zwei Splitter.' },
  { planet: 'glaswind', name: 'Häutung', quellenStationen: ['glaswind-2', 'glaswind-3'],
    mutationen: [
      { id: 'set_scherbenfluegel', name: 'Scherbenflügel', slot: 'ruecken', quelle: 'Glaszikade', wirkung: 'Nach 4 s Bewegung eine Glasschuppe abwerfen' },
      { id: 'set_saegezahn', name: 'Sägezahn', slot: 'hand', quelle: 'Schnittwurm', wirkung: 'Jeder vierte Treffer erzeugt eine kurze Blutung' },
    ], bonus: 'Die nächste Schuppe fliegt zum nächsten blutenden Ziel in Reichweite; fehlt eines, fällt sie normal zu Boden.' },
  { planet: 'methanmond', name: 'Sumpfgas', quellenStationen: ['methanmond-2', 'methanmond-3'],
    mutationen: [
      { id: 'set_gassack', name: 'Gassack', slot: 'koerper', quelle: 'Blähmolch', wirkung: 'Alle 8 s eine kleine Wolke freisetzen' },
      { id: 'set_zuendschere', name: 'Zündschere', slot: 'hand', quelle: 'Funkenkrebs', wirkung: 'Beim dritten Kontakt ein Funke' },
    ], bonus: 'Der Funke entzündet die Wolke einmalig für 40 % eines Grundtreffers im Umkreis; Flammenkrallen können alternativ zünden. Jede Wolke nur einmal.' },
  { planet: 'quasarnarbe', name: 'Strahlenhäutung', quellenStationen: ['quasarnarbe-2', 'quasarnarbe-3'],
    mutationen: [
      { id: 'set_strahlenmantel', name: 'Strahlenmantel', slot: 'koerper', quelle: 'Narbenqualle', wirkung: 'Lädt sich alle 8 s durch gegnerische Treffer auf' },
      { id: 'set_impulshaut', name: 'Impulshaut', slot: 'ruecken', quelle: 'Teilchenwurm', wirkung: 'Stößt bei einem Treffer alle 6 s eine kurze Welle aus' },
    ], bonus: 'Bei voller Ladung bleibt nach der Welle eine leere Hülle zurück, die ein normales Projektil abfängt und zerfällt.' },
  { planet: 'pulsartakt', name: 'Herzschlag', quellenStationen: ['pulsartakt-2', 'pulsartakt-3'],
    mutationen: [
      { id: 'set_pulsorgan', name: 'Pulsorgan', slot: 'koerper', quelle: 'Taktauge', wirkung: 'Alle 5 s ein sichtbarer Ring, der Gegner markiert' },
      { id: 'set_resonanzflosse', name: 'Resonanzflosse', slot: 'ruecken', quelle: 'Echorochen', wirkung: 'Jeder sechste Basistreffer wird mit 20 % Stärke wiederholt' },
    ], bonus: 'Das Echo springt auf einen zweiten markierten Gegner über und verbraucht dessen Markierung.' },
  { planet: 'diamantschauer', name: 'Sollbruchstelle', quellenStationen: ['diamantschauer-2', 'diamantschauer-3'],
    mutationen: [
      { id: 'set_kohlepanzer', name: 'Kohlepanzer', slot: 'koerper', quelle: 'Kohlenkäfer', wirkung: 'Sammelt bis zu drei Trefferladungen' },
      { id: 'set_diamantbohrer', name: 'Diamantbohrer', slot: 'hand', quelle: 'Bohrmotte', wirkung: 'Ignoriert alle 5 s einen kleinen Teil der Rüstung' },
    ], bonus: 'Der Bohrer presst die Ladungen zu einer Spitze: pro Ladung +5 Prozentpunkte Rüstungsdurchdringung dieses Treffers.' },
  { planet: 'eisfontaenen', name: 'Rückstoßantrieb', quellenStationen: ['eisfontaenen-2', 'eisfontaenen-3'],
    mutationen: [
      { id: 'set_wasserduese', name: 'Wasserdüse', slot: 'koerper', quelle: 'Düsenmolch', wirkung: 'Stößt alle 6 s einen Gegner zurück' },
      { id: 'set_ventilkiemen', name: 'Ventilkiemen', slot: 'kopf', quelle: 'Ventilqualle', wirkung: 'Nach einer Verdrängung 1 s beschleunigt' },
    ], bonus: 'Die Düse bewegt den Blob kontrolliert um eine Körperlänge in eine freie Richtung; nicht in Hindernisse oder Gefahrenfelder.' },
  { planet: 'sturmzonen', name: 'Wetterwechsel', quellenStationen: ['sturmzonen-2', 'sturmzonen-3'],
    mutationen: [
      { id: 'set_wechselmembran', name: 'Wechselmembran', slot: 'koerper', quelle: 'Frontsegler', wirkung: 'Wechselt alle 8 s zwischen Schutz und Bewegungstempo' },
      { id: 'set_blitzbart', name: 'Blitzbart', slot: 'kopf', quelle: 'Gewitteraal', wirkung: 'Lädt sich bei jedem fünften Angriff auf' },
    ], bonus: 'Beim Phasenwechsel gibt der Bart die Ladung ab: in der Schutzphase ein kleiner Schild, in der Tempophase ein Blitz auf den nächsten Gegner.' },
];

export interface OvernightBegegnungDef {
  id: string; npcId: string; name: string; planet: string; stationId: string; zeitpunkt: 'vorKampf' | 'nachSieg';
  chance: number; begruessung: string; angebot: string; wirkung: string; test: true;
}
export const OVERNIGHT_BEGEGNUNGEN: readonly OvernightBegegnungDef[] = [
  { id: 'ov-knosp', npcId: 'ov-npc-knosp', name: 'Knosp, der Gärtner', planet: 'moosmond', stationId: 'moosmond-3', zeitpunkt: 'nachSieg', chance: 25,
    begruessung: 'Psst – meine Heilknospe ist fast reif. Willst du sie pflücken oder noch wachsen lassen?', angebot: 'Jetzt pflücken: 8 % Heilung · Wachsen lassen: bis zum nächsten Kampfsieg 14 % Heilung', wirkung: 'freiwillig, Weiter immer möglich', test: true },
  { id: 'ov-molli', npcId: 'ov-npc-molli', name: 'Molli, die Häuterin', planet: 'zuckerfrost', stationId: 'zuckerfrost-4', zeitpunkt: 'vorKampf', chance: 20,
    begruessung: 'Deine nächsten drei Karten? Ich kann eine kostenlos neu ziehen – gegen ein bisschen Tempo.', angebot: 'Eine der nächsten drei Mutationskarten kostenlos neu ziehen; diesen Kampf 8 % weniger Bewegungstempo', wirkung: 'nur wenn eine Karte zur Auswahl steht', test: true },
  { id: 'ov-russbert', npcId: 'ov-npc-russbert', name: 'Rußbert, der Ofenwart', planet: 'glutklumpen', stationId: 'glutklumpen-5', zeitpunkt: 'vorKampf', chance: 20,
    begruessung: 'Einmal richtig vorheizen? Ich stelle den Ofen für dich an.', angebot: '10 % mehr Angriffstempo für die ersten 12 s, danach 12 s 5 % weniger – oder 4 % des Maximallebens als kurzer Startschutz', wirkung: 'freiwillige Wahl', test: true },
  { id: 'ov-spiegler', npcId: 'ov-npc-spiegler', name: 'Der blinde Spiegler', planet: 'kristallgarten', stationId: 'kristallgarten-6', zeitpunkt: 'vorKampf', chance: 25,
    begruessung: 'Ich zeige dir, was du trägst – und leihe dir einen Schatten davon.', angebot: 'Kopie des aktuell aktiven UMA: abgeschwächte Reflexion leihen oder Spiegelassel für einen zusätzlichen einmaligen Beute-Wurf markieren (kein garantierter Drop)', wirkung: 'nur Leihe, falls die Assel fehlt', test: true },
  { id: 'ov-boe', npcId: 'ov-npc-boe', name: 'Bö, die Windfängerin', planet: 'sturmriese', stationId: 'sturmriese-2', zeitpunkt: 'vorKampf', chance: 30,
    begruessung: 'Fang den Wind! Wirbelschuppen und Drehgelenk leihe ich dir für diesen Kampf.', angebot: 'Wirbelschuppen + Drehgelenk als einmalige Probefähigkeit (keine belegten Slots überschreiben); Besitzer starten mit drei Windladungen', wirkung: 'keine dauerhafte Freischaltung', test: true },
  { id: 'ov-schatten', npcId: 'ov-npc-schatten', name: 'Der Schattenhändler', planet: 'ewigschein', stationId: 'ewigschein-5', zeitpunkt: 'vorKampf', chance: 20,
    begruessung: 'Schatten gegen Licht? Wähle, was dir bis zum nächsten Sieg hilft.', angebot: '6 % mehr Schaden über 70 % Leben oder 6 % weniger erlittener Schaden unter 30 % Leben', wirkung: 'gilt bis zum nächsten Kampfsieg', test: true },
  { id: 'ov-schraub', npcId: 'ov-npc-schraub', name: 'Schraub, der Schrottarzt', planet: 'eisenregen', stationId: 'eisenregen-2', zeitpunkt: 'nachSieg', chance: 20,
    begruessung: 'Zeig mir deine Beute – ich tausche nur temporäre Exemplare.', angebot: 'Ein im Versuch gefundenes Artefakt wählen und vor der Bestätigung zwei gleich seltene Alternativen sehen', wirkung: 'ohne Voraussetzung wird die Begegnung übersprungen', test: true },
  { id: 'ov-ticktack', npcId: 'ov-npc-ticktack', name: 'Tick & Tack', planet: 'pulsartakt', stationId: 'pulsartakt-5', zeitpunkt: 'vorKampf', chance: 25,
    begruessung: 'Immer im Takt! Tick gibt Tempo, Tack gibt Schutz – wähle einen von uns.', angebot: 'Tick: zu Beginn jedes zweiten Pulses 1 s +12 % Angriffstempo · Tack: stattdessen 1 s 12 % Schadensreduktion', wirkung: 'nur für diesen Kampf', test: true },
  // Zweitplatzierungen derselben zentralen NPCs, unabhängig editierbar
  { id: 'ov-knosp-2', npcId: 'ov-npc-knosp', name: 'Knosp, der Gärtner', planet: 'methanmond', stationId: 'methanmond-4', zeitpunkt: 'nachSieg', chance: 15,
    begruessung: 'Auch im Sumpf wächst meine Knospe – pflücken oder wachsen lassen?', angebot: '8 % Heilung sofort oder 14 % bis zum nächsten Kampfsieg', wirkung: 'Zweitplatzierung, unabhängig von Moosmond; Kampfstation Methanmond-4 (Station 3 ist NPC-Station)', test: true },
  { id: 'ov-boe-2', npcId: 'ov-npc-boe', name: 'Bö, die Windfängerin', planet: 'sturmzonen', stationId: 'sturmzonen-5', zeitpunkt: 'vorKampf', chance: 15,
    begruessung: 'Der Sturm trägt mich auch hierher – magst du meine Windladungen leihen?', angebot: 'Wirbelschuppen + Drehgelenk für diesen Kampf; Besitzer starten mit drei Windladungen', wirkung: 'Zweitplatzierung, unabhängig von Sturmriese', test: true },
];
export const OVERNIGHT_ARTEFAKT_IDS = ['torfkompass', 'haeutungsring', 'sirupuhr', 'frostzucker', 'aschekorn', 'ofenhandschuh', 'schiefesprisma', 'blindspiegel', 'taschenorkan', 'daemmerlinse', 'druckknopf', 'rostnadel', 'glasauge', 'korklunge', 'restlicht', 'echoschale', 'kohlestift', 'ventilkappe', 'wetterfahne', 'zwillingsei'] as const;
export const OVERNIGHT_MARK = 'Overnight 01';


// ================================================================ Overnight 01 (Teil 03): spielbare Set-Mutationen
// Die 30 Set-Mutationen sind echte Spieler-Teile (gleiche Technik wie die 50 Erweiterungs-Mutationen in erweiterungDaten.ts):
// `art` leiht sich das Verhalten einer vorhandenen Mutation (aktiv) oder `passiv` wirkt dauerhaft über vorhandene Werte.
// Erhältlich sind sie nur auf den beiden Quellenstationen ihres Planeten (`quellenStationen`) über die Level-up-Karten.
export type OvernightPassivArt = 'schaden' | 'tempo' | 'krit' | 'kritmul' | 'vert' | 'regen' | 'ausweichen' | 'knock';
export type OvernightArt = 'passiv' | 'schere' | 'panzer' | 'sporen' | 'fuehler' | 'stachelruecken' | 'platzkapsel' | 'rammfaust' | 'sprungfuesse';
export interface OvernightSetPartDef {
  id: string; name: string; slot: 'kopf' | 'koerper' | 'hand' | 'ruecken' | 'fuesse' | 'spezial';
  element: 'wucht' | 'stahl' | 'wind' | 'stein' | 'gift' | 'blitz' | 'licht' | 'dornen' | 'spiegel';
  colour: string; art: OvernightArt; cd: number; range: number; power: number;
  text: string; intro: string; up: [string, string];
  ability?: string; passiv?: { art: OvernightPassivArt; werte: readonly [number, number, number] };
  synergieMit?: string; synergieText?: string; synergieBonus?: number;
  wert: (lv: number) => string;
}

const ovLvI = (lv: number) => Math.min(2, Math.max(0, Math.round(lv) - 1));
const ovPc = (k: number) => `${Math.round(k * 100)} %`;
const ovDec = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
const OV_PASSIV_TEXT: Record<OvernightPassivArt, (w: readonly [number, number, number]) => string> = {
  schaden: (w) => `+${ovPc(w[0])} / ${ovPc(w[1])} / ${ovPc(w[2])} Schaden aller Angriffe`,
  tempo: (w) => `+${ovPc(w[0])} / ${ovPc(w[1])} / ${ovPc(w[2])} Angriffstempo`,
  krit: (w) => `+${ovPc(w[0])} / ${ovPc(w[1])} / ${ovPc(w[2])} Krit-Chance`,
  kritmul: (w) => `+${ovPc(w[0])} / ${ovPc(w[1])} / ${ovPc(w[2])} Krit-Schaden`,
  vert: (w) => `+${ovDec(w[0])} / ${ovDec(w[1])} / ${ovDec(w[2])} Verteidigung`,
  regen: (w) => `+${ovDec(w[0])} / ${ovDec(w[1])} / ${ovDec(w[2])} Leben pro Sekunde`,
  ausweichen: (w) => `${ovPc(w[0])} / ${ovPc(w[1])} / ${ovPc(w[2])} Ausweichen gegen direkte Angriffe`,
  knock: (w) => `+${ovPc(w[0])} / ${ovPc(w[1])} / ${ovPc(w[2])} Rückstoß`,
};
const OV_ART_WORT: Record<Exclude<OvernightArt, 'passiv'>, string> = {
  schere: 'Schnelle Schnitte', panzer: 'Beben rundum', sporen: 'Fernschuss', fuehler: 'Kettenblitz, heilt ein wenig',
  stachelruecken: 'Stacheln auf mehrere Ziele', platzkapsel: 'Aufprall im Umkreis', rammfaust: 'Schwerer Hieb mit Umkreis', sprungfuesse: 'Sprung auf das Ziel',
};
function ovAktiv(id: string, name: string, slot: OvernightSetPartDef['slot'], element: OvernightSetPartDef['element'], colour: string,
  art: Exclude<OvernightArt, 'passiv'>, cd: number, range: number, power: number, text: string): OvernightSetPartDef {
  return {
    id, name, slot, element, colour, art, cd, range, power, text,
    intro: `${text} (${OV_ART_WORT[art]}.)`, up: ['+45 % Schaden, stärker', '+45 % Schaden, größer'],
    ability: OV_ART_WORT[art], wert: (lv) => `${ovPc(1 + 0.45 * ovLvI(lv))} Schaden · ${ovDec(cd)} s`,
  };
}
function ovPassiv(id: string, name: string, slot: OvernightSetPartDef['slot'], element: OvernightSetPartDef['element'], colour: string,
  art: OvernightPassivArt, werte: readonly [number, number, number], text: string): OvernightSetPartDef {
  const passiv = { art, werte };
  return {
    id, name, slot, element, colour, art: 'passiv', cd: 0, range: 0, power: 0, text,
    intro: `${text}: ${OV_PASSIV_TEXT[art](werte)}.`, up: [OV_PASSIV_TEXT[art]([werte[1], werte[1], werte[2]]), OV_PASSIV_TEXT[art]([werte[2], werte[2], werte[2]])],
    ability: `${name}: ${OV_PASSIV_TEXT[art](werte)}`, passiv,
    wert: (lv) => OV_PASSIV_TEXT[art]([werte[ovLvI(lv)], werte[ovLvI(lv)], werte[ovLvI(lv)]]),
  };
}

/** die 30 Set-Mutationen als echte Teile; Reihenfolge = OVERNIGHT_SETS (2 je Planet) */
export const OVERNIGHT_SET_PARTS: readonly OvernightSetPartDef[] = [
  // Sumpfläufer (Moosmond)
  ovPassiv('set_faecherkiemen', 'Fächerkiemen', 'kopf', 'wind', '#a8e07a', 'ausweichen', [0.06, 0.1, 0.14], 'Fächerkiemen fächeln Angriffe beiseite'),
  ovAktiv('set_sprungsehnen', 'Sprungsehnen', 'fuesse', 'wucht', '#c8b06a', 'sprungfuesse', 2.6, 5.0, 1.85, 'Sprungsehnen springen im Bogen auf ein Ziel'),
  // Zuckerguss (Zuckerfrost)
  ovAktiv('set_sirupsohle', 'Sirupsohle', 'fuesse', 'stein', '#e8a84a', 'panzer', 3.4, 1.9, 1.45, 'Sirupsohlen lassen den Boden klebrig beben'),
  ovAktiv('set_froststachel', 'Froststachel', 'hand', 'stahl', '#9fe0ff', 'stachelruecken', 2.3, 6.2, 0.85, 'Froststacheln kühlen mehrere Ziele'),
  // Druckkocher (Glutklumpen)
  ovAktiv('set_flammenkrallen', 'Flammenkrallen', 'hand', 'wucht', '#ff7a3a', 'schere', 0.95, 1.0, 1.35, 'Flammenkrallen schnappen heiß zu'),
  ovAktiv('set_feuerspucker', 'Feuerspucker', 'kopf', 'wucht', '#ff9a4a', 'sporen', 1.7, 6.2, 1.3, 'Feuerspucker schießt einen Feuerball'),
  // Doppelbild (Kristallgarten)
  ovPassiv('set_spiegelhaut', 'Assel-Spiegelhaut', 'ruecken', 'spiegel', '#a8dcff', 'vert', [1.5, 3, 4.5], 'Die Spiegelhaut der Spiegelassel hält Treffer ab'),
  ovAktiv('set_brechlinse', 'Brechlinse', 'kopf', 'licht', '#d8c8ff', 'fuehler', 2.4, 5.2, 1.05, 'Brechlinse bricht Licht zu mehreren Zielen'),
  // Wirbelpanzer (Sturmriese)
  ovPassiv('set_wirbelschuppen', 'Wirbelschuppen', 'ruecken', 'wind', '#8fd8ff', 'ausweichen', [0.07, 0.11, 0.15], 'Wirbelschuppen lenken Angriffe im Wind ab'),
  ovAktiv('set_drehgelenk', 'Drehgelenk', 'koerper', 'wind', '#7ae0d0', 'panzer', 3.0, 2.0, 1.6, 'Drehgelenk wirbelt als Rundumschlag um dich'),
  // Sonnenfinsternis (Ewigschein)
  ovPassiv('set_sonnenhaut', 'Sonnenhaut', 'koerper', 'licht', '#ffd45a', 'vert', [1.5, 3, 4.5], 'Sonnenhaut panzert dich wie warmes Licht'),
  ovPassiv('set_schattenlid', 'Schattenlid', 'kopf', 'spiegel', '#7a6ac8', 'ausweichen', [0.06, 0.1, 0.14], 'Schattenlid lässt Angriffe im Dunkel verfehlen'),
  // Tiefendruck (Eis-VII-Mond)
  ovPassiv('set_druckblase', 'Druckblase', 'koerper', 'stein', '#bfeaff', 'vert', [2, 4, 6], 'Druckblase polstert Treffer ab'),
  ovAktiv('set_stempelbein', 'Stempelbein', 'fuesse', 'wucht', '#ffc23a', 'rammfaust', 1.6, 1.5, 1.65, 'Stempelbein stampft mit Rückstoß zu'),
  // Schrottsammler (Eisenregen)
  ovPassiv('set_magnetmagen', 'Magnetmagen', 'koerper', 'stahl', '#ffb04a', 'schaden', [0.06, 0.1, 0.14], 'Magnetmagen bündelt Metallsplitter zu mehr Schaden'),
  ovAktiv('set_nietenkamm', 'Nietenkamm', 'kopf', 'stahl', '#c8ccd8', 'stachelruecken', 2.0, 6.2, 0.9, 'Nietenkamm verschießt rostige Nieten'),
  // Häutung (Glaswind)
  ovPassiv('set_scherbenfluegel', 'Scherbenflügel', 'ruecken', 'wind', '#b8f8ff', 'ausweichen', [0.08, 0.12, 0.16], 'Scherbenflügel schneiden Angriffe aus der Luft'),
  ovAktiv('set_saegezahn', 'Sägezahn', 'hand', 'stahl', '#e0ffff', 'schere', 0.9, 1.0, 1.3, 'Sägezahn schneidet schnell und scharf'),
  // Sumpfgas (Methanmond)
  ovAktiv('set_gassack', 'Gassack', 'koerper', 'gift', '#b8f06a', 'panzer', 3.2, 1.9, 1.45, 'Gassack lässt eine Gaswolke rundum platzen'),
  ovAktiv('set_zuendschere', 'Zündschere', 'hand', 'gift', '#ffe45a', 'schere', 0.95, 1.0, 1.3, 'Zündschere schnappt mit Funken zu'),
  // Strahlenhäutung (Quasarnarbe)
  ovPassiv('set_strahlenmantel', 'Strahlenmantel', 'koerper', 'blitz', '#ffb04a', 'regen', [0.7, 1.3, 1.9], 'Strahlenmantel schließt deine Wunden'),
  ovAktiv('set_impulshaut', 'Impulshaut', 'ruecken', 'blitz', '#a0c0ff', 'fuehler', 2.5, 5.0, 1.1, 'Impulshaut schickt eine Welle von Ziel zu Ziel'),
  // Herzschlag (Pulsartakt)
  ovAktiv('set_pulsorgan', 'Pulsorgan', 'koerper', 'blitz', '#b8f0ff', 'fuehler', 2.2, 5.4, 1.15, 'Pulsorgan sendet einen springenden Pulsring'),
  ovAktiv('set_resonanzflosse', 'Resonanzflosse', 'ruecken', 'blitz', '#c8b8ff', 'sporen', 1.65, 6.2, 1.2, 'Resonanzflosse wirft einen Widerhall auf ein Ziel'),
  // Sollbruchstelle (Diamantschauer)
  ovPassiv('set_kohlepanzer', 'Kohlepanzer', 'koerper', 'stein', '#8a8a9a', 'vert', [2, 4, 6], 'Kohlepanzer nimmt Treffer auf'),
  ovAktiv('set_diamantbohrer', 'Diamantbohrer', 'hand', 'stahl', '#e8f8ff', 'rammfaust', 1.55, 1.5, 1.75, 'Diamantbohrer durchbohrt das Ziel und seine Nachbarn'),
  // Rückstoßantrieb (Eisfontänen)
  ovAktiv('set_wasserduese', 'Wasserdüse', 'koerper', 'wind', '#8fe0ff', 'panzer', 3.2, 1.9, 1.5, 'Wasserdüse drückt alles rundum weg'),
  ovPassiv('set_ventilkiemen', 'Ventilkiemen', 'kopf', 'wind', '#9ff0e0', 'tempo', [0.08, 0.14, 0.2], 'Ventilkiemen beschleunigen deine Angriffe'),
  // Wetterwechsel (Sturmzonen)
  ovPassiv('set_wechselmembran', 'Wechselmembran', 'koerper', 'wind', '#ffe08a', 'vert', [1.5, 3, 4.5], 'Wechselmembran wechselt zwischen Schutz und Härte'),
  ovAktiv('set_blitzbart', 'Blitzbart', 'kopf', 'blitz', '#ffe45a', 'fuehler', 2.3, 5.4, 1.2, 'Blitzbart entlädt einen Blitz auf die Gegner'),
];

/** Setbonus: echter Ersatzwert je Set (beide Teile getragen; Stufe = niedrigste Stufe der beiden Teile), weil der genaue Auslöser
 * (Wolke, Markierung, Schild-Ablauf …) im Kampf noch keinen eigenen Haken hat. `art` ist einer der vorhandenen passiven Werte. */
export interface OvernightSetBonusDef { art: OvernightPassivArt; werte: readonly [number, number, number]; ersatz: string }
export const OVERNIGHT_SET_BONI: Readonly<Record<string, OvernightSetBonusDef>> = {
  moosmond: { art: 'ausweichen', werte: [0.04, 0.05, 0.06], ersatz: 'Sporenwolke lässt Angriffe verfehlen (+4/5/6 % Ausweichen)' },
  zuckerfrost: { art: 'vert', werte: [1, 1.5, 2], ersatz: 'Klebrige Kühle polstert (+1/1,5/2 Verteidigung)' },
  glutklumpen: { art: 'schaden', werte: [0.05, 0.07, 0.09], ersatz: 'Hitzestau verstärkt Angriffe (+5/7/9 % Schaden)' },
  kristallgarten: { art: 'vert', werte: [1.5, 2.5, 3.5], ersatz: 'Spiegelhaut fängt mehr ab (+1,5/2,5/3,5 Verteidigung)' },
  sturmriese: { art: 'knock', werte: [0.2, 0.3, 0.4], ersatz: 'Windladungen schleudern weiter zurück (+20/30/40 % Rückstoß)' },
  ewigschein: { art: 'ausweichen', werte: [0.04, 0.06, 0.08], ersatz: 'Blenden lässt Angriffe danebengehen (+4/6/8 % Ausweichen)' },
  eisvii: { art: 'vert', werte: [1.5, 2.5, 3.5], ersatz: 'Druckspeicher dämpft Treffer (+1,5/2,5/3,5 Verteidigung)' },
  eisenregen: { art: 'schaden', werte: [0.05, 0.07, 0.09], ersatz: 'Schrottsplitter verstärken Angriffe (+5/7/9 % Schaden)' },
  glaswind: { art: 'tempo', werte: [0.04, 0.06, 0.08], ersatz: 'Glasschuppen machen flinker (+4/6/8 % Angriffstempo)' },
  methanmond: { art: 'schaden', werte: [0.05, 0.07, 0.09], ersatz: 'Gasfunke verstärkt Angriffe (+5/7/9 % Schaden)' },
  quasarnarbe: { art: 'ausweichen', werte: [0.04, 0.06, 0.08], ersatz: 'Leere Hülle fängt Angriffe ab (+4/6/8 % Ausweichen)' },
  pulsartakt: { art: 'krit', werte: [0.03, 0.045, 0.06], ersatz: 'Echo trifft Schwachstellen (+3/4,5/6 % Krit-Chance)' },
  diamantschauer: { art: 'schaden', werte: [0.06, 0.08, 0.1], ersatz: 'Bohrerspitze durchdringt Rüstung (+6/8/10 % Schaden)' },
  eisfontaenen: { art: 'tempo', werte: [0.05, 0.07, 0.09], ersatz: 'Düse beschleunigt dich (+5/7/9 % Angriffstempo)' },
  sturmzonen: { art: 'regen', werte: [0.3, 0.5, 0.7], ersatz: 'Wetterhaut erneuert Leben (+0,3/0,5/0,7 Leben pro Sekunde)' },
};

export const OVERNIGHT_SET_IDS: readonly string[] = OVERNIGHT_SET_PARTS.map((p) => p.id);

/** Stationen, an denen ein Set erhältlich ist (stabile Stations-IDs), und seine Teile */
export function overnightSetFuerStation(stationId: string): { planet: string; teile: readonly [string, string] } | null {
  const st = OVERNIGHT_SETS.find((x) => x.quellenStationen.includes(stationId));
  return st ? { planet: st.planet, teile: [st.mutationen[0].id, st.mutationen[1].id] } : null;
}

// ================================================================ Overnight 01 (Teil 03): NPCs & Begegnungen (Katalog → Runtime)
export interface OvernightNpcRaw {
  id: string; name: string; funktion: 'blob'; beschreibung: string; dialog: string; sortiment: never[];
  belohnung: { dna: number; kristalle: number; sterne: number }; freischaltung: { art: 'keine'; id: string; text: string }; einmalig: boolean;
}
const OV_NPC_TEXTE: Record<string, { beschreibung: string }> = {
  'ov-npc-knosp': { beschreibung: 'Ein kleiner Gärtner mit grünen Fingern, der auf seltenen Welten eine Heilknospe hegt.' },
  'ov-npc-molli': { beschreibung: 'Eine Häuterin, die Karten neu mischt – gegen ein bisschen Tempo.' },
  'ov-npc-russbert': { beschreibung: 'Der Ofenwart kennt jede Glut und teilt sie gern aus.' },
  'ov-npc-spiegler': { beschreibung: 'Ein blinder Spiegel, der zeigt, was du trägst.' },
  'ov-npc-boe': { beschreibung: 'Die Windfängerin leiht dir ihre Windladungen für einen Kampf.' },
  'ov-npc-schatten': { beschreibung: 'Der Schattenhändler handelt mit Licht und Schatten.' },
  'ov-npc-schraub': { beschreibung: 'Der Schrottarzt tauscht nur temporäre Exemplare.' },
  'ov-npc-ticktack': { beschreibung: 'Tick und Tack geben abwechselnd den Takt vor.' },
};
const ovNpcTexte = (id: string) => OV_NPC_TEXTE[id] ?? { beschreibung: 'Eine besondere Begegnung aus Overnight 01.' };
/** die 8 Overnight-NPCs als Katalog-NPCs (Funktion `blob`: Dialog mit besonderem Angebot, keine Waren) */
export const OVERNIGHT_NPCS: readonly OvernightNpcRaw[] = (() => {
  const seen = new Set<string>();
  const out: OvernightNpcRaw[] = [];
  for (const b of OVERNIGHT_BEGEGNUNGEN) {
    if (seen.has(b.npcId)) continue;
    seen.add(b.npcId);
    out.push({
      id: b.npcId, name: b.name, funktion: 'blob', beschreibung: ovNpcTexte(b.npcId).beschreibung, dialog: b.begruessung,
      sortiment: [], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false,
    });
  }
  return out;
})();
/** die 10 Platzierungen als NPC-Begegnungen (jede einzeln über `aktiv` de-/aktivierbar) */
export const OVERNIGHT_BEGEGNUNG_STANDARD = OVERNIGHT_BEGEGNUNGEN.map((b) => ({
  id: b.id, npcId: b.npcId, planet: b.planet, stationId: b.stationId, zeitpunkt: b.zeitpunkt, chance: b.chance,
  haeufigkeit: 'besuch' as const, voraussetzung: { art: 'keine' as const, id: '' },
}));
