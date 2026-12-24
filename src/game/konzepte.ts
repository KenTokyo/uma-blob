/** Kreaturen-Konzepte zu Lowkeys Namensliste (src/game/namen.ts, `konzept`): was ein Name einmal werden soll, bevor er gebaut wird.
 * Die GM-Seite „Namensliste“ (src/ui/gmnamen.ts) zeigt ein Konzept als Konzeptkarte mit Skizze; der Text steht ausführlich in
 * docs/aufgaben/kreaturen/<id>.md. Noch nichts davon spielt mit: es sind Vorschläge für Lowkey.
 *
 * Die sechs Eigenschaften nennen Teile beim Namen. Gibt es in der Alien-Werkstatt (src/game/aliens.ts, `MODS`) schon ein Teil mit diesem Namen,
 * zeigt die Karte „schon in der Werkstatt“ und seinen echten Text (die Seite sucht beim Zeichnen, hier steht nur der Vorschlag). */
import type { SlotId } from './aliens.ts';

/** die Farben der Skizze (src/ui/gmnamen.ts `gwobblerSkizze`) */
export interface SkizzenFarben {
  /** Gallert außen, innen heller, der Kern, die Augen, das Maul innen */
  body: string; light: string; core: string; eye: string; mouth: string;
  /** etwas Besonderes im Kern: Kiesel (Standard), Steine, Giftblase, Krone */
  extra?: 'kiesel' | 'steine' | 'gift' | 'krone';
}
export interface KonzeptWerte { hp: number; dmg: number; speed: number; range: number; cd: number; r: number; xp: number }
export interface KonzeptBewegung { name: 'Idle' | 'Gehen' | 'Angriff' | 'Spezial' | 'Treffer' | 'Tod'; text: string }
export interface KonzeptTeil { slot: SlotId; name: string; text: string; /** wer das Teil gerade baut, wenn nicht dieses Konzept */ von?: string }
export interface KonzeptVariante { name: string; text: string; farben: SkizzenFarben }

export interface Konzept {
  id: string;
  name: string;
  /** die Gattung, wie beim Nippelzwicker („Scharfblicker“) */
  typ: string;
  klang: string;
  /** ein Satz: wer er ist */
  kurz: string;
  silhouette: string;
  farben: readonly { name: string; hex: string }[];
  merkmale: readonly string[];
  bewegungen: readonly KonzeptBewegung[];
  rolle: string;
  /** der Zahlen-Vorschlag (dieselben Felder wie `SpeciesDef` in data.ts) */
  werte: KonzeptWerte;
  werteWarum: readonly string[];
  beute: string;
  spezial: { name: string; text: string; zahlen: string };
  teile: readonly KonzeptTeil[];
  varianten: readonly KonzeptVariante[];
  gebiete: string;
  klaenge: string;
  skizze: SkizzenFarben;
}

const GW: SkizzenFarben = { body: '#b07cff', light: '#ead4ff', core: '#4a1f6e', eye: '#e4ff7a', mouth: '#ff7ab8', extra: 'kiesel' };

export const KONZEPTE: Readonly<Record<string, Konzept>> = {
  gwobbler: {
    id: 'gwobbler',
    name: 'Gwobbler',
    typ: 'Wabbelbrocken',
    klang: 'schwabbelig, unbeholfen',
    kurz: 'Ein großer, halb durchsichtiger Wackelpudding auf einer Schleimsohle. Langsam, tollpatschig und kaum totzukriegen: er schluckt Treffer, bremst dich aus und schützt so die Schützen hinter sich.',
    silhouette: 'Breit unten, schmal oben: ein umgedrehter Tropfen, der im Stehen etwas zusammensackt. Oben eine kleine Kuppe, die bei jeder Bewegung nachwippt. Zwei Augen auf kurzen Stielen ragen schief heraus, die Ärmchen sind viel zu klein für den Körper.',
    farben: [
      { name: 'Gallert (traubenlila, halb durchsichtig)', hex: '#b07cff' },
      { name: 'Innen und Glanz', hex: '#ead4ff' },
      { name: 'Kern (Pflaume)', hex: '#4a1f6e' },
      { name: 'Augen (gelbgrün)', hex: '#e4ff7a' },
      { name: 'Maul innen', hex: '#ff7ab8' },
    ],
    merkmale: [
      'Gallertleib zum Durchschauen: im Innern schwebt ein dunkler, runder Kern (sein Herz) und ein paar verschluckte Dinge – Kiesel, Pilzstücke, eine Luftblase.',
      'Zwei ungleiche Glubschaugen auf Stielchen: das linke ist größer, er schielt ein wenig. Die Stiele pendeln versetzt nach.',
      'Breites, schiefes Maul mit einem Glibberfaden, der beim Reden und Schmatzen hängen bleibt.',
      'Stummelärmchen mit Patschhändchen ohne Finger – zu klein, um etwas richtig zu greifen.',
      'Kein Fuß: eine breite Schleimsohle mit drei, vier Tropfenzehen. Wo er war, glänzt kurz eine Spur.',
      'Auf dem Rücken drei Blubberblasen, die ab und zu aufsteigen und platzen.',
    ],
    bewegungen: [
      { name: 'Idle', text: 'Wabbelt ständig nach: drückt sich etwas zusammen, streckt sich, die Kuppe wippt hinterher. Die Augenstiele pendeln gegeneinander, ab und zu blubbert eine Rückenblase und platzt mit einem Schmatzen.' },
      { name: 'Gehen', text: 'Kein Laufen, sondern Plopp-Schieben: flach und breit zusammenziehen, nach vorn lang dehnen, den Rest nachziehen. Jeder Schritt ein kleiner Hüpfer mit Nachwackeln; manchmal kippt er nach vorn und fängt sich mit den Ärmchen.' },
      { name: 'Angriff', text: 'Bauchplatscher: lehnt sich weit zurück (streckt sich hoch), kippt dann mit dem ganzen Leib auf das Ziel. Eine Wackelwelle läuft durch den Körper, kleine Gallertspritzer fliegen.' },
      { name: 'Spezial', text: 'Wabbelwelle: zieht sich zu einem festen Ball zusammen (deutlich sichtbar, zittert), hüpft hoch und landet platschend. Ein Glibberring läuft über den Boden nach außen.' },
      { name: 'Treffer', text: 'Der Treffer versinkt: an der Trefferseite eine tiefe Delle, die nachschwingt, die Augen drehen sich kurz im Kreis. Ein harter Treffer spritzt einen Klecks ab.' },
      { name: 'Tod', text: 'Zerläuft zu einer Pfütze, die Augen sinken ein. Der Kern ploppt heraus und kullert ein Stück; zuletzt steigt eine Blase auf und platzt.' },
    ],
    rolle: 'Wabbel-Tank und Bremser: ein langsamer, zäher Nahkämpfer, der wenig Schaden macht, aber viel aushält und dich ausbremst. Allein harmlos und fast komisch – in einer Gruppe stellt er sich vor Trisdy und Gweep, und du musst um ihn herum oder ihn mit Gift und Fernschüssen weichkochen. Er ist unbeholfen: lange Pausen zwischen den Angriffen, und sein Ausholen ist gut zu sehen.',
    werte: { hp: 52, dmg: 6, speed: 1.35, range: 0.6, cd: 2.6, r: 0.72, xp: 14 },
    werteWarum: [
      'Leben 52: zwischen Gribber (32) und Peckmo (68) – zäh, aber kein zweiter Panzer.',
      'Schaden 6 alle 2,6 s ≈ 2,3 Schaden pro Sekunde: so wenig wie Gribber, weniger als Kebo und Peckmo. Er soll aufhalten, nicht töten.',
      'Tempo 1,35: fast so langsam wie Peckmo (1,25), langsamer als Gribber (1,55).',
      'Reichweite 0,6: der Bauchplatscher reicht etwas weiter als ein Biss, aber nicht wie Gribbers Arme.',
      'Größe 0,72: groß und rund, gut zu treffen. Erfahrung 14, etwas unter Peckmo.',
    ],
    beute: 'Vorerst Tackle (Wucht, passt zum Bauchplatscher). Später vielleicht ein eigenes Teil „Glibberhülle“ für den Blob.',
    spezial: {
      name: 'Wabbelwelle',
      text: 'Bist du nah, zieht er sich zum Ball zusammen (0,6 s Ausholen, gut zu sehen) und landet platschend. Ein Glibberring läuft nach außen: wer drin steht, nimmt Schaden, wird langsamer und ein Stück weggeschoben. Wer das Ausholen sieht und Abstand nimmt, entgeht ihr.',
      zahlen: 'Ring 2,2 groß · 4 Schaden · 2 s lang 35 % langsamer · leichter Rückstoß · höchstens alle 9 s',
    },
    teile: [
      { slot: 'kopf', name: 'Wackelaugen', text: 'Glubschaugen auf Stielchen, er schielt: wird erst spät wach (25 % kürzere Sicht), lässt sich dafür nicht blenden oder verwirren.' },
      { slot: 'koerper', name: 'Schwabbelleib', text: 'Gallertleib: Treffer schieben ihn kaum, und 3 Treffer prallen halb ab (alle 4 s wächst ein Polster nach). Steht so schon in der Werkstatt (Pate: Gwobbler).' },
      { slot: 'hand', name: 'Patschhändchen', text: 'Stummelärmchen mit Klebeglibber: ein Treffer bringt dich aus dem Takt – deine Teile laden 0,5 s langsamer nach.' },
      { slot: 'ruecken', name: 'Blubberblasen', text: 'Bei jedem dritten Treffer auf ihn platzt eine Rückenblase: ein Glibberklecks am Boden, der dich 2 s bremst, wenn du hineintrittst.' },
      { slot: 'fuesse', name: 'Schleimsohle', text: 'Kriecht statt zu laufen: 15 % langsamer, hinterlässt eine Schleimspur (2 s, bremst dich um 25 %) und rutscht nie weg.' },
      { slot: 'spezial', name: 'Wabbelwelle', text: 'Der Glibberring nach dem Ball-Sprung: 4 Schaden, 2 s langsamer, leichter Rückstoß, höchstens alle 9 s.' },
    ],
    varianten: [
      { name: 'Brocken-Gwobbler', text: 'Hat Steine verschluckt (grau-ocker): 40 % mehr Leben, 15 % langsamer, sein Bauchplatscher stößt dich weiter weg.', farben: { body: '#b79a72', light: '#efe0c4', core: '#5a4632', eye: '#ffe27a', mouth: '#ff8a6a', extra: 'steine' } },
      { name: 'Gift-Gwobbler', text: 'Giftgrüner Glibber, die Blasen leuchten: Schleimspur und Wabbelwelle vergiften dich 3 s lang.', farben: { body: '#8fdc3a', light: '#e2ffb0', core: '#2e5a12', eye: '#ffef5a', mouth: '#c84aff', extra: 'gift' } },
      { name: 'Königs-Gwobbler', text: 'Elite in Bernstein-Gold, im Kern schwebt eine Krone: größer, 60 % mehr Leben und beim Tod zerfällt er in zwei Mini-Gwobbler.', farben: { body: '#f0b030', light: '#fff0b0', core: '#7a3a08', eye: '#ffffff', mouth: '#ff5a7a', extra: 'krone' } },
    ],
    gebiete: 'Farben je Gebiet wie beim Gribber: Pilzfeld traubenlila (Standard), Sumpf moosgrün-trüb, Kristall eisblau und klar, Salzsteppe milchig-weiß, Thermal orangerot wie Lava-Gelee.',
    klaenge: 'Schmatzen beim Gehen, ein dumpfes „gwob“ beim Landen, Blubbern im Stehen – aus den vorhandenen Klängen (weiche, tiefe Töne), nichts Neues nötig.',
    skizze: GW,
  },
};

export const konzept = (id: string | undefined): Konzept | undefined => (id ? KONZEPTE[id] : undefined);
