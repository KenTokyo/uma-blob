/** Werk-Karten der Stationen. Erst die Landschaft, dann sichere Wege und Kampfplätze,
 * zuletzt die Gegenstände. Eigene GM-Karten haben in karteFuer weiterhin Vorrang. */
import { rng, TAU } from '../core/math.ts';
import { BASE_SPECIES, type ArtefactId, type Species } from './data.ts';
import { GEGNER_TYPEN } from './gegnertypen.ts';
import {
  BODEN_ZEICHEN, weltPos, type Aussehen, type Boden, type DekoArt, type FelsGroesse,
  type Karte, type KartenObjekt, type Spawn,
} from './karte.ts';
import { FACTORY_PLANETS } from './planetprofile.ts';
import { stationKonfigById, type StationConfig } from './stationen.ts';

const breite = 27, hoehe = 33;
type Punkt = readonly [x: number, z: number];
type Pflanze = 'sporenpflanze' | 'stengel' | DekoArt;
type Schmuck = Pflanze | FelsGroesse;
type Fund = readonly [Aussehen, 'heilung' | 'erfahrung' | 'kristalle', string];

type Auftakt = 'kueste' | 'hain' | 'krater' | 'tor' | 'quellen' | 'spalte' | 'adern' | 'wellen' | 'grat' | 'ring' | 'wirbel';

interface Thema {
  auftakt: Auftakt[]; // nach stabiler Stationsnummer, auch nach dem Umsortieren im GM
  grund: Boden;
  fleck: Boden;
  weg: Boden;
  flora: Pflanze[];
  fels: number;
  artefakte: [ArtefactId, ArtefactId];
  herz: Fund;
  spur: Fund;
}

const THEMEN: Record<string, Thema> = {
  moosmond: {
    auftakt: ['krater', 'hain', 'quellen', 'ring', 'adern', 'hain', 'tor'],
    grund: 'gras', fleck: 'moor', weg: 'sand', flora: ['sporenpflanze', 'busch', 'blume', 'stengel'], fels: 0.24,
    artefakte: ['sterne', 'zeit'], herz: ['pilz', 'heilung', 'Aus dem Hut des Mondpilzes perlt süßer Tau.'],
    spur: ['leuchtpunkt', 'erfahrung', 'Die Sporen blinken im Takt deiner Schritte.'],
  },
  zuckerfrost: {
    auftakt: ['kueste', 'quellen', 'hain', 'grat', 'tor', 'spalte', 'ring'],
    grund: 'eis', fleck: 'sand', weg: 'fels', flora: ['stengel', 'blume'], fels: 0.42,
    artefakte: ['zeit', 'sterne'], herz: ['kristall', 'heilung', 'Ein Tropfen Sirup taut im Zuckereis.'],
    spur: ['truhe', 'kristalle', 'Die Dose der Polarforscher knackt auf.'],
  },
  glutklumpen: {
    auftakt: ['wellen', 'quellen', 'adern', 'hain', 'krater', 'ring', 'spalte'],
    grund: 'fels', fleck: 'moor', weg: 'sand', flora: ['stengel', 'blume', 'busch'], fels: 0.6,
    artefakte: ['glut', 'zeit'], herz: ['stein', 'erfahrung', 'Im Basalt steckt der Abdruck einer uralten Kralle.'],
    spur: ['kristall', 'kristalle', 'Die Schlacke bricht auf. Darunter glitzert es!'],
  },
  kristallgarten: {
    auftakt: ['kueste', 'wellen', 'hain', 'tor', 'adern', 'spalte', 'ring'],
    grund: 'fels', fleck: 'gras', weg: 'sand', flora: ['stengel', 'blume'], fels: 0.35,
    artefakte: ['sterne', 'zeit'], herz: ['kristall', 'kristalle', 'Das Prisma wirft sieben Spiegelbilder von dir an die Wand.'],
    spur: ['leuchtpunkt', 'erfahrung', 'Du hast den achten Lichtstrahl gefunden.'],
  },
  sturmriese: {
    auftakt: ['kueste', 'wellen', 'hain', 'tor', 'ring', 'grat', 'wirbel'],
    grund: 'sand', fleck: 'gras', weg: 'fels', flora: ['stengel', 'busch', 'blume'], fels: 0.32,
    artefakte: ['sterne', 'glut'], herz: ['leuchtpunkt', 'erfahrung', 'Im Windschatten hörst du den nächsten Donner schon vor dem Blitz.'],
    spur: ['truhe', 'heilung', 'Eine Kiste mit Proviant ist hier gestrandet.'],
  },
  ewigschein: {
    auftakt: ['kueste', 'wellen', 'adern', 'quellen', 'spalte', 'hain', 'krater', 'ring'],
    grund: 'sand', fleck: 'gras', weg: 'gras', flora: ['sporenpflanze', 'busch', 'blume'], fels: 0.3,
    artefakte: ['sonnensiegel', 'daemmerglas'], herz: ['leuchtpunkt', 'heilung', 'Ein Sonnenstrahl bleibt in deinem Schatten hängen.'],
    spur: ['pilz', 'erfahrung', 'Der Nachtpilz zeichnet Sternbilder in den Sand.'],
  },
  eisvii: {
    auftakt: ['grat', 'kueste', 'hain', 'tor', 'spalte', 'ring'],
    grund: 'eis', fleck: 'fels', weg: 'sand', flora: ['stengel', 'blume'], fels: 0.59,
    artefakte: ['druckstein', 'frostkristall'], herz: ['stein', 'kristalle', 'Der Druck im Eis hat den Stein in Kristall verwandelt.'],
    spur: ['truhe', 'erfahrung', 'Im Eis lag das Logbuch der letzten Tiefenbohrung.'],
  },
  quasarnarbe: {
    auftakt: ['adern', 'grat', 'wellen', 'tor', 'krater', 'quellen', 'spalte', 'ring'],
    grund: 'fels', fleck: 'moor', weg: 'sand', flora: ['stengel', 'blume'], fels: 0.57,
    artefakte: ['plasmaring', 'glutader'], herz: ['leuchtpunkt', 'erfahrung', 'Das Echo des Quasars trifft eine Sekunde zu früh ein.'],
    spur: ['stein', 'heilung', 'Ein kühler Kern unter der glühenden Kruste.'],
  },
  pulsartakt: {
    auftakt: ['wellen', 'adern', 'hain', 'ring', 'spalte', 'wirbel'],
    grund: 'fels', fleck: 'sand', weg: 'sand', flora: ['stengel', 'blume', 'busch'], fels: 0.39,
    artefakte: ['taktgeber', 'echopfad'], herz: ['leuchtpunkt', 'erfahrung', 'Für einen Schlag pulst der ganze Planet mit dir.'],
    spur: ['kristall', 'kristalle', 'Zwischen zwei Pulsen wird das Echo fest.'],
  },
  eisenregen: {
    auftakt: ['kueste', 'spalte', 'hain', 'ring', 'quellen', 'krater', 'tor'],
    grund: 'sand', fleck: 'moor', weg: 'fels', flora: ['busch', 'stengel'], fels: 0.65,
    artefakte: ['magnetbolzen', 'rostpanzer'], herz: ['truhe', 'kristalle', 'Der Magnetsturm hat den Tresor aus dem Boden gerissen.'],
    spur: ['stein', 'erfahrung', 'Winzige Eisenspäne zeigen zum letzten Einschlag.'],
  },
  glaswind: {
    auftakt: ['kueste', 'wellen', 'grat', 'hain', 'wirbel', 'adern'],
    grund: 'sand', fleck: 'gras', weg: 'fels', flora: ['stengel', 'blume'], fels: 0.36,
    artefakte: ['glasscherbe', 'windschleier'], herz: ['kristall', 'kristalle', 'Der Wind hat einen Splitter zur Linse geschliffen.'],
    spur: ['leuchtpunkt', 'heilung', 'In einer hohlen Scherbe hat sich Tau gesammelt.'],
  },
  methanmond: {
    auftakt: ['kueste', 'ring', 'hain', 'quellen', 'tor', 'adern', 'wirbel'],
    grund: 'moor', fleck: 'gras', weg: 'sand', flora: ['sporenpflanze', 'busch', 'stengel', 'blume'], fels: 0.22,
    artefakte: ['gasblüte', 'sumpfherz'], herz: ['pilz', 'heilung', 'Der Schwammpilz filtert klares Wasser aus dem Nebel.'],
    spur: ['leuchtpunkt', 'erfahrung', 'Unter den Gasblasen zieht ein Licht durchs Moor.'],
  },
  diamantschauer: {
    auftakt: ['adern', 'wellen', 'tor', 'grat', 'krater', 'ring'],
    grund: 'fels', fleck: 'moor', weg: 'sand', flora: ['stengel', 'blume'], fels: 0.58,
    artefakte: ['diamantnadel', 'schatzkrone'], herz: ['kristall', 'kristalle', 'Die Adern laufen in einem einzigen Rohdiamanten zusammen.'],
    spur: ['stein', 'erfahrung', 'In der Kohle steckt die Spitze eines Sterns.'],
  },
  eisfontaenen: {
    auftakt: ['kueste', 'spalte', 'ring', 'tor', 'hain', 'quellen', 'wirbel'],
    grund: 'eis', fleck: 'fels', weg: 'sand', flora: ['stengel', 'blume', 'busch'], fels: 0.4,
    artefakte: ['dampfventil', 'geysirkern'], herz: ['leuchtpunkt', 'heilung', 'Der warme Dampf taut deine Fühler auf.'],
    spur: ['kristall', 'kristalle', 'Ein Spritzer ist mitten im Flug gefroren.'],
  },
  sturmzonen: {
    auftakt: ['ring', 'wellen', 'kueste', 'adern', 'grat', 'wirbel', 'tor', 'spalte', 'hain'],
    grund: 'gras', fleck: 'fels', weg: 'sand', flora: ['busch', 'stengel', 'blume'], fels: 0.37,
    artefakte: ['donnerkeil', 'orkanauge'], herz: ['stein', 'erfahrung', 'Ein Blitz hat die Windrichtung in den Fels gebrannt.'],
    spur: ['truhe', 'heilung', 'Die Fracht eines Wolkenseglers ist heil gelandet.'],
  },
};

const bei = ([cx, cz]: Punkt) => ({ cx, cz });
const innen = (x: number, z: number) => x >= 0 && x < breite && z >= 0 && z < hoehe;
const gefahr = (b: Boden) => b === 'wasser' || b === 'gift';

function zufall(schluessel: string) {
  let h = 2166136261;
  for (let i = 0; i < schluessel.length; i++) h = Math.imul(h ^ schluessel.charCodeAt(i), 16777619);
  return rng(h);
}

/** Rasterpinsel. Die Mittellinie hat höchstens einen Schritt pro Achse, auch bei schrägen Wegen. */
function entlang(punkte: Punkt[], setze: (p: Punkt) => void) {
  for (let i = 1; i < punkte.length; i++) {
    const [x, z] = punkte[i - 1], dx = punkte[i][0] - x, dz = punkte[i][1] - z;
    const n = Math.max(1, Math.abs(dx), Math.abs(dz));
    for (let j = 0; j <= n; j++) setze([x + Math.round(dx * j / n), z + Math.round(dz * j / n)]);
  }
}

function um([x, z]: Punkt, rx: number, rz: number, setze: (x: number, z: number) => void) {
  for (let dz = -rz; dz <= rz; dz++) for (let dx = -rx; dx <= rx; dx++) {
    if (innen(x + dx, z + dz)) setze(x + dx, z + dz);
  }
}

class Feld {
  boden: Boden[][];
  objekte: KartenObjekt[] = [];
  // Freihalten für Wege, Orte und die Körperbreite der Raupe. Ein Eintrag sperrt auch für weitere Deko.
  reserviert = new Uint8Array(breite * hoehe);
  schmuck: [Punkt, Schmuck][] = [];

  constructor(grund: Boden) {
    this.boden = Array.from({ length: hoehe }, () => Array<Boden>(breite).fill(grund));
  }

  oval(b: Boden, [x, z]: Punkt, rx: number, rz = rx) {
    um([x, z], rx, rz, (u, v) => {
      if ((u - x) ** 2 * rz ** 2 + (v - z) ** 2 * rx ** 2 <= (rx * rz) ** 2) this.boden[v][u] = b;
    });
  }

  linie(b: Boden, radius: number, ...punkte: Punkt[]) {
    entlang(punkte, (p) => this.oval(b, p, radius));
  }

  vormerken(art: Schmuck, ...punkte: Punkt[]) {
    for (const p of punkte) this.schmuck.push([p, art]);
  }

  // Ein durchgehendes Band aus mindestens 3×3-Feldern, auch auf Brücken. Nebengassen
  // lassen den natürlichen Boden stehen. Nur Wasser und Lava brauchen dort einen Steg.
  raeumen(p: Punkt, rx: number, rz: number, steg: Boden) {
    um(p, rx, rz, (x, z) => {
      this.reserviert[z * breite + x] = 1;
      if (gefahr(this.boden[z][x])) this.boden[z][x] = steg;
    });
  }

  weg(b: Boden, sichtbar: boolean, ...punkte: Punkt[]) {
    entlang(punkte, ([x, z]) => {
      this.raeumen([x, z], 1, 1, b);
      if (sichtbar) this.boden[z][x] = b;
    });
  }

  frei([x, z]: Punkt) {
    return innen(x, z) && !this.reserviert[z * breite + x] && !gefahr(this.boden[z][x]);
  }

  setze(p: Punkt, art: Schmuck) {
    if (!this.frei(p)) return;
    const [cx, cz] = p;
    this.reserviert[cz * breite + cx] = 1;
    if (art === 'busch' || art === 'blume') this.objekte.push({ typ: 'deko', cx, cz, art });
    else if (art === 'stengel' || art === 'sporenpflanze') this.objekte.push({ typ: art, cx, cz });
    else this.objekte.push({ typ: 'felsen', cx, cz, groesse: art });
  }

  karte(): Karte {
    return { an: true, breite, hoehe, boden: this.boden.map((row) => row.map((b) => BODEN_ZEICHEN[b]).join('')), objekte: this.objekte };
  }
}

/** Ein zweiter, kleinerer Blickfang im Vorland. Bei Eisenregen und an der Einschlagstelle
 * liegt der Meteor stattdessen mitten im großen Krater. */
function krater(f: Feld, [x, z]: Punkt, r: number, kern: Boden) {
  f.oval('fels', [x, z], r + 1, r);
  f.oval('moor', [x, z], r, r - 1);
  f.oval(kern, [x, z], r - 1, r - 2);
  f.vormerken('gross', [x - r, z - 1], [x + 1, z - r]);
  f.vormerken('mittel', [x + r, z + 1], [x - 1, z + r]);
}

function raute(f: Feld, b: Boden, [x, z]: Punkt, r: number) {
  um([x, z], r, r, (u, v) => { if (Math.abs(x - u) + Math.abs(z - v) <= r) f.boden[v][u] = b; });
}

/** Lokale Koordinaten um den Fundort. Größe, Öffnungen, Ausläufer und Ausrichtung
 * ändern sich mit der Station, die Silhouette gehört zum Planeten. */
function wahrzeichen(f: Feld, planet: string, nr: number, mitte: Punkt, seite: number) {
  const p = (x: number, z: number): Punkt => [mitte[0] + seite * x, mitte[1] + z];
  const r = 4 + (nr % 3);
  const kreis = (radius: number, i: number, n: number) => p(Math.round(radius * Math.cos(TAU * i / n)), Math.round(radius * Math.sin(TAU * i / n)));
  const kranz = (radius: number, n: number, art: Schmuck) => {
    for (let i = 0; i < n; i++) f.vormerken(art, kreis(radius, i, n));
  };
  switch (planet) {
    case 'moosmond': {
      // Der Leuchtteich wächst vom Einschlagloch zur bewaldeten Insel.
      f.oval('moor', mitte, r + 2, 6);
      f.oval('wasser', mitte, r + 1, 5);
      if (nr === 3 || nr === 5) {
        for (let i = 0; i < 5; i++) f.linie('moor', 1, mitte, kreis(9, i, 5));
      }
      if (nr === 1) krater(f, mitte, 3, 'gras');
      else f.oval('gras', mitte, nr === 4 ? 5 : 3, 3);
      kranz(3, 8, nr === 4 ? 'gross' : 'sporenpflanze');
      kranz(7, 14, nr === 2 ? 'stengel' : 'busch');
      break;
    }
    case 'zuckerfrost': {
      // Gletscherzunge zwischen Schmelzwasser und zähem Sirup.
      f.oval('wasser', mitte, 7, r);
      f.linie('eis', 3, p(-4, -8), p(-3, -3), mitte, p(4, r));
      f.oval('sand', p(-4, 3), 3, 2);
      f.oval(nr === 2 ? 'moor' : 'eis', p(-4, 3), 2, 1);
      if (nr >= 4) f.linie('fels', 1, p(1, -7), p(4, -3), p(9, -1));
      f.vormerken('gross', p(-5, -5), p(-3, -3), p(2, 4), p(5, 6));
      kranz(3, 8, 'stengel');
      break;
    }
    case 'glutklumpen': {
      // Fluss aus dem Kartenrand, dann eine Gabel oder eine ganze Magmakammer.
      const lauf = [p(-9, -16), p(-5, -6), p(-5, -3), p(2, 2), p(2, 6), p(10, 10)];
      f.linie('sand', 2, ...lauf);
      f.linie('gift', 1, ...lauf);
      if (nr >= 2) f.linie('gift', 1, p(-5, -3), p(3, -5), p(6, -2), p(12, -4));
      if (nr >= 5) f.oval('gift', mitte, r + 1, 5);
      f.oval('fels', mitte, 3, 2);
      kranz(nr === 4 ? 4 : 6, 12, 'gross');
      break;
    }
    case 'kristallgarten': {
      // Kristallfächer mit gestaffelten Spitzen und Spiegelbecken.
      f.oval('wasser', p(0, 2), 6, nr === 2 || nr === 6 ? 5 : 3);
      for (let i = -2; i <= 2; i++) {
        const spitze = p(3 * i, Math.abs(i) * 2 - r - 1);
        f.linie('eis', 1, mitte, spitze);
        raute(f, 'eis', spitze, i === 0 ? 2 : 1);
        f.vormerken('stengel', spitze, p(3 * i, Math.abs(i) * 2 - r));
      }
      raute(f, 'eis', mitte, 4);
      kranz(3, 8, 'blume');
      break;
    }
    case 'sturmriese': {
      // Zwei gegenläufige Wolkenarme um ein ruhiges Auge, Station fünf als Sechseck.
      for (const a of [0, 0.5]) {
        const arm = Array.from({ length: 16 }, (_, i) => kreis(3 + i / 3, i + a * 24 + nr * 3, 24));
        f.linie('gras', 2, ...arm);
        f.linie('wasser', 1, ...arm);
        f.vormerken('stengel', arm[0], arm[7], arm[14]);
      }
      f.oval('sand', mitte, 3);
      if (nr === 5) f.linie('fels', 1, ...Array.from({ length: 7 }, (_, i) => kreis(5, i, 6)));
      kranz(nr === 5 ? 5 : 3, 6, 'gross');
      break;
    }
    case 'ewigschein': {
      // Eine gewundene Dämmerungsgrenze trennt Sonnensteppe und Nachtwald.
      for (let z = 0; z < hoehe; z++) {
        const grenze = mitte[0] + Math.round(2 * Math.sin((z + nr) * 0.35));
        for (let x = 0; x < breite; x++) {
          const d = (x - grenze) * seite;
          if (d < -1 && f.boden[z][x] === 'sand') f.boden[z][x] = 'fels';
          if (Math.abs(d) <= 1) f.boden[z][x] = 'gras';
          if (d === 2 && z % 9 < 6) f.boden[z][x] = 'gift';
        }
        if (z % 3 === 0) f.vormerken('sporenpflanze', [grenze - 3 * seite, z]);
      }
      f.oval('eis', mitte, r);
      f.oval('fels', p(-2, 0), r - 1);
      if (nr === 7) krater(f, mitte, 4, 'eis');
      kranz(r, 10, 'blume');
      break;
    }
    case 'eisvii': {
      // Druckrücken mit gezackter Spalte und versetzten Säulen.
      const grat = [p(-8, -10), p(-2, -5), p(-4, -2), p(3, 2), p(1, 6), p(8, 11)];
      if (nr === 2) f.oval('wasser', mitte, 7, 6);
      f.linie('fels', 3, ...grat);
      f.linie('eis', 2, ...grat);
      f.linie('wasser', nr === 5 ? 1 : 0, ...grat);
      for (let i = -3; i <= 3; i++) {
        f.vormerken('gross', p(i - 4, 3 * i), p(i + 4, 3 * i - 1));
        f.vormerken('stengel', p(i - 5, 3 * i), p(i + 5, 3 * i - 1));
      }
      break;
    }
    case 'quasarnarbe': {
      // Diagonale Plasmaspur durch verkohlten Boden, Strahlen vom Einschlag weg.
      f.linie('moor', 3, p(-13, 9), p(13, -9));
      f.linie('gift', 1, p(-13, 9), p(13, -9));
      for (let i = 0; i < r; i++) {
        const spitze = kreis(8, i + 0.5, r);
        f.linie('gift', 0, mitte, spitze);
        f.vormerken('gross', kreis(9, i + 0.5, r));
      }
      raute(f, 'fels', mitte, nr === 8 ? 3 : 4);
      kranz(3, 8, 'stengel');
      break;
    }
    case 'pulsartakt': {
      // Konzentrische Wellen mit einem Steinkreis als Taktgeber.
      for (const radius of [r + 2, r - 1]) {
        f.oval('eis', mitte, radius);
        f.oval('fels', mitte, radius - 1);
      }
      f.linie('sand', 0, p(-10, 0), p(-5, 0), p(-2, -4), p(2, 4), p(5, 0), p(10, 0));
      kranz(r - 1, 8, 'gross');
      kranz(r + 2, 16, nr === 3 ? 'sporenpflanze' : 'stengel');
      break;
    }
    case 'eisenregen': {
      // Einschlagkette mit Schmelzrand, die kleineren Krater ziehen Rostfahnen.
      for (const q of [p(-7, -6), p(6, 5), p(7, -5)]) {
        f.linie('moor', 1, q, [q[0] - 3 * seite, q[1] - r]);
        krater(f, q, 3, 'gift');
      }
      if (nr === 2 || nr === 7) f.linie('gift', 1, p(-12, -6), mitte, p(12, 6));
      krater(f, mitte, r, 'gift');
      f.oval('fels', mitte, 2);
      kranz(r, 12, 'mittel');
      break;
    }
    case 'glaswind': {
      // Windschliff: parallele, nach Lee spitz auslaufende Scherben.
      for (let i = -2; i <= 2; i++) {
        const fuss = p(-7 + Math.abs(i), i * 4 + 2), spitze = p(r + 2 - Math.abs(i), i * 4 - 2);
        f.oval('wasser', fuss, nr === 1 ? 4 : 2, 2);
        f.linie('eis', 1, fuss, p(0, 4 * i));
        f.linie('eis', 0, p(0, 4 * i), spitze);
        f.vormerken('stengel', spitze, p(-3, i * 4 + 1));
        f.vormerken('klein', p(1, i * 4 + 1));
      }
      break;
    }
    case 'methanmond': {
      // Gasblasen verschiedener Größe im Sumpf, dazwischen begehbare Moospolster.
      f.oval('gras', mitte, 8, 7);
      for (let i = 0; i < 6; i++) {
        const q = kreis(5, i + nr / 4, 6), gross = (i + nr) % 2 === 0;
        f.oval('moor', q, gross ? 4 : 3);
        f.oval(gross ? 'wasser' : 'gift', q, gross ? 3 : 1);
        f.vormerken('sporenpflanze', kreis(8, i + nr / 4 + 0.4, 6));
      }
      f.oval('gras', mitte, 3);
      kranz(3, 8, 'busch');
      break;
    }
    case 'diamantschauer': {
      // Facetten im Kohlebett, verzweigte Adern bis über die Kampfplätze hinaus.
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
        const knick = p(dx * r, dz * 3);
        f.linie('eis', 1, mitte, knick, p(dx * 9, dz * 8));
        f.linie('eis', 0, knick, p(dx * 10, dz * 2));
        f.vormerken('stengel', knick, p(dx * 9, dz * 8));
      }
      raute(f, 'moor', mitte, r + 2);
      raute(f, 'eis', mitte, r);
      raute(f, 'fels', mitte, r - 2);
      raute(f, 'eis', mitte, 2);
      kranz(r, 8, 'gross');
      break;
    }
    case 'eisfontaenen': {
      // Die heißen Schlote sind von dunklen Rändern und Schmelzwasser umgeben.
      for (let i = 0; i < 4; i++) {
        const q = kreis(6, i + nr / 6, 4);
        f.linie('fels', 0, q, kreis(10, i + nr / 6 + 0.25, 4));
        f.oval('fels', q, 3);
        f.oval('wasser', q, 2);
        f.oval('gift', q, 0);
        f.vormerken('stengel', [q[0] - 1, q[1] - 2], [q[0] + 1, q[1] - 2]);
      }
      f.oval('eis', mitte, 3);
      kranz(3, 8, 'mittel');
      break;
    }
    case 'sturmzonen': {
      // Zwei wandernde Fronten, mit einem Blitz über dem Durchlass.
      for (const dz of [-r, r]) {
        const front = Array.from({ length: breite }, (_, x): Punkt =>
          [x, mitte[1] + dz + Math.round(2 * Math.sin(x * 0.33 + nr))]);
        f.linie('sand', 2, ...front);
        f.linie(dz > 0 ? 'wasser' : 'fels', 1, ...front);
        for (let x = 2; x < breite; x += 4) f.vormerken('busch', [x, front[x][1] + 2]);
      }
      f.linie('eis', 1, p(4, -8), p(-2, 0), p(2, 0), p(-4, 8));
      f.vormerken('gross', p(-3, -1), p(3, 1));
      break;
    }
  }
}

/** Getrennte Streifen garantieren Abstand, auch wenn Strahlung einen bevorzugten
 * Platz verdrängt. Nur das feste Werksprofil lesen, nie das gerade gespielte Layout. */
function orte(planet: string, rnd: () => number) {
  const zonen = FACTORY_PLANETS.planets[planet].welt.strahlung.zonen;
  function wahl(x1: number, x2: number, z1: number, z2: number): Punkt {
    const n = (x2 - x1 + 1) * (z2 - z1 + 1), start = Math.floor(rnd() * n);
    let bester: Punkt = [x1, z1], abstand = -Infinity;
    for (let i = 0; i < n; i++) {
      const j = (start + i) % n, cx = x1 + j % (x2 - x1 + 1), cz = z1 + Math.floor(j / (x2 - x1 + 1));
      const { x, z } = weltPos({ breite, hoehe }, cx, cz);
      let frei = Infinity;
      for (const q of zonen) frei = Math.min(frei, Math.hypot(q.x - x, q.z - z) - q.r);
      if (frei >= 2) return [cx, cz];
      if (frei > abstand) { bester = [cx, cz]; abstand = frei; }
    }
    return bester;
  }
  const land = wahl(11, 15, 29, 29), mitte = wahl(11, 15, 12, 16), pass = wahl(12, 14, 3, 5);
  const links = [wahl(4, 9, 20, 22), wahl(3, 5, 12, 14), wahl(4, 7, 4, 6)];
  const rechts = [wahl(17, 22, 20, 22), wahl(21, 23, 12, 14), wahl(19, 22, 4, 6)];
  const seite = rnd() < 0.5 ? -1 : 1;
  const bucht: Punkt = [land[0] + 5 * seite, 27], hain: Punkt = [13 - 9 * seite, 27];
  return { land, mitte, pass, links, rechts, seite, bucht, hain };
}

type Orte = ReturnType<typeof orte>;

/** Im Stationskampf erscheinen die ersten Wellen nahe der Landung. Das Motiv der
 * jeweiligen Station beginnt deshalb schon an der Weggabelung im ersten Kamerabild. */
function auftakt(f: Feld, t: Thema, planet: string, nr: number, o: Orte) {
  const p = (x: number, z: number): Punkt => [13 + o.seite * x, 22 + z];
  const wasser = planet === 'glutklumpen' || planet === 'quasarnarbe' || planet === 'eisenregen' ? 'gift' : 'wasser';
  const ader = wasser === 'gift' ? 'gift' : planet === 'moosmond' || planet === 'methanmond' ? 'moor' : 'eis';
  const { hain } = o;
  f.oval(t.fleck, hain, 5, 4);
  f.oval(t.grund, hain, 3, 2);
  switch (t.auftakt[nr - 1]) {
    case 'kueste':
      f.oval(t.weg, p(-9, 6), 7, 5);
      f.oval(wasser, p(-10, 7), 6, 4);
      f.oval(t.grund, p(-5, 8), 3, 2);
      f.linie(wasser, 1, p(-13, 0), p(-9, 3), p(-10, 6));
      f.vormerken('mittel', p(-4, 4), p(-7, 8), p(-7, 3));
      break;
    case 'hain':
      f.oval(t.fleck, p(0, 0), 5, 3);
      for (const x of [-3, 0, 3]) {
        f.vormerken('sporenpflanze', p(x, -1), p(x - 1, 2), p(x - 6, 4));
        f.vormerken('stengel', p(x + 1, 0), p(x - 6, 3));
        f.vormerken('blume', p(x, 1), p(x - 5, 5));
      }
      break;
    case 'krater':
      krater(f, p(0, 0), 3, t.grund);
      f.linie(t.fleck, 1, p(-2, 1), hain, p(-13, 9));
      f.vormerken('mittel', p(1, 2), p(3, 0), p(-4, 3), p(-6, 5));
      break;
    case 'tor':
      f.linie(t.weg, 1, p(0, -4), p(0, 3));
      for (const x of [-2, 2]) {
        for (const z of [-2, 0, 2]) f.vormerken('gross', p(x, z));
        f.vormerken('stengel', p(2 * x, 1), p(2 * x, -1));
      }
      break;
    case 'quellen':
      for (const q of [p(0, 0), p(-6, 3), p(-11, 7)]) {
        f.oval(t.fleck, q, 3, 2);
        f.oval(wasser, q, 2, 1);
        f.vormerken('sporenpflanze', [q[0] - 2, q[1] - 1]);
        f.vormerken('blume', [q[0] + 2, q[1] + 1]);
      }
      break;
    case 'spalte':
      f.linie('fels', 2, p(-12, 9), p(-5, 2), p(2, 0), p(8, -4));
      f.linie(wasser, 1, p(-12, 9), p(-5, 2), p(2, 0), p(8, -4));
      f.vormerken('gross', p(-2, -1), p(2, 2), p(-5, 5));
      break;
    case 'adern':
      for (const dx of [-1, 1]) {
        f.linie(ader, 1, p(0, -4), p(0, 0), p(5 * dx, 3));
        f.linie(ader, 0, p(0, 0), p(3 * dx, -3), p(9 * dx, -4));
        f.vormerken('stengel', p(2 * dx, 0), p(4 * dx, 1));
      }
      break;
    case 'wellen':
      for (const z of [-1, 2, 5]) f.linie(t.fleck, 1, p(-13, z + 2), p(-4, z), p(2, z + 1), p(11, z - 2));
      f.vormerken('stengel', p(-2, -1), p(0, 0), p(2, 1));
      break;
    case 'grat':
      f.linie('fels', 2, p(-11, 7), p(0, 0), p(8, -3));
      for (let i = -5; i <= 3; i++) {
        f.vormerken('gross', p(i * 2, -i));
        f.vormerken('klein', p(i * 2 + 1, -i + 1));
      }
      break;
    case 'wirbel':
      f.linie(t.fleck, 2, p(-12, 6), p(-5, 1), p(1, -1), p(3, 1), p(1, 3), p(-1, 2));
      f.linie(wasser, 1, p(-12, 6), p(-5, 1), p(1, -1));
      f.vormerken('stengel', p(-2, 2), p(0, 1), p(2, 0));
      break;
    default: // Ring und zusätzliche GM-Stationen
      f.oval(t.fleck, p(0, 0), 4, 3);
      f.oval(t.grund, p(0, 0), 2);
      f.vormerken('gross', p(-3, 0), p(-2, 2), p(2, 2), p(3, 0), p(2, -2), p(-2, -2));
  }
  // Die großen Pflanzen sind je nach Welt z. B. Zuckerwatte, Glutlotus oder Sturmbaum.
  for (const x of [-5, 5]) {
    f.vormerken('sporenpflanze', p(x, 3), p(x, -13));
    f.vormerken('stengel', p(x + 1, 3), p(x - 1, -13));
  }
}

function vorland(f: Feld, t: Thema, planet: string, nr: number, o: Orte, rnd: () => number) {
  // Zusammenhängende Säume statt einzelner, über die ganze Karte verstreuter Farbpunkte.
  for (let z = 0; z < hoehe; z += 6) {
    for (const x of [0, breite - 1]) {
      const richtung = x === 0 ? 1 : -1;
      const u = x + richtung * Math.floor(rnd() * 6), v = z + Math.floor(rnd() * 5);
      const nass = planet === 'methanmond';
      f.oval(t.fleck, [u, v], (nass ? 4 : 2) + Math.floor(rnd() * 4), (nass ? 3 : 1) + Math.floor(rnd() * 3));
      f.oval(t.fleck, [u + 2 * richtung, v - 1], 2, 1);
    }
  }
  auftakt(f, t, planet, nr, o);
  f.oval(t.fleck, o.pass, 4, 3);
  f.oval(t.weg, o.pass, 2, 1);
  f.vormerken('gross', [o.pass[0] - 2, o.pass[1] - 2], [o.pass[0] + 2, o.pass[1] - 2]);
  if (nr % 2 === 0) krater(f, o.bucht, 3, t.grund);
  else {
    f.oval(t.fleck, o.bucht, 4, 3);
    f.oval(t.grund, o.bucht, 2);
  }
  f.vormerken('mittel', [o.bucht[0] + 2, 26], [o.bucht[0] - 2, 28]);
}

function wege(f: Feld, t: Thema, nr: number, o: Orte, boss: boolean) {
  const { land, mitte, pass, links, rechts, bucht, hain, seite } = o;
  const w = t.weg, gabel: Punkt = [land[0], 25];
  f.oval(w, land, 3, 2);
  f.raeumen(land, boss ? 4 : 3, 3, w);
  f.weg(w, true, land, gabel);
  // Beide Talwege bleiben offen. Mal trägt der linke, mal der rechte die sichtbare Spur.
  for (const hang of [links, rechts]) {
    const [nah, tal, fern] = hang, aussen = hang === links ? -1 : 1;
    const kurve = 1 + nr % 3;
    f.weg(w, true, gabel, nah);
    f.weg(w, aussen === seite, nah, [tal[0] - aussen * kurve, 17], tal);
    f.weg(w, aussen !== seite, tal, [fern[0] + aussen * 2, 9], fern);
    f.weg(w, true, fern, pass);
    for (const p of hang) f.raeumen(p, 2, 2, w);
  }
  // Abkürzung zum Wahrzeichen, je nach Station quer, längs oder schräg.
  const querungen: [Punkt, Punkt][] = [[links[1], rechts[1]], [gabel, pass], [links[0], rechts[2]], [rechts[0], links[2]]];
  const [von, nach] = querungen[nr % querungen.length];
  f.weg(w, false, von, mitte, nach);
  f.weg(w, false, (seite < 0 ? links : rechts)[0], bucht, land);
  if (boss) f.weg(w, false, (seite > 0 ? links : rechts)[0], hain, land);
  for (const p of [mitte, pass, bucht]) f.raeumen(p, 1, 1, w);
}

function gruppen(f: Feld, o: Orte, cfg: StationConfig | null) {
  // stufe ist zugleich der Abschnitt im Kartenlauf. Stationswellen haben eigene Level.
  for (let i = 0; i < 3; i++) {
    const welle = cfg?.wellenInhalte?.[i] ?? cfg;
    const gegner = welle?.gegner ?? [];
    const fest = gegner.some((g) => (g.anzahl ?? 0) > 0);
    const aktiv = gegner.filter((g) => fest ? (g.anzahl ?? 0) > 0 : g.anteil > 0);
    const arten = [...new Set(aktiv.map((g) => GEGNER_TYPEN[g.typ].sp))];
    if (!arten.length) arten.push('zwick', 'falter');
    for (const [j, hang] of [o.links, o.rechts].entries()) {
      const start = i + (arten.length > 2 ? 2 : 1) * j;
      const paar = Array.from({ length: Math.min(2, arten.length) }, (_, k) => arten[(start + k) % arten.length]);
      const anzahl = Math.max(1, Math.min(4, (welle?.anzahl ?? 4) - 1 + j));
      f.objekte.push({ typ: 'spawn', ...bei(hang[i]), arten: paar, anzahl, stufe: i + 1 });
    }
  }
}

function fundorte(f: Feld, t: Thema, planet: string, nr: number, o: Orte, cfg: StationConfig | null) {
  const { mitte, pass, bucht, hain } = o;
  const einschlag = planet === 'eisenregen' || (planet === 'moosmond' && nr === 1);
  const meteor = einschlag ? mitte : nr % 2 === 0 ? bucht : pass;
  const [a, b] = t.artefakte;
  const erlaubt = (id: ArtefactId) => !cfg || (cfg.artefakte.includes(id) && cfg.drop[id] > 0);
  const gestein = erlaubt(a) ? a : b;
  f.objekte.push({ typ: 'meteor', ...bei(meteor), artefakt: gestein });
  function fund(p: Punkt, id: string, [aussehen, belohnung, text]: Fund, artefakt: ArtefactId) {
    const menge = belohnung === 'heilung' ? 16 : belohnung === 'erfahrung' ? 10 : 2;
    f.objekte.push({ typ: 'geheimnis', ...bei(p), id, aussehen, sichtbarkeit: id === 'herz' ? 'sichtbar' : 'halb',
      text, belohnung, menge, artefakt });
  }
  fund(einschlag ? pass : mitte, 'herz', t.herz, b);
  fund(meteor === bucht ? pass : bucht, 'spur', t.spur, a);
  if (cfg?.typ === 'boss') {
    // Ein Geheimnis würfelt nicht auf die Dropchance. Nur garantierte Funde vergeben.
    const schatz = erlaubt(b) && cfg.drop[b] === 100 && b !== gestein;
    f.objekte.push({ typ: 'geheimnis', ...bei(hain), id: 'schatz', aussehen: 'truhe', sichtbarkeit: 'halb',
      text: 'Das Siegel des Wächters bricht auf.', belohnung: schatz ? 'artefakt' : 'kristalle', menge: schatz ? 1 : 3, artefakt: b });
  } else if ((planet === 'moosmond' && nr !== 1) || planet === 'methanmond') {
    // Die Raupe belegt in layout.ts vier Kollisionskreise quer zur Laufrichtung.
    f.raeumen(hain, 3, 1, t.grund);
    f.objekte.push({ typ: 'raupe', ...bei(hain) });
  }
}

/** Kleine Gruppen mit unterschiedlich großen Steinen und Unterwuchs, bevorzugt auf
 * dem Saum des Bioms. Pro Teilfläche höchstens eine Gruppe, keine durchgehenden Mauern. */
function ausschmuecken(f: Feld, t: Thema, rnd: () => number) {
  for (const [p, art] of f.schmuck) f.setze(p, art);
  const pflanze = () => t.flora[Math.floor(rnd() * t.flora.length)];
  for (let z = 1; z < hoehe - 1; z += 6) for (let x = 1; x < breite - 1; x += 5) {
    let ort: Punkt | undefined, beste = -1;
    for (let i = 0; i < 9; i++) {
      const p: Punkt = [x + Math.floor(rnd() * 5), z + Math.floor(rnd() * 6)];
      if (!f.frei(p)) continue;
      const wert = rnd() + (f.boden[p[1]][p[0]] === t.fleck ? 0.4 : 0);
      if (wert > beste) { beste = wert; ort = p; }
    }
    if (!ort) continue;
    const [u, v] = ort, stein = rnd() < t.fels, dx = rnd() < 0.5 ? -1 : 1, dz = rnd() < 0.5 ? -1 : 1;
    f.setze(ort, stein ? (rnd() < 0.5 ? 'gross' : 'mittel') : pflanze());
    f.setze([u + dx, v + dz], stein ? 'klein' : 'blume');
    f.setze([u - dx, v], rnd() < t.fels ? 'mittel' : 'busch');
    f.setze([u + 2 * dx, v - dz], rnd() < 0.4 ? 'klein' : pflanze());
  }
}

/** Zwei Laufspuren beginnen am Rand der ersten Welle. Landung und Mittelweg bleiben frei.
 * Fallen sind passierbar. Ihre Plätze ändern die Zufallsfolge der Landschaft nicht. */
function interaktiveFelder(f: Feld, o: Orte, nr: number) {
  const [lx, lz] = o.land, gabel: Punkt = [lx, 25];
  const schnell = nr % 2 ? o.seite : -o.seite;
  for (const d of [-1, 1]) {
    const [nah, tal] = d < 0 ? o.links : o.rechts;
    const boden = d === schnell ? 'schnell' : 'zaeh';
    for (let z = gabel[1]; z <= lz - 2; z++) f.boden[z][lx + d] = boden;
    entlang([gabel, nah], ([x, z]) => {
      if (x !== lx && Math.max(Math.abs(x - nah[0]), Math.abs(z - nah[1])) >= 2) f.boden[z][x] = boden;
    });

    const typ = d === o.seite ? 'fangpflanze' : 'strahlstein';
    // Die beiden Plätze am Weg wurden in wege() freigehalten.
    if (typ === 'fangpflanze' && nr % 4 !== 0) f.objekte.push({ typ, cx: lx + 2 * schnell, cz: lz - 2 });
    else if (typ === 'strahlstein' && nr % 2 === 0) f.objekte.push({ typ, ...bei(gabel) });
    else {
      const ziel: Punkt = [tal[0] - d * 2, tal[1] + 4];
      let ort: Punkt | undefined, distanz = Infinity;
      um(ziel, 5, 5, (x, z) => {
        const r = (x - ziel[0]) ** 2 + (z - ziel[1]) ** 2;
        if (r < distanz && f.frei([x, z])) { ort = [x, z]; distanz = r; }
      });
      if (ort) f.objekte.push({ typ, ...bei(ort) });
    }
  }
}

/** Nur der stabile Schlüssel bestimmt den Grundriss. GM-Werte ändern die Besetzung. */
export function standardStationKarte(planetId: string, stationId: string): Karte {
  const planet = Object.hasOwn(THEMEN, planetId) ? planetId : 'moosmond';
  const t = THEMEN[planet], rnd = zufall(`${planetId}:${stationId}`);
  const nr = Number(stationId.match(/-(\d{1,8})$/)?.[1]) || 1;
  const cfg = stationKonfigById(stationId);
  const f = new Feld(t.grund), o = orte(planet, rnd);
  vorland(f, t, planet, nr, o, rnd);
  wahrzeichen(f, planet, nr, o.mitte, o.seite);
  wege(f, t, nr, o, cfg?.typ === 'boss');
  f.objekte.push({ typ: 'landeplatz', ...bei(o.land) });
  gruppen(f, o, cfg);
  fundorte(f, t, planet, nr, o, cfg);
  ausschmuecken(f, t, rnd);
  interaktiveFelder(f, o, nr);
  return f.karte();
}

/** Artenliste einer Karte (für Prüfungen) */
export const kartenArten = (k: Karte): Species[] => [...new Set(k.objekte.filter((o): o is Spawn => o.typ === 'spawn').flatMap((s) => s.arten))];
export { BASE_SPECIES };
