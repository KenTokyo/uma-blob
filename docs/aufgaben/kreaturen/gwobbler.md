# Gwobbler – Kreaturen-Konzept (Platz #1 auf Lowkeys Namensliste)

**Klang:** schwabbelig, unbeholfen · **Typ:** Wabbelbrocken · **Stand:** erstes Konzept, noch nicht im Spiel (wartet auf Lowkeys Ja)

Im Spiel zu sehen: GM-Bereich → Kachel **„Namensliste“** → Platz **#1 Gwobbler** antippen. Dort steht diese Karte mit einer gezeichneten Skizze. Ein Tipp auf eine Variante färbt die Skizze um, ein Tipp auf die Skizze lässt ihn wackeln.
Daten: `src/game/konzepte.ts` (das Konzept), `src/game/namen.ts` (die Namensliste).

> Ein großer, halb durchsichtiger Wackelpudding auf einer Schleimsohle. Langsam, tollpatschig und kaum totzukriegen: Er schluckt Treffer, bremst dich aus und schützt so die Schützen hinter sich.

## Aussehen

**Silhouette:** Breit unten, schmal oben: ein umgedrehter Tropfen, der im Stehen etwas zusammensackt. Oben eine kleine Kuppe, die bei jeder Bewegung nachwippt. Zwei Augen auf kurzen Stielen ragen schief heraus, die Ärmchen sind viel zu klein für den Körper.

**Farben:**

| Teil | Farbe |
|---|---|
| Gallert (traubenlila, halb durchsichtig) | `#b07cff` |
| Innen und Glanz | `#ead4ff` |
| Kern (Pflaume) | `#4a1f6e` |
| Augen (gelbgrün) | `#e4ff7a` |
| Maul innen | `#ff7ab8` |

Traubenlila ist bei den Arten im Spiel noch frei: Kebo ist ocker, Fwuop pink, Peckmo mint, Trisdy limettengrün, Gweep türkis und Gribber rot.

**Besondere Merkmale:**
- **Gallertleib zum Durchschauen:** Im Innern schwebt ein dunkler, runder Kern (sein Herz) und ein paar verschluckte Dinge: Kiesel, Pilzstücke, eine Luftblase.
- **Zwei ungleiche Glubschaugen auf Stielchen:** Das linke ist größer, er schielt ein wenig. Die Stiele pendeln versetzt nach.
- **Breites, schiefes Maul** mit einem Glibberfaden, der beim Schmatzen hängen bleibt.
- **Stummelärmchen** mit Patschhändchen ohne Finger, zu klein, um etwas richtig zu greifen.
- **Kein Fuß:** Er hat eine breite Schleimsohle mit drei, vier Tropfenzehen. Wo er war, glänzt kurz eine Spur.
- **Drei Blubberblasen auf dem Rücken**, die ab und zu aufsteigen und platzen.

## Bewegungen

| Bewegung | Was man sieht |
|---|---|
| **Idle** | Er wabbelt ständig nach: drückt sich etwas zusammen, streckt sich, und die Kuppe wippt hinterher. Die Augenstiele pendeln gegeneinander. Ab und zu blubbert eine Rückenblase und platzt mit einem Schmatzen. |
| **Gehen** | Er läuft nicht, er schiebt sich mit „Plopp“ voran: flach und breit zusammenziehen, nach vorn lang dehnen, den Rest nachziehen. Jeder Schritt ist ein kleiner Hüpfer mit Nachwackeln. Manchmal kippt er nach vorn und fängt sich mit den Ärmchen. |
| **Angriff** | **Bauchplatscher:** Er lehnt sich weit zurück (streckt sich hoch) und kippt dann mit dem ganzen Leib auf das Ziel. Eine Wackelwelle läuft durch den Körper, kleine Gallertspritzer fliegen. |
| **Spezial** | **Wabbelwelle:** Er zieht sich zu einem festen Ball zusammen (deutlich sichtbar, er zittert), hüpft hoch und landet platschend. Ein Glibberring läuft über den Boden nach außen. |
| **Treffer** | Der Treffer versinkt: An der Trefferseite entsteht eine tiefe Delle, die nachschwingt, und die Augen drehen sich kurz im Kreis. Ein harter Treffer spritzt einen Klecks ab. |
| **Tod** | Er zerläuft zu einer Pfütze, die Augen sinken ein. Der Kern ploppt heraus und kullert ein Stück. Zuletzt steigt eine Blase auf und platzt. |

## Kampfrolle

**Wabbel-Tank und Bremser.** Er ist ein langsamer, zäher Nahkämpfer, der wenig Schaden macht, aber viel aushält und dich ausbremst.
- **Allein** ist er harmlos und fast komisch.
- **In einer Gruppe** stellt er sich vor Trisdy und Gweep. Dann musst du um ihn herum oder ihn mit Gift und Fernschüssen weichkochen.
- **Unbeholfen:** Zwischen seinen Angriffen liegen lange Pausen, und sein Ausholen ist gut zu sehen. Wer aufpasst, weicht aus.

### Zahlen-Vorschlag (im Vergleich zu den Arten in `src/game/data.ts`)

| Wert | **Gwobbler** | Kebo (zwick) | Fwuop (falter) | Peckmo (panzer) | Trisdy (spucker) | Gweep (heiler) | Gribber (nippel) |
|---|---|---|---|---|---|---|---|
| Leben `hp` | **52** | 30 | 22 | 68 | 24 | 30 | 32 |
| Schaden `dmg` | **6** | 5 | 4 | 8 | 5 | 2 | 5 |
| Tempo `speed` | **1,35** | 2,1 | 3,0 | 1,25 | 1,7 | 1,6 | 1,55 |
| Reichweite `range` | **0,6** | 0,45 | 0,55 | 0,4 | 5,2 | 4,6 | 1,5 |
| Angriffspause `cd` | **2,6 s** | 1,5 | 1,7 | 2,2 | 2,4 | 3,0 | 2,2 |
| Größe `r` | **0,72** | 0,55 | 0,5 | 0,78 | 0,52 | 0,5 | 0,6 |
| Erfahrung `xp` | **14** | 10 | 10 | 16 | 12 | 13 | 15 |

Warum so:
- **Leben 52:** zwischen Gribber (32) und Peckmo (68). Zäh, aber kein zweiter Panzer.
- **Schaden 6 alle 2,6 s:** ≈ 2,3 Schaden pro Sekunde. Das ist so wenig wie beim Gribber und weniger als bei Kebo und Peckmo. Er soll aufhalten, nicht töten.
- **Tempo 1,35:** fast so langsam wie Peckmo (1,25), langsamer als Gribber (1,55).
- **Reichweite 0,6:** Der Bauchplatscher reicht etwas weiter als ein Biss, aber nicht so weit wie Gribbers Arme.
- **Größe 0,72:** groß und rund, also gut zu treffen. **Erfahrung 14:** etwas unter Peckmo.

Als Eintrag in `BASE_SPECIES` sähe das so aus:
`gwobbler: { name: 'Gwobbler', hp: 52, dmg: 6, speed: 1.35, r: 0.72, xp: 14, cd: 2.6, range: 0.6, gives: 'tackle', colour: '#b07cff', mods: ['wackelaugen', 'schwabbel', 'patschhaendchen', 'blubberblasen', 'schleimsohle', 'wabbelwelle'] }`

**Beute:** Vorerst gibt er **Tackle** (Wucht, passt zum Bauchplatscher). Später vielleicht ein eigenes Teil „Glibberhülle“ für den Blob.

## Spezialfähigkeit: Wabbelwelle

Bist du nah, zieht er sich zum Ball zusammen (0,6 s Ausholen, gut zu sehen) und landet platschend. Ein Glibberring läuft nach außen: Wer drin steht, nimmt Schaden, wird langsamer und ein Stück weggeschoben. Wer das Ausholen sieht und Abstand nimmt, entgeht ihr.

**Zahlen:** Ring 2,2 groß · 4 Schaden · 2 s lang 35 % langsamer · leichter Rückstoß · höchstens alle 9 s.

## Sechs Eigenschaften (Teile-Vorschläge für die Alien-Werkstatt)

Wie beim Gribber sind seine Merkmale seine Werks-Plätze. In der Werkstatt lassen sie sich abwählen, tauschen und auch anderen Aliens anlegen.

| Platz | Teil | Wirkung (Vorschlag) |
|---|---|---|
| **Kopf** | **Wackelaugen** | Glubschaugen auf Stielchen, er schielt: Er wird erst spät wach (25 % kürzere Sicht), lässt sich dafür aber nicht blenden oder verwirren. |
| **Körper** | **Schwabbelleib** | Gallertleib: Treffer schieben ihn kaum, und 3 Treffer prallen halb ab (alle 4 s wächst ein Polster nach). *Steht schon in der Werkstatt* (`src/game/aliens.ts`, id `schwabbel`, Pate: Gwobbler), ein anderer Bauer hat es gebaut. |
| **Hand** | **Patschhändchen** | Stummelärmchen mit Klebeglibber: Ein Treffer bringt dich aus dem Takt, deine Teile laden 0,5 s langsamer nach. |
| **Rücken** | **Blubberblasen** | Bei jedem dritten Treffer auf ihn platzt eine Rückenblase. Sie hinterlässt einen Glibberklecks am Boden, der dich 2 s bremst, wenn du hineintrittst. |
| **Füße** | **Schleimsohle** | Er kriecht statt zu laufen: 15 % langsamer, hinterlässt eine Schleimspur (2 s, bremst dich um 25 %) und rutscht nie weg. |
| **Spezial** | **Wabbelwelle** | Der Glibberring nach dem Ball-Sprung: 4 Schaden, 2 s langsamer, leichter Rückstoß, höchstens alle 9 s. |

Stand beim Schreiben: **Schwabbelleib** steht schon in `MODS` (`src/game/aliens.ts`, mit `pate: 'Gwobbler'`). Die übrigen fünf sind noch Vorschläge. Die Karte im Spiel sucht die Namen bei jedem Öffnen neu und zeigt „in der Werkstatt“, sobald eins da ist. In der Namensliste steht außerdem bei jedem Namen, für welche Werkstatt-Mutation er Pate ist.

## Varianten

1. **Brocken-Gwobbler:** Er hat Steine verschluckt (grau-ocker, `#b79a72`, im Kern liegen Steine): 40 % mehr Leben, 15 % langsamer, sein Bauchplatscher stößt dich weiter weg.
2. **Gift-Gwobbler:** giftgrüner Glibber (`#8fdc3a`), die Blasen leuchten. Schleimspur und Wabbelwelle vergiften dich 3 s lang.
3. **Königs-Gwobbler (Elite):** Bernstein-Gold (`#f0b030`), im Kern schwebt eine Krone. Er ist größer, hat 60 % mehr Leben und zerfällt beim Tod in zwei Mini-Gwobbler.

**Farben je Gebiet** (wie beim Gribber): Pilzfeld traubenlila (Standard), Sumpf moosgrün-trüb, Kristall eisblau und klar, Salzsteppe milchig-weiß, Thermal orangerot wie Lava-Gelee.

**Klänge:** Schmatzen beim Gehen, ein dumpfes „gwob“ beim Landen, Blubbern im Stehen. Das geht mit den vorhandenen Klängen (weiche, tiefe Töne), nichts Neues nötig.

## Wenn Lowkey Ja sagt: Bauplan (wie beim Gribber in Gespräch 4)

1. Neue Art `gwobbler` in `src/game/data.ts` mit den Zahlen oben, ein eigener 3D-Körper in `src/creatures/` (Gallert mit durchscheinendem Kern, Squash-and-Stretch statt Beinen), Bild in `src/ui/icons.ts`.
2. Die sechs Teile in `MODS` (`src/game/aliens.ts`) und ihre Wirkung in `src/game/sim.ts`, 3D-Teile in `src/creatures/modparts.ts`.
3. Varianten und Gebietsfarben in der Werkstatt. In `src/game/namen.ts` bei Platz 1 `art: 'gwobbler'` setzen: Dann steht er in der Namensliste als vergeben, und im UMA-Dex wird aus einem „???“-Platz der Gwobbler.
