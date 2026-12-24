/** Gespräch 2 – Erweiterung der zehn neuen Planeten: eigene UMA-Arten, spielbare Mutationen, Artefakte und Bosse als reine Daten.
 * Keine Importe aus data.ts (damit data.ts diese Tabellen ohne Ringschluss einmischen kann). Alles wird beim Laden aus kompakten
 * Planetentabellen erzeugt: je Planet 5 normale Arten, 1 Elite, 1 Boss, 5 Mutationen und 2 Artefakte. */

export type ErwSlot = 'kopf' | 'koerper' | 'hand' | 'ruecken' | 'fuesse' | 'spezial';
export type ErwElement = 'wucht' | 'stahl' | 'wind' | 'stein' | 'gift' | 'blitz' | 'licht' | 'dornen' | 'spiegel';
export type ErwArt = 'passiv' | 'schere' | 'panzer' | 'sporen' | 'fuehler' | 'stachelruecken' | 'platzkapsel' | 'rammfaust' | 'sprungfuesse';
export type ErwPassivArt = 'schaden' | 'tempo' | 'krit' | 'kritmul' | 'vert' | 'regen' | 'ausweichen' | 'knock';

export interface ErwPassiv { art: ErwPassivArt; werte: readonly [number, number, number] }
export interface ErwPart {
  id: string; name: string; slot: ErwSlot; element: ErwElement; colour: string; art: ErwArt;
  cd: number; range: number; power: number; text: string; intro: string; up: [string, string];
  ability?: string; passiv?: ErwPassiv; synergieMit?: string; synergieText?: string; synergieBonus?: number;
  wert: (lv: number) => string;
}

const lvI = (lv: number) => Math.min(2, Math.max(0, Math.round(lv) - 1));
const pc = (k: number) => `${Math.round(k * 100)} %`;
const dec = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });

const PASSIV_TEXT: Record<ErwPassivArt, (w: readonly [number, number, number]) => string> = {
  schaden: (w) => `+${pc(w[0])} / ${pc(w[1])} / ${pc(w[2])} Schaden aller Angriffe`,
  tempo: (w) => `+${pc(w[0])} / ${pc(w[1])} / ${pc(w[2])} Angriffstempo`,
  krit: (w) => `+${pc(w[0])} / ${pc(w[1])} / ${pc(w[2])} Krit-Chance`,
  kritmul: (w) => `+${pc(w[0])} / ${pc(w[1])} / ${pc(w[2])} Krit-Schaden`,
  vert: (w) => `+${dec(w[0])} / ${dec(w[1])} / ${dec(w[2])} Verteidigung`,
  regen: (w) => `+${dec(w[0])} / ${dec(w[1])} / ${dec(w[2])} Leben pro Sekunde`,
  ausweichen: (w) => `${pc(w[0])} / ${pc(w[1])} / ${pc(w[2])} Ausweichen gegen direkte Angriffe`,
  knock: (w) => `+${pc(w[0])} / ${pc(w[1])} / ${pc(w[2])} Rückstoß`,
};
const ART_WORT: Record<Exclude<ErwArt, 'passiv'>, string> = {
  schere: 'Schnelle Schnitte', panzer: 'Beben rundum', sporen: 'Fernschuss', fuehler: 'Kettenblitz, heilt ein wenig',
  stachelruecken: 'Stacheln auf mehrere Ziele', platzkapsel: 'Aufprall im Umkreis', rammfaust: 'Schwerer Hieb mit Umkreis', sprungfuesse: 'Sprung auf das Ziel',
};
function akt<I extends string>(id: I, name: string, slot: ErwSlot, element: ErwElement, colour: string, art: Exclude<ErwArt, 'passiv'>,
  cd: number, range: number, power: number, text: string, synergieMit?: string, synergieText?: string): ErwPart & { id: I } {
  return {
    id, name, slot, element, colour, art, cd, range, power, text, intro: `${text} (${ART_WORT[art]}.)`, up: ['+45 % Schaden, stärker', '+45 % Schaden, größer'],
    ability: ART_WORT[art], ...(synergieMit ? { synergieMit, synergieText, synergieBonus: 0.25 } : {}),
    wert: (lv) => `${pc(1 + 0.45 * lvI(lv))} Schaden · ${dec(cd)} s`,
  };
}
function pas<I extends string>(id: I, name: string, slot: ErwSlot, element: ErwElement, colour: string, art: ErwPassivArt,
  werte: readonly [number, number, number], text: string, synergieMit?: string, synergieText?: string): ErwPart & { id: I } {
  const p: ErwPassiv = { art, werte };
  return {
    id, name, slot, element, colour, art: 'passiv', cd: 0, range: 0, power: 0, text, intro: `${text}.`, up: [PASSIV_TEXT[art]([werte[1], werte[1], werte[2]]), PASSIV_TEXT[art]([werte[2], werte[2], werte[2]])],
    ability: `${name}: ${PASSIV_TEXT[art](werte)}`, passiv: p, ...(synergieMit ? { synergieMit, synergieText, synergieBonus: 0.25 } : {}),
    wert: (lv) => PASSIV_TEXT[art]([werte[lvI(lv)], werte[lvI(lv)], werte[lvI(lv)]]),
  };
}

// ---------------------------------------------------------------- Planeten der Erweiterung
export const ERW_PLANET_IDS = ['ewigschein', 'eisvii', 'quasarnarbe', 'pulsartakt', 'eisenregen', 'glaswind', 'methanmond', 'diamantschauer', 'eisfontaenen', 'sturmzonen'] as const;
export type ErwPlanetId = (typeof ERW_PLANET_IDS)[number];

/** je Planet: 5 Mutationen (die Arten 1–5 geben sie), 7 Artnamen (5 normal, Elite, Boss), 7 Farben, Kurz-ID */
interface PlanetInhalt {
  kurz: string;
  teile: ErwPart[];
  arten: readonly [string, string, string, string, string, string, string];
  farben: readonly [string, string, string, string, string, string, string];
}
const INHALT = {
  ewigschein: {
    kurz: 'ewig',
    teile: [
      akt('ewig1', 'Sonnenlanze', 'hand', 'licht', '#ffd45a', 'sporen', 1.45, 6.6, 1.45, 'Feuert einen gleißenden Lichtspeer auf das Ziel', 'sturm1', 'Mit dem Donnerfunken: Lichtspeer trifft +25 % härter'),
      pas('ewig2', 'Dämmerhaut', 'koerper', 'licht', '#ffb27a', 'vert', [2, 4, 6], 'Sanftes Zwielicht panzert dich', 'glas2', 'Mit der Glasfeder: Schutz und Tempo'),
      pas('ewig3', 'Glanzflügel', 'ruecken', 'wind', '#fff0a8', 'ausweichen', [0.08, 0.16, 0.24], 'Schillernde Schwingen lassen Angriffe verfehlen', 'ewig1', 'Mit der Sonnenlanze: weicht Schüssen besser aus'),
      pas('ewig4', 'Lichtkern', 'spezial', 'licht', '#ffe27a', 'schaden', [0.15, 0.3, 0.45], 'Ein warmer Kern in dir stärkt jeden Angriff', 'ewig3', 'Mit dem Glanzflügel: Schaden +25 %'),
      pas('ewig5', 'Schattenschritt', 'fuesse', 'wind', '#8a5ae8', 'tempo', [0.08, 0.16, 0.24], 'Zwischen Licht und Schatten bist du schneller', 'ewig4', 'Mit dem Lichtkern: Angriffstempo und Wucht'),
    ],
    arten: ['Dämmerkäfer', 'Lichtfalter', 'Speerling', 'Morgenweber', 'Nachtpanzer', 'Grenzwächter', 'Sonnenfresser'],
    farben: ['#ff9a3a', '#ffe27a', '#ffd45a', '#f0f4ff', '#3a3a6a', '#ffcf6a', '#ff6a2a'],
  },
  eisvii: {
    kurz: 'eis7',
    teile: [
      akt('eis71', 'Druckstoß', 'hand', 'stein', '#8fd8ff', 'panzer', 2.4, 1.9, 1.65, 'Entlädt den Druck der Tiefe rund um dich', 'eis72', 'Mit dem Frostpanzer: größerer Druckring'),
      pas('eis72', 'Frostpanzer', 'koerper', 'stein', '#bfeaff', 'vert', [3, 6, 9], 'Eisige Kruste hält Treffer ab', 'eis74', 'Mit den Gleitfüßen: Schutz und Tempo'),
      akt('eis73', 'Eissplitter', 'spezial', 'stahl', '#d6f6ff', 'stachelruecken', 2.2, 6.4, 0.9, 'Schleudert scharfe Splitter auf mehrere Ziele', 'eis75', 'Mit dem Kryokern: Splitter kritten öfter'),
      pas('eis74', 'Gleitfüße', 'fuesse', 'wind', '#e8fbff', 'tempo', [0.1, 0.2, 0.3], 'Auf dünnem Eis bist du flinker', 'eis73', 'Mit den Eissplittern: schnellere Salven'),
      pas('eis75', 'Kryokern', 'kopf', 'stahl', '#a8e4ff', 'krit', [0.1, 0.2, 0.3], 'Ein kalter Kern schärft deinen Blick für Schwachstellen', 'eis71', 'Mit dem Druckstoß: mehr kritische Treffer'),
    ],
    arten: ['Frostbeißer', 'Schneefalter', 'Eisspucker', 'Kältemutter', 'Gletscherkoloss', 'Druckwächter', 'Der versunkene Koloss'],
    farben: ['#9fd8ff', '#d8f4ff', '#bfefff', '#7ac8f0', '#6a9ac8', '#c8f0ff', '#4a8ad8'],
  },
  quasarnarbe: {
    kurz: 'quas',
    teile: [
      akt('quas1', 'Strahlenschuss', 'hand', 'blitz', '#ff7a3a', 'sporen', 1.3, 7.0, 1.5, 'Verschießt eine glühende Plasmakugel', 'quas4', 'Mit dem Glutkern: Plasmakugel verbrennt härter'),
      pas('quas2', 'Glutader', 'koerper', 'blitz', '#ffb04a', 'regen', [0.8, 1.6, 2.4], 'Glühende Adern schließen deine Wunden', 'quas5', 'Mit der Strahlungsnaht: schnellere Heilung'),
      akt('quas3', 'Plasmaklinge', 'hand', 'blitz', '#ffae6a', 'schere', 0.95, 1.0, 1.4, 'Zwei Klingen aus verdichtetem Licht', 'quas1', 'Mit dem Strahlenschuss: Klinge trifft +25 % härter'),
      pas('quas4', 'Glutkern', 'spezial', 'licht', '#ffd06a', 'schaden', [0.18, 0.36, 0.54], 'Der Kern der Narbe treibt deine Schläge an', 'quas3', 'Mit der Plasmaklinge: Schaden +25 %'),
      pas('quas5', 'Strahlungsnaht', 'kopf', 'blitz', '#a8f04a', 'kritmul', [0.3, 0.6, 0.9], 'Kritische Treffer schlagen deutlich härter ein', 'quas3', 'Mit der Plasmaklinge: größere Krits'),
    ],
    arten: ['Glutläufer', 'Staubfalter', 'Narbenschütze', 'Strahlenmutter', 'Schlackenpanzer', 'Randwächter', 'Die offene Narbe'],
    farben: ['#ff8a4a', '#c86aff', '#ffb04a', '#ff5a9a', '#7a5a4a', '#ffd06a', '#ff3a2a'],
  },
  pulsartakt: {
    kurz: 'puls',
    teile: [
      akt('puls1', 'Taktblitz', 'hand', 'blitz', '#b8f0ff', 'fuehler', 2.1, 5.4, 1.25, 'Ein Blitz springt im Takt des Pulsars von Gegner zu Gegner', 'puls5', 'Mit dem Resonanzohr: mehr Sprünge und Schaden'),
      pas('puls2', 'Echohaut', 'koerper', 'blitz', '#c8d8ff', 'vert', [2, 4, 6], 'Jeder Schlag hallt leiser nach', 'puls1', 'Mit dem Taktblitz: Schutz und Blitz'),
      pas('puls3', 'Impulsfuß', 'fuesse', 'wind', '#8fd8ff', 'tempo', [0.1, 0.2, 0.3], 'Jeder Puls treibt dich einen Schritt schneller', 'puls4', 'Mit dem Resonanzohr: Angriffstempo +25 %'),
      pas('puls4', 'Resonanzohr', 'kopf', 'blitz', '#7ae8ff', 'krit', [0.1, 0.2, 0.3], 'Du hörst den schwächsten Punkt deines Ziels', 'puls1', 'Mit dem Taktblitz: öfter kritische Sprünge'),
      pas('puls5', 'Wellenmantel', 'ruecken', 'wind', '#a0c0ff', 'knock', [0.25, 0.5, 0.75], 'Deine Treffer schleudern Gegner weiter weg', 'puls3', 'Mit dem Impulsfuß: Rückstoß und Tempo'),
    ],
    arten: ['Taktkrabbler', 'Echofalter', 'Impulsspucker', 'Rhythmusweber', 'Schwingungspanzer', 'Taktwächter', 'Der letzte Takt'],
    farben: ['#7ae8ff', '#c8b8ff', '#8ff0e0', '#e0d8ff', '#5a7ac8', '#a8f0ff', '#6a4aff'],
  },
  eisenregen: {
    kurz: 'eisen',
    teile: [
      akt('eisen1', 'Eisennagel', 'hand', 'stahl', '#c8ccd8', 'stachelruecken', 2.0, 6.2, 0.95, 'Nagelt mehrere Gegner mit rostigen Bolzen fest', 'eisen4', 'Mit dem Magnetkern: Bolzen treffen härter'),
      pas('eisen2', 'Rosthaut', 'koerper', 'stahl', '#c88a5a', 'vert', [3, 6, 9], 'Rostige Panzerhaut hält Schläge aus', 'eisen5', 'Mit dem Sturmanker: Schutz und Standfestigkeit'),
      akt('eisen3', 'Rammbock', 'hand', 'stahl', '#ffb04a', 'rammfaust', 1.45, 1.55, 1.7, 'Ein eiserner Rammbock zerschmettert das Ziel und seine Nachbarn', 'eisen1', 'Mit dem Eisennagel: Rammbock trifft +25 % härter'),
      pas('eisen4', 'Magnetkern', 'spezial', 'blitz', '#ff9a4a', 'schaden', [0.15, 0.3, 0.45], 'Ein Magnetkern bündelt jeden Treffer', 'eisen3', 'Mit dem Rammbock: Schaden +25 %'),
      pas('eisen5', 'Sturmanker', 'fuesse', 'stein', '#9a8a7a', 'knock', [0.3, 0.6, 0.9], 'Wie ein Anker im Sturm – du schleuderst Gegner weit zurück', 'eisen3', 'Mit dem Rammbock: stärkerer Rückstoß'),
    ],
    arten: ['Rostläufer', 'Metallfalter', 'Bolzenschütze', 'Schmelzmutter', 'Eisenpanzer', 'Regenwächter', 'Der fallende Himmel'],
    farben: ['#c88a5a', '#9a8aa8', '#d8b06a', '#ff8a5a', '#6a7a8a', '#d0d4e0', '#ff5a3a'],
  },
  glaswind: {
    kurz: 'glas',
    teile: [
      akt('glas1', 'Scherbensalve', 'hand', 'wind', '#b8f8ff', 'stachelruecken', 1.9, 6.0, 0.85, 'Zersplitterte Gläser surren auf mehrere Ziele', 'glas4', 'Mit der Windklinge: Scherben kritten öfter'),
      pas('glas2', 'Glasfeder', 'ruecken', 'wind', '#d8fbff', 'ausweichen', [0.1, 0.2, 0.3], 'Leichte Glasfedern lassen Angriffe verpuffen', 'glas3', 'Mit den Schneidfüßen: Ausweichen und Tempo'),
      pas('glas3', 'Schneidfüße', 'fuesse', 'wind', '#8fe8ff', 'tempo', [0.12, 0.24, 0.36], 'Auf Glasscherben läufst du wie auf Federn', 'glas1', 'Mit der Scherbensalve: schnellere Salven'),
      akt('glas4', 'Windklinge', 'hand', 'wind', '#e0ffff', 'schere', 0.9, 1.05, 1.3, 'Zwei Klingen aus scharfem Wind', 'glas1', 'Mit der Scherbensalve: Windklinge trifft +25 % härter'),
      pas('glas5', 'Brechung', 'kopf', 'licht', '#c8e8ff', 'kritmul', [0.35, 0.7, 1.05], 'Licht bricht sich in deinen Augen – Krits schlagen härter ein', 'glas4', 'Mit der Windklinge: größere Krits'),
    ],
    arten: ['Splitterläufer', 'Scherbenfalter', 'Windschütze', 'Sturmweber', 'Kristallpanzer', 'Böenwächter', 'Der gläserne Horizont'],
    farben: ['#b8f0ff', '#e0ffff', '#8fe0e8', '#c8d8ff', '#8fc8d8', '#ffffff', '#7ac8ff'],
  },
  methanmond: {
    kurz: 'meth',
    teile: [
      akt('meth1', 'Gasblase', 'hand', 'gift', '#b8f06a', 'platzkapsel', 2.1, 6.2, 1.4, 'Wirft eine explosive Gasblase aufs Ziel', 'meth4', 'Mit dem Sumpfherz: Gasblase trifft +25 % härter'),
      pas('meth2', 'Nebelhaut', 'koerper', 'gift', '#9ae88a', 'regen', [0.8, 1.6, 2.4], 'Dichter Nebel schließt deine Wunden', 'meth5', 'Mit dem Sumpfatem: schnellere Heilung'),
      pas('meth3', 'Schlammfüße', 'fuesse', 'gift', '#8ab85a', 'vert', [2, 4, 6], 'Zäher Schlamm dämpft jeden Treffer', 'meth2', 'Mit der Nebelhaut: Schutz und Heilung'),
      pas('meth4', 'Sumpfherz', 'spezial', 'gift', '#a8ff6a', 'schaden', [0.18, 0.36, 0.54], 'Ein träges Herz, das jede Attacke verstärkt', 'meth1', 'Mit der Gasblase: Schaden +25 %'),
      pas('meth5', 'Sumpfatem', 'kopf', 'gift', '#d8ff8a', 'krit', [0.09, 0.18, 0.27], 'Giftiger Atem lenkt deine Angriffe auf Schwachstellen', 'meth3', 'Mit den Schlammfüßen: mehr Krits'),
    ],
    arten: ['Sumpfschleicher', 'Nebelfalter', 'Gasbläser', 'Moorweber', 'Methanpanzer', 'Deltawächter', 'Der atmende See'],
    farben: ['#8ad86a', '#c8f09a', '#a8e84a', '#6ab8a0', '#4a7a5a', '#b8ff8a', '#5aff8a'],
  },
  diamantschauer: {
    kurz: 'diam',
    teile: [
      akt('diam1', 'Diamantsplitter', 'hand', 'stahl', '#e8f8ff', 'sporen', 1.4, 7.2, 1.6, 'Verschießt einen funkelnden Diamantsplitter', 'diam4', 'Mit der Kristallsehne: Splitter treffen +25 % härter'),
      pas('diam2', 'Kristallhaut', 'koerper', 'stahl', '#d0f0ff', 'vert', [4, 8, 12], 'Harte Kristallhaut hält fast alles ab', 'diam3', 'Mit den Funkelfüßen: Schutz und Tempo'),
      pas('diam3', 'Funkelfüße', 'fuesse', 'licht', '#fff0a8', 'tempo', [0.1, 0.2, 0.3], 'Jeder Schritt wirft kleine Funken', 'diam1', 'Mit dem Diamantsplitter: schnellere Schüsse'),
      pas('diam4', 'Kristallsehne', 'kopf', 'stahl', '#b8e8ff', 'krit', [0.12, 0.24, 0.36], 'Wie ein Kristall fokussierst du jeden Treffer', 'diam5', 'Mit dem Schatzkern: öfter und härtere Krits'),
      pas('diam5', 'Schatzkern', 'spezial', 'licht', '#ffe88a', 'kritmul', [0.35, 0.7, 1.05], 'Ein geschliffener Kern in dir macht Krits verheerend', 'diam1', 'Mit dem Diamantsplitter: größere Krits'),
    ],
    arten: ['Kohlenläufer', 'Diamantfalter', 'Schwarzdüne-Spucker', 'Druckmutter', 'Rohdiamant-Panzer', 'Schatzwächter', 'Der Diamantenschlund'],
    farben: ['#8888a8', '#c8f0ff', '#8a8a9a', '#e0d0ff', '#a8d8f0', '#fff0a8', '#ffffff'],
  },
  eisfontaenen: {
    kurz: 'font',
    teile: [
      akt('font1', 'Geysirstoß', 'hand', 'stein', '#8fe0ff', 'panzer', 2.3, 2.0, 1.7, 'Ein kochender Geysir bricht rund um dich empor', 'font4', 'Mit dem Dampfkern: Geysirstoß trifft +25 % härter'),
      pas('font2', 'Dampfhaut', 'koerper', 'wind', '#c8f4ff', 'ausweichen', [0.09, 0.18, 0.27], 'Heißer Dampf lässt Angriffe danebengehen', 'font3', 'Mit den Thermalsohlen: Ausweichen und Heilung'),
      pas('font3', 'Thermalsohlen', 'fuesse', 'stein', '#ffb88a', 'regen', [0.8, 1.6, 2.4], 'Warme Sohlen schließen deine Wunden', 'font5', 'Mit dem Dampfkern: Heilung +25 %'),
      pas('font4', 'Dampfkern', 'spezial', 'gift', '#ffd0a8', 'schaden', [0.18, 0.36, 0.54], 'Der Druck in dir verstärkt jeden Angriff', 'font1', 'Mit dem Geysirstoß: Schaden +25 %'),
      pas('font5', 'Sprühnebel', 'kopf', 'wind', '#b8e8ff', 'kritmul', [0.3, 0.6, 0.9], 'Feiner Sprühnebel schärft deine kritischen Treffer', 'font4', 'Mit dem Dampfkern: größere Krits'),
    ],
    arten: ['Tigerspalt-Läufer', 'Dampffalter', 'Fontänenschütze', 'Hydrotherm-Mutter', 'Untereis-Panzer', 'Fontänenwächter', 'Der verborgene Ozean'],
    farben: ['#7ac8e8', '#e0f8ff', '#a8e8e0', '#ff9a6a', '#5a9ac8', '#fff0d0', '#4ad8ff'],
  },
  sturmzonen: {
    kurz: 'sturm',
    teile: [
      akt('sturm1', 'Donnerfunke', 'hand', 'blitz', '#ffe45a', 'fuehler', 1.9, 5.6, 1.3, 'Ein Donnerfunke springt von Gegner zu Gegner', 'sturm4', 'Mit dem Sturmkern: mehr Sprünge und Schaden'),
      pas('sturm2', 'Windmantel', 'ruecken', 'wind', '#a8e0ff', 'ausweichen', [0.1, 0.2, 0.3], 'Der Wind um dich trägt Angriffe fort', 'sturm5', 'Mit den Wirbelfüßen: Ausweichen und Tempo'),
      pas('sturm3', 'Blitzableiter', 'koerper', 'blitz', '#ffe88a', 'vert', [2, 4, 6], 'Ein Blitzableiter nimmt die Wucht aus jedem Schlag', 'sturm1', 'Mit dem Donnerfunken: Schutz und Blitz'),
      pas('sturm4', 'Sturmkern', 'spezial', 'blitz', '#ffd45a', 'tempo', [0.1, 0.2, 0.3], 'Der Kern des Sturms treibt dein Angriffstempo', 'sturm1', 'Mit dem Donnerfunken: schnellere Blitze'),
      pas('sturm5', 'Wirbelfüße', 'fuesse', 'wind', '#d8f0ff', 'knock', [0.3, 0.6, 0.9], 'Wie ein Wirbelwind fegst du Gegner weg', 'sturm4', 'Mit dem Sturmkern: Rückstoß +25 %'),
    ],
    arten: ['Windstiller Läufer', 'Sturmfalter', 'Wolkenbrecher', 'Gewittermutter', 'Orkanpanzer', 'Frontwächter', 'Der ewige Orkan'],
    farben: ['#ffe45a', '#c8d8ff', '#8fd0ff', '#a89aff', '#6a8ab8', '#fff0a8', '#ff7ad8'],
  },
} as const satisfies Record<ErwPlanetId, PlanetInhalt>;

/** alle 50 neuen Mutationen in Planet-Reihenfolge */
export type ErweiterungMutationId = typeof INHALT[ErwPlanetId]['teile'][number]['id'];
export const NEUE_MUTATIONEN_LISTE = ERW_PLANET_IDS.flatMap((id) => INHALT[id].teile as readonly ErwPart[]) as readonly (ErwPart & { id: ErweiterungMutationId })[];
export const NEUE_MUTATION_IDS = NEUE_MUTATIONEN_LISTE.map((p) => p.id);

// ---------------------------------------------------------------- neue UMA-Arten (5 normal, 1 Elite, 1 Boss je Planet)
export interface ErwArtDef {
  name: string; hp: number; dmg: number; speed: number; r: number; xp: number; cd: number; range: number;
  gives: string; colour: string; rig: 'zwick' | 'falter' | 'panzer' | 'spucker' | 'heiler';
  ranged?: boolean; healer?: boolean; flies?: boolean; mods: readonly string[];
}
/** welche Grundform die fünf normalen Arten je Planet nutzen (Läufer, Flieger, Schütze, Heiler, Panzer) */
const ROLLEN: readonly { rig: ErwArtDef['rig']; flies?: boolean; ranged?: boolean; healer?: boolean; mods: readonly string[]; hp: number; dmg: number; speed: number; r: number; cd: number; range: number; xp: number }[] = [
  { rig: 'zwick', mods: ['flink'], hp: 32, dmg: 5, speed: 2.35, r: 0.56, cd: 1.45, range: 0.5, xp: 12 },
  { rig: 'falter', flies: true, mods: ['fluegelchen'], hp: 24, dmg: 4.5, speed: 3.0, r: 0.5, cd: 1.65, range: 0.55, xp: 12 },
  { rig: 'spucker', ranged: true, mods: ['kamm'], hp: 26, dmg: 5.5, speed: 1.7, r: 0.52, cd: 2.3, range: 5.2, xp: 14 },
  { rig: 'heiler', healer: true, ranged: true, mods: ['ruft'], hp: 30, dmg: 2.5, speed: 1.6, r: 0.5, cd: 2.9, range: 4.6, xp: 15 },
  { rig: 'panzer', mods: ['helm', 'platten'], hp: 74, dmg: 8.5, speed: 1.25, r: 0.78, cd: 2.2, range: 0.45, xp: 18 },
];
const ELITE_MODS: readonly (readonly string[])[] = [
  ['hoerner', 'elektro', 'scheren', 'platten', 'saugfuesse', 'wut'], ['augen', 'dickhaut', 'blutzwicker', 'stacheln', 'zickzack', 'schreck'],
  ['helm', 'leucht', 'gift', 'fluegelchen', 'flink', 'unbeugsam'], ['augen', 'glas', 'saugnapf', 'kamm', 'trampel', 'explosion'],
  ['hoerner', 'schwabbel', 'wuerg', 'platten', 'minifuesse', 'teilen'],
];
export type ErwKurz = 'ewig' | 'eis7' | 'quas' | 'puls' | 'eisen' | 'glas' | 'meth' | 'diam' | 'font' | 'sturm';
export type ErweiterungSpecies = `${ErwKurz}${'1' | '2' | '3' | '4' | '5' | 'e' | 'b'}`;
const rast = (v: number, step: number) => Math.round(Math.round(v / step) * step * 1000) / 1000;
export const NEUE_ARTEN = {} as Record<ErweiterungSpecies, ErwArtDef>;
for (let t = 0; t < ERW_PLANET_IDS.length; t++) {
  const pl = ERW_PLANET_IDS[t], C = INHALT[pl], k = C.kurz as ErwKurz;
  const lvHp = 1 + 0.14 * t, lvDmg = 1 + 0.1 * t, lvXp = 1 + 0.14 * t;
  for (let i = 0; i < 5; i++) {
    const R = ROLLEN[i];
    const mods = R.mods;
    NEUE_ARTEN[`${k}${i + 1}` as ErweiterungSpecies] = {
      // Grundwerte auf dem Raster der GM-Regler (Schaden ganz, Tempo/Größe 0,05, Pause 0,1, Erfahrung höchstens 50)
      name: C.arten[i], hp: Math.round(R.hp * lvHp), dmg: Math.max(1, Math.round(R.dmg * lvDmg)), speed: rast(R.speed * (1 + 0.02 * t), 0.05),
      r: rast(R.r, 0.05), xp: Math.min(50, Math.max(1, Math.round(R.xp * lvXp))), cd: rast(R.cd, 0.1), range: rast(R.range, 0.05), gives: C.teile[i].id, colour: C.farben[i], rig: R.rig,
      ...(R.ranged ? { ranged: true } : {}), ...(R.healer ? { healer: true } : {}), ...(R.flies ? { flies: true } : {}), mods,
    };
  }
  NEUE_ARTEN[`${k}e`] = {
    name: C.arten[5], hp: Math.round(115 * lvHp), dmg: Math.max(1, Math.round(10 * lvDmg)), speed: rast(1.7 * (1 + 0.02 * t), 0.05),
    r: 0.8, xp: Math.min(50, Math.max(1, Math.round(34 * lvXp))), cd: 2.0, range: 0.55, gives: C.teile[1].id, colour: C.farben[5], rig: 'zwick',
    mods: ELITE_MODS[t % ELITE_MODS.length],
  };
  NEUE_ARTEN[`${k}b`] = {
    name: C.arten[6], hp: Math.round(320 * lvHp), dmg: Math.max(1, Math.round(16 * lvDmg)), speed: rast(1.45, 0.05),
    r: 1.15, xp: 50, cd: 2.4, range: 0.8, gives: C.teile[4].id, colour: C.farben[6], rig: 'panzer',
    mods: ['helm', 'platten', 'stacheln', 'wut'],
  };
}

// ---------------------------------------------------------------- neue Gegnertypen für Stationen (5 normal + Elite je Planet)
export interface ErwGegner { id: string; name: string; sp: string; rolle: 'nah' | 'fern' | 'heiler' | 'tank' | 'springer' | 'beschwoerer'; mods: readonly string[]; hpMul: number; dmgMul: number; sizeMul: number; xpMul: number; text: string }
export const NEUE_GEGNER: readonly ErwGegner[] = ERW_PLANET_IDS.flatMap((pl) => {
  const C = INHALT[pl], k = C.kurz as ErwKurz;
  const rollen: ErwGegner['rolle'][] = ['nah', 'nah', 'fern', 'heiler', 'tank'];
  const texte = ['Stürmt flink heran und sucht eine freie Seite.', 'Flattert über Hindernisse und weicht zur Seite aus.', 'Hält Abstand und schießt auf dich.', 'Heilt die schwersten Wunden seiner Gruppe.', 'Zäher Koloss, der sich vor die Schützen stellt.'];
  const out: ErwGegner[] = [0, 1, 2, 3, 4].map((i) => ({
    id: `${k}${i + 1}`, name: C.arten[i], sp: `${k}${i + 1}`, rolle: rollen[i], mods: NEUE_ARTEN[`${k}${i + 1}` as ErweiterungSpecies].mods,
    hpMul: 1, dmgMul: 1, sizeMul: i === 4 ? 1.1 : 1, xpMul: i === 4 ? 1.3 : i === 3 ? 1.25 : 1, text: texte[i],
  }));
  out.push({ id: `${k}e`, name: C.arten[5], sp: `${k}e`, rolle: 'nah', mods: NEUE_ARTEN[`${k}e` as ErweiterungSpecies].mods, hpMul: 1.25, dmgMul: 1.2, sizeMul: 1.2, xpMul: 2.2,
    text: 'Elite dieser Welt: zäh, schnell und mit vollem Merkmalskranz.' });
  return out;
});

// ---------------------------------------------------------------- neue Artefakte (2 je Planet)
export type ErwArtEffekt = 'schaden' | 'tempo' | 'krit' | 'kritmul' | 'vert' | 'regen' | 'dornen' | 'biss' | 'glutn' | 'schub' | 'segen';
export interface ErwArtefakt { name: string; text: string; colour: string; effekt: ErwArtEffekt; basis: number; planet: string; /** Overnight 01: erst nach diesem Galaxie-Meilenstein im Fundpool */ nurMeilenstein?: { galaxie: string; schwelle: number } }
export const NEUE_ARTEFAKTE: Record<string, ErwArtefakt> = {
  sonnensiegel: { name: 'Sonnensiegel', text: 'Jeder Angriff trifft 25 % härter.', colour: '#ffd45a', effekt: 'schaden', basis: 0.25, planet: 'ewigschein' },
  daemmerglas: { name: 'Dämmerglas', text: 'Nach einem Treffer heilst du dich um ein Stück Leben.', colour: '#ffb27a', effekt: 'segen', basis: 6, planet: 'ewigschein' },
  druckstein: { name: 'Druckstein', text: 'Deine Treffer schleudern Gegner weiter zurück.', colour: '#8fd8ff', effekt: 'schub', basis: 0.45, planet: 'eisvii' },
  frostkristall: { name: 'Frostkristall', text: 'Deine Rüstung ist deutlich härter.', colour: '#bfeaff', effekt: 'vert', basis: 4, planet: 'eisvii' },
  plasmaring: { name: 'Plasmaring', text: 'Kritische Treffer schlagen deutlich härter ein.', colour: '#ff7a3a', effekt: 'kritmul', basis: 0.4, planet: 'quasarnarbe' },
  glutader: { name: 'Glutader', text: 'Du regenerierst laufend Leben.', colour: '#ffae6a', effekt: 'regen', basis: 0.7, planet: 'quasarnarbe' },
  taktgeber: { name: 'Taktgeber', text: 'Du greifst schneller an.', colour: '#b8f0ff', effekt: 'tempo', basis: 0.2, planet: 'pulsartakt' },
  echopfad: { name: 'Echopfad', text: 'Besiegte Gegner heilen dich.', colour: '#c8d8ff', effekt: 'segen', basis: 7, planet: 'pulsartakt' },
  magnetbolzen: { name: 'Magnetbolzen', text: 'Jeder Treffer verursacht zusätzlichen Schaden.', colour: '#ffb04a', effekt: 'biss', basis: 4, planet: 'eisenregen' },
  rostpanzer: { name: 'Rostpanzer', text: 'Angreifer im Nahkampf bekommen Schaden zurück.', colour: '#c88a5a', effekt: 'dornen', basis: 6, planet: 'eisenregen' },
  glasscherbe: { name: 'Glasscherbe', text: 'Deine Krit-Chance steigt.', colour: '#b8f8ff', effekt: 'krit', basis: 0.15, planet: 'glaswind' },
  windschleier: { name: 'Windschleier', text: 'Du bist deutlich schneller.', colour: '#d8fbff', effekt: 'tempo', basis: 0.22, planet: 'glaswind' },
  gasblüte: { name: 'Gasblüte', text: 'Besiegte Gegner explodieren in einer Giftwolke.', colour: '#b8f06a', effekt: 'glutn', basis: 11, planet: 'methanmond' },
  sumpfherz: { name: 'Sumpfherz', text: 'Du regenerierst laufend Leben.', colour: '#9ae88a', effekt: 'regen', basis: 0.9, planet: 'methanmond' },
  diamantnadel: { name: 'Diamantnadel', text: 'Jeder Treffer verursacht zusätzlichen Schaden.', colour: '#e8f8ff', effekt: 'biss', basis: 5, planet: 'diamantschauer' },
  schatzkrone: { name: 'Schatzkrone', text: 'Jeder Angriff trifft 22 % härter.', colour: '#ffe88a', effekt: 'schaden', basis: 0.22, planet: 'diamantschauer' },
  dampfventil: { name: 'Dampfventil', text: 'Du greifst schneller an.', colour: '#8fe0ff', effekt: 'tempo', basis: 0.18, planet: 'eisfontaenen' },
  geysirkern: { name: 'Geysirkern', text: 'Deine Rüstung ist härter.', colour: '#ffb88a', effekt: 'vert', basis: 5, planet: 'eisfontaenen' },
  donnerkeil: { name: 'Donnerkeil', text: 'Deine Krit-Chance steigt.', colour: '#ffe45a', effekt: 'krit', basis: 0.18, planet: 'sturmzonen' },
  orkanauge: { name: 'Orkanauge', text: 'Angreifer im Nahkampf bekommen Schaden zurück.', colour: '#a8e0ff', effekt: 'dornen', basis: 8, planet: 'sturmzonen' },  // ---------------------------------------------------------------- Overnight 01 (20 neue Artefakte aus Abschnitt 09)
  // Die IDs sind stabil; Texte nennen die vorgesehene Wirkung. Wo der Kampf noch keinen eigenen Auslöser hat, wirkt der nächstliegende
  // vorhandene Artefakt-Effekt (in der GM-Übersicht als „Overnight 01“ markiert).
  torfkompass: { name: 'Torfkompass', text: 'Nach 3 s ohne Kampf 8 % mehr Lauftempo bis zum nächsten Angriff.', colour: '#8be06a', effekt: 'tempo', basis: 0.08, planet: 'moosmond', nurMeilenstein: { galaxie: 'genesis', schwelle: 15 } },
  haeutungsring: { name: 'Häutungsring', text: 'Nach einem Level-up Schild für 3 % Maximalleben, 5 s Dauer, höchstens einmal alle 20 s.', colour: '#c8ffd8', effekt: 'vert', basis: 1, planet: 'moosmond' },
  sirupuhr: { name: 'Sirupuhr', text: 'Eigene Verlangsamungen halten 0,4 s länger; harte Betäubungen bleiben unverändert.', colour: '#ffc46a', effekt: 'vert', basis: 0.5, planet: 'zuckerfrost' },
  frostzucker: { name: 'Frostzucker', text: 'Der erste gegnerische Treffer pro Kampf erzeugt 2 s lang 8 % Schadensreduktion.', colour: '#c8f0ff', effekt: 'vert', basis: 1.5, planet: 'zuckerfrost' },
  aschekorn: { name: 'Aschekorn', text: 'Beim Tod eines brennenden Gegners springt eine Sekunde Restbrand auf ein Ziel über. 6 s Abklingzeit, keine Kette.', colour: '#ff9a5a', effekt: 'glutn', basis: 4, planet: 'glutklumpen' },
  ofenhandschuh: { name: 'Ofenhandschuh', text: 'Der erste erlittene Treffer einer Kampfstation verursacht 15 % weniger Schaden.', colour: '#ff7a4a', effekt: 'vert', basis: 2, planet: 'glutklumpen' },
  schiefesprisma: { name: 'Schiefes Prisma', text: 'Jedes achte direkte Projektil teilt sich in zwei mit je 55 % Schaden; keine erneute Teilung.', colour: '#d8b8ff', effekt: 'biss', basis: 3, planet: 'kristallgarten' },
  blindspiegel: { name: 'Blinder Spiegel', text: 'Nach einem reflektierten Treffer 5 % mehr Bewegungstempo für 3 s. 8 s Abklingzeit.', colour: '#bfe4ff', effekt: 'tempo', basis: 0.05, planet: 'kristallgarten' },
  taschenorkan: { name: 'Taschenorkan', text: 'Nach 5 s Bewegung zieht ein kurzer Luftwirbel normale Gegner in der Nähe leicht zusammen. 12 s Abklingzeit.', colour: '#a8ecff', effekt: 'schub', basis: 0.15, planet: 'sturmriese' },
  daemmerlinse: { name: 'Dämmerlinse', text: 'Erster Treffer nach einem Zielwechsel verursacht 8 % mehr Schaden. 4 s Abklingzeit.', colour: '#ffd68a', effekt: 'schaden', basis: 0.08, planet: 'ewigschein', nurMeilenstein: { galaxie: 'extremis', schwelle: 15 } },
  druckknopf: { name: 'Druckknopf', text: 'Nach Ablauf eines Schildes 1,5 s lang 6 % Schadensreduktion. 10 s Abklingzeit.', colour: '#9fd8ff', effekt: 'vert', basis: 1.5, planet: 'eisvii' },
  rostnadel: { name: 'Rostnadel', text: 'Jeder siebte Basistreffer ignoriert 10 % der gegnerischen Rüstung.', colour: '#d08a5a', effekt: 'biss', basis: 3, planet: 'eisenregen' },
  glasauge: { name: 'Glasauge', text: '+3 Prozentpunkte kritische Trefferchance, dafür 4 % weniger Grundschaden.', colour: '#b8fbff', effekt: 'krit', basis: 0.03, planet: 'glaswind' },
  korklunge: { name: 'Korklunge', text: 'Erste Vergiftung je Kampf dauert 40 % kürzer.', colour: '#b8d88a', effekt: 'vert', basis: 0.8, planet: 'methanmond' },
  restlicht: { name: 'Restlicht', text: 'Nach aktiver Heilung verursacht der nächste Basisangriff 10 % mehr Schaden. 10 s Abklingzeit.', colour: '#ffe0b8', effekt: 'biss', basis: 2, planet: 'quasarnarbe' },
  echoschale: { name: 'Echoschale', text: 'Jeder zehnte Basisangriff erzeugt einen Nachtreffer mit 20 % Stärke, ohne weitere Auslöser.', colour: '#c8d8ff', effekt: 'biss', basis: 3, planet: 'pulsartakt', nurMeilenstein: { galaxie: 'pulsaris', schwelle: 15 } },
  kohlestift: { name: 'Kohlestift', text: 'Nach fünf unkritischen Basistreffern erhält der nächste 8 Prozentpunkte zusätzliche Krit-Chance; dann Zähler leeren.', colour: '#8a8a9a', effekt: 'krit', basis: 0.04, planet: 'diamantschauer' },
  ventilkappe: { name: 'Ventilkappe', text: 'Erzwungener Rückstoß wird um 20 % verkürzt; freiwillige Sprünge bleiben unverändert.', colour: '#8fe8f0', effekt: 'vert', basis: 1, planet: 'eisfontaenen' },
  wetterfahne: { name: 'Wetterfahne', text: 'Wechsel alle 10 s zwischen 4 % Lauftempo und 3 % Angriffstempo; die aktive Phase wird angezeigt.', colour: '#ffe08a', effekt: 'tempo', basis: 0.03, planet: 'sturmzonen' },
  zwillingsei: { name: 'Zwillingsei', text: 'Bei Teilung erhalten alle Teilkörper 3 s lang einen Schild von je 2 % ihres eigenen Maximallebens; einmal pro Teilung.', colour: '#f0e0ff', effekt: 'vert', basis: 1.5, planet: 'moosmond' },
}

// ---------------------------------------------------------------- neue Bosse (einer je neuem Planeten)
const f = (id: string, schaden: number, pause: number, wert: number) => ({ id, schaden, pause, wert });
export const NEUE_BOSSE: readonly Record<string, unknown>[] = ERW_PLANET_IDS.map((pl, t) => {
  const C = INHALT[pl], k = C.kurz, st = 1 + t * 0.11;
  const faehig1 = [
    [f('stampf', 14, 6.5, 3.4), f('salve', 6, 5.5, 4)],
    [f('salve', 6, 5, 5), f('ansturm', 16, 7, 7)],
    [f('stampf', 15, 6, 3.2), f('wirbel', 6, 8.5, 2.2)],
  ][t % 3];
  const faehig2 = [
    [f('ansturm', 18, 6.5, 8), f('stampf', 15, 6, 3.8), f('schild', 0, 12, 60)],
    [f('wirbel', 7, 8, 2.5), f('salve', 7, 4.5, 6), f('stampf', 16, 5.5, 3.6)],
    [f('schild', 0, 12, 65), f('ansturm', 19, 6.5, 9), f('salve', 7, 4.5, 7)],
  ][t % 3];
  return {
    version: 1, name: C.arten[6], text: `${C.arten[6]} erhebt sich über ${pl === 'ewigschein' ? 'Ewigschein' : pl === 'eisvii' ? 'Eis-VII-Mond' : pl === 'quasarnarbe' ? 'Quasarnarbe' : pl === 'pulsartakt' ? 'Pulsartakt' : pl === 'eisenregen' ? 'Eisenregen' : pl === 'glaswind' ? 'Glaswind' : pl === 'methanmond' ? 'Methanmond' : pl === 'diamantschauer' ? 'Diamantschauer' : pl === 'eisfontaenen' ? 'Eisfontänen' : 'Sturmzonen'}`,
    leben: Math.round(1050 * st), schaden: Math.round(13 * st), tempo: Math.round((1.3 + 0.02 * t) * 100) / 100, groesse: Math.round((1.45 + 0.03 * (t % 3)) * 100) / 100, erfahrung: 150,
    phasen: [
      { name: 'Erwachen', ausloeser: { art: 'leben', wert: 99 }, tempo: 1, schaden: 1, faehigkeiten: faehig1,
        brut: { an: true, sp: `${k}1`, level: 1, anzahl: 2, abstand: 14, max: 4 }, heilung: { an: false, menge: 1, bedingung: 'immer', wert: 50 } },
      { name: 'Zorn', ausloeser: { art: 'leben', wert: 62 }, tempo: 1.15, schaden: 1.15, faehigkeiten: faehig2,
        brut: { an: true, sp: `${k}2`, level: 2, anzahl: 3, abstand: 13, max: 6 }, heilung: { an: true, menge: 0.6, bedingung: 'brut', wert: 50 } },
      { name: 'Letzte Wut', ausloeser: { art: 'leben', wert: 28 }, tempo: 1.3, schaden: 1.3,
        faehigkeiten: [f('schild', 0, 13, 55), f('wirbel', 7, 8.5, 2.5), f('ansturm', 19, 6.5, 9), f('stampf', 17, 5.5, 4.2)],
        brut: { an: true, sp: `${k}3`, level: 2, anzahl: 2, abstand: 16, max: 3 }, heilung: { an: true, menge: 1, bedingung: 'unter', wert: 15 } },
    ],
    planeten: { [pl]: { an: true, staerke: 1, anzahl: 1 } },
    mods: [ELITE_MODS[t % ELITE_MODS.length][0], ELITE_MODS[t % ELITE_MODS.length][1], 'platten', 'wut'],
    adds: { an: true, sp: `${k}1`, level: 2, anzahl: 2 },
  };
});

/** Gegnertyp-Ids je neuem Planeten (5 normale + Elite) und ihre zwei neuen Artefakte */
export const ERW_GEGNER_JE_PLANET: Record<string, string[]> = Object.fromEntries(ERW_PLANET_IDS.map((pl) => {
  const k = INHALT[pl].kurz;
  return [pl, [`${k}1`, `${k}2`, `${k}3`, `${k}4`, `${k}5`, `${k}e`]];
}));
export const ERW_ARTEFAKTE_JE_PLANET: Record<string, string[]> = Object.fromEntries(ERW_PLANET_IDS.map((pl) => [pl,
  Object.entries(NEUE_ARTEFAKTE).filter(([, a]) => a.planet === pl).map(([id]) => id)]));

/** welche Art welchem Gegnertyp im Bestiarium entspricht (Normalarten sich selbst, Elite dem Elite-Typ, Boss dem Elite-Typ seines Planeten) */
export const ERW_GRUND_TYP: Record<string, string> = Object.fromEntries(
  ERW_PLANET_IDS.flatMap((pl) => { const k = INHALT[pl].kurz; return [[`${k}1`, `${k}1`], [`${k}2`, `${k}2`], [`${k}3`, `${k}3`], [`${k}4`, `${k}4`], [`${k}5`, `${k}5`], [`${k}e`, `${k}e`], [`${k}b`, `${k}e`]]; }),
);
/** Planet je neuem Gegnertyp (für das Bestiarium) */
export const ERW_TYP_PLANET: Record<string, ErwPlanetId> = Object.fromEntries(
  ERW_PLANET_IDS.flatMap((pl) => { const k = INHALT[pl].kurz; return [`${k}1`, `${k}2`, `${k}3`, `${k}4`, `${k}5`, `${k}e`].map((id) => [id, pl]); }),
);
