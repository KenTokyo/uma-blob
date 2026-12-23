# neues-game-idee-lari

<figure data-notetree-audio="assets/Audio/aufnahme_08.12.26-23.48.29.webm" data-audio-duration="230087" data-audio-title="Aufnahme 8. Dez., 23:48"><audio controls preload="none" src="../../assets/Audio/aufnahme_08.12.26-23.48.29.webm"></audio><figcaption>Aufnahme 8. Dez., 23:48</figcaption></figure>

`0:00` Okay. Yo, erzähl, was ist? Ich kann dich jetzt hören. Okay. Hast du mich jetzt? Ja, nochmal neu anfangen? Ja, ja, bitte, weil ich hab grad nicht gut hören können. Okay. Ich meinte, meine Idee ist: Man ist halt irgendwie ein Alien-Blob, das kann man halt noch überarbeiten, aber du landest halt, du hast so Basic Stats, komplett alles basic, und wenn du was gibst, dann kannst du von den Eigenschaften übernehmen: Panzerung, Flügel, Waffen. Dann hast du rechts zum Beispiel eine Schadensanzeige, welche Waffen bei dir halt grad am meisten Schaden machen oder welche Körperteile. Okay. Du kannst XP farmen, wenn du Mobs killst, kriegst du XP, dann kannst du Level-Ups machen. Dann kannst du zum Beispiel deine Schere macht dann einen Damage mehr und hat 1 Prozent mehr Crit oder so. Es gibt auf jeden Fall, es gibt halt Stages, sieben Stages musst du besiegen bevor du zum Endboss kommst, so. Und wenn du eine Stage abgeschlossen hast, kannst du eine Mutation wählen.

`0:53` Sowas wie, keine Ahnung, wenn du irgendeine Range-Attacke hast, dann splittet sich oder irgendwie sowas, weißt du? Ja. Und es gibt noch Artefakte, die du aufsammeln kannst, keine Ahnung, irgendwelche Meteoriten, die du aufcrackst oder sowas. Okay, krass. Und das soll aber ein Roguelike-Auto-Play sein, so wie bei TFT. Du kannst deine Figur nicht selber bewegen. Handykonform? Mobile First? Handykonform, ja. Du kannst deine Figur nicht selber bewegen, die läuft von alleine. Du kannst nur rechts einen Befehl machen, zum Beispiel wie greif den mit am wenigsten Leben an oder greif den Heiler an oder greif den, weiß ich nicht, sowas. Rechts halt, den Befehl, ne? In der Mitte jeder Dings hat seine eigene Fähigkeit. Zum Beispiel war jetzt bei dem die Idee, der kann sich einfach in drei aufteilen und dann machen drei von denen 50, haben nur 50 Prozent Leben und 50 Prozent Damage und der Letzte, der überlebt.

`1:41` bleibt, ist das wieder du. Fast. Sozusagen. Du guckst nur zu, wie dein Alien, den du selber dir zusammenbaust, immer stärker wird und selber kämpft und du kannst ihm nur so minimale Befehle geben. Weißt du, was ich meine? Und das könnte man perfekt auf dem Handy spielen auch. Was sagst du? Möglich? Nicht möglich? Ja, sowieso möglich, ne? Aber ich kenne mich gar nicht aus. Also es ist ja eine andere Art von ... also kann sich alles verkaufen, ne? Wenn du Kunden dafür hast, ist scheißegal so. Du musst das nur gut vermarkten. Die Game-Richtung ist egal. Die Frage ist eher: Kriegst du das hin, dass das Game spielbar wird? Bruder, Alter, in einer Stunde.

`2:23` Stunde, sagst du? Ja. Das ist ja nicht hochwertig. Also UI müssen wir natürlich mit VFX-UI so ein bisschen, ne, dass das krasser sein soll. Du willst ja Dopamin bekommen auch durch UI. Wenn die UI scheiße ist, dann wird das keiner spielen. Oder nicht? Das, was du mir jetzt geschickt hast, ist das finales UI? Das ist so hingekritzelt. Oder schon hochwertiger, ne? Also, ich kann ja mal gucken, wie das aussieht einfach. Mach mal einfach. Gucken, was rauskommt, oder? Letzten Endes kann man ja nicht nie sagen, was die KI da macht, oder? Man kann ja hochwertiger machen, Schatten, ein bisschen realistische Sachen. Oder ein bisschen realistischer, oder meinst du so ein bisschen? Wenn das nicht das Spiel unnötig komplizierter macht, dann geht das. Die Leute sollen ja auch was Schönes sehen, ja, so coole Farben. Genau. Ja, passt.

`3:17` Schickt dir das? Ich hab auch. Ich weiß gar nicht, ob du das brauchst, aber hier noch sozusagen eine Spielerklärung. Ja. Ich check. Ja. Das ist quasi wie eine komplette ... hä, das ist das falsche Bild, oder? Ah, ich hab das falsche Bild geschickt. Warte.

- Zusätzlich gibt es eine Spielererklärung; zuletzt wurde versehentlich das falsche Bild geschickt.

<img src="../../assets/Bilder/bild_08.12.26-23.49.03.png" width="350px" data-align="center" data-notetree-asset="assets/Bilder/bild_08.12.26-23.49.03.png" data-scan-width="498" data-scan-height="597" data-ocr-text="" />

ALIENBLOB · PROMPT FÜR DIE ENTWICKLUNGS-KI

Baue einen spielbaren Prototyp eines Roguelike-Auto-Battlers in der vorhandenen\
Spielengine. Nutze das beigefügte Bild „Flügelblob im Käferduell.png“ als\
Vorlage für Kamera, Grafik und Bedienoberfläche. Es zeigt einen fortgeschrittenen\
Run in Gebiet 3 von 7. Beim ersten Spielstart hat der Blob einen schlichten\
Körper. Seine einzige Mutation ist Tackle.

Der Reiz liegt darin, zuzusehen, wie die eigenen Entscheidungen das Verhalten\
des Blobs verändern. Der Blob wählt selbst ein Ziel, bewegt sich und greift an.\
Der Spieler entscheidet, welche Merkmale er übernimmt, welche er verstärkt und\
wann er eine aktive Fähigkeit auslöst. Über einen Befehl kann er die Zielwahl\
beeinflussen. Am Kampf selbst soll er erkennen, was sein Build bewirkt.

1. EIN RUN VON DER LANDUNG BIS ZUM ABSCHLUSS

• Start. Ein Meteorit setzt im unteren mittleren Bereich des ersten Gebiets\
auf. Ein Staubring breitet sich aus, der Blob löst sich aus dem Gestein und\
beginnt zu erkunden. Verwende zunächst 10 Leben und 10 Stärke als\
Beispielwerte. Die Anzeige beginnt bei „Gebiet 1/7“.

• Erkunden und kämpfen. Jedes Gebiet ist eine begrenzte, zusammenhängende\
Fläche, größer als der sichtbare Ausschnitt. Der Blob erkundet sie selbst.\
Entdeckt er einen Gegner, läuft er standardmäßig zum nächsten erreichbaren\
Ziel. Jede Angriffsmutation löst automatisch aus, sobald das Ziel in\
Reichweite ist und ihre eigene Abklingzeit abgelaufen ist. Findet der Blob im\
erkundeten Umkreis kein Ziel, läuft er in einen noch unerforschten Bereich.\
So findet er auch Gegner jenseits des anfänglichen Bildausschnitts.

• Erfahrung. Jeder besiegte Gegner gibt einmal Erfahrung und senkt den Zähler\
der verbleibenden Gegner. Beim Level-up pausiert der Kampf. Der Spieler wählt\
eine bereits vorhandene Mutation und verstärkt sie. Schon im ersten Gebiet\
lässt sich so Tackle ausbauen. Zeige vor der Wahl, was sich verbessert.

• Gebietsabschluss. Sobald das Gegnerziel erfüllt ist, erscheint eine Auswahl\
aus genau drei unterschiedlichen Körperteilen oder Eigenschaften. Lose die\
Angebote aus den in diesem Gebiet tatsächlich besiegten Gegnerarten. Der\
Spieler übernimmt genau eines davon. Eine Art kann mehrere Eigenschaften\
beisteuern. Stelle für die Testgebiete ausreichend Kandidaten bereit.\
Körperliche Mutationen erscheinen sofort sichtbar am Blob.

• Weiterreise. Erfahrung, Mutationen, Ausbauten und Artefakte begleiten den\
Blob durch alle sieben Gebiete. Kürzere Abschlusszeiten erhöhen den\
Gebietsbonus. Rund fünf Minuten sind ein Richtwert für die Gebietsdauer.\
Miss dafür die simulierte Kampfzeit. Ein Wechsel auf 2× beschleunigt Kampf\
und Uhr im selben Verhältnis. Nach Gebiet 7 folgt die Auswertung.\
Stirbt der letzte eigene Blob vorher, endet der Run an dieser Stelle.

2. WODURCH UNTERSCHIEDLICHE BUILDS ENTSTEHEN

Löst der letzte Kill eines Gebiets zugleich ein Level-up aus, zeige die\
Entscheidungen nacheinander. Zuerst wählt der Spieler den Ausbau, danach\
die Gebietsbelohnung.

Meteoriten im Gelände liefern gelegentlich ein zufälliges Artefakt. Der Blob\
kann sie beim Erkunden selbst erreichen und aufbrechen. Artefakte verändern\
Spielregeln oder Werte des aktuellen Runs. Als Test genügt ein Effekt, dessen\
Wirkung im Kampf erkennbar ist.

Diese Fortschritte reichen über den einzelnen Run hinaus.

• Besiegte Gegner einer Art werden dauerhaft gezählt. Ab einer einstellbaren\
Schwelle gelangt ihre Mutation in den Pool für zufällige Startmutationen.\
Sobald die erste Mutation freigespielt ist, erhält der Blob in jedem neuen\
Run zusätzlich zu Tackle eine zufällig gezogene Mutation aus diesem Pool.\
• Wiederholter Einsatz einer eigenen Mutation in Kämpfen kann langfristig eine\
neue Fähigkeit dieser Mutation freischalten.\
• Gesammelte DNA lässt sich zwischen Runs für bleibende Basisboni ausgeben,\
etwa zusätzliches Startleben. Speichere DNA, Basisboni, Gegnerzähler,\
Mutationsfortschritt und Freischaltungen dauerhaft. Setze bei einem neuen\
Run den Gebietsfortschritt, die Erfahrung, die erworbenen Teile und die\
Artefakte des vorherigen Runs zurück.

3. EINGABEN UND SPIELANSICHT

Alle Einheiten bewegen sich frei und flüssig auf derselben Bodenebene. Die\
Kamera folgt dem Blob in einer steilen orthografischen 2,5D-Draufsicht. Kurze\
Schatten und sichtbare Seitenflächen geben den Figuren Höhe. Der Ausschnitt\
im Referenzbild enthält die zuletzt vereinbarte Erweiterung der Sichtweite\
um 22 % pro Achse bereits. Nutze diesen Ausschnitt als Ziel. Die Oberfläche\
ist am Bildschirm verankert.

Nutze runde Chibi-Formen, farbige Konturen und matte Flächen. In der violetten\
Arena rahmen fremde Sporenpflanzen und Felsen die offenen Laufwege. Konzentriere\
Details auf Merkmale, die im Kampf zählen, etwa Flügeladern und Scherenkanten.

• Die Maus bedient Aktionsbuttons und Menüs. „Heilung“ und „Teilung“ sind\
Beispielaktionen für einen entsprechend ausgestatteten Blob. Zeige am Button,\
wann die jeweilige Aktion wieder bereit ist.\
Über „Befehl“ wählt der Spieler „Nächster Gegner“, „Fernkämpfer zuerst“,\
„Heiler zuerst“ oder „Niedrigste Rest-LP“. Mit „Fokus“ greifen mehrere eigene\
Blobs das gemeinsam priorisierte Ziel an. Fehlt der bevorzugte Gegnertyp,\
wählen sie den nächsten erreichbaren Gegner.\
• Oben stehen Gebietsfortschritt, verbleibende Gegner und DNA. Kleine\
Mutationssymbole zeigen den aktuellen Build. Gegner tragen eine kleine\
Lebensanzeige mit Stufe. Unten stehen Erfahrung, Leben, die kompakte\
Statustabelle und die Gebietsuhr. Die kleine Schadensliste rechts summiert pro\
Mutation den tatsächlich verursachten Schaden im laufenden Gebiet.\
• Der Regler von 1× bis 2× steuert Bewegung, Angriffe, Animationen,\
Abklingzeiten und Gebietsuhr gemeinsam. „Pause“ und die Belohnungsauswahl\
halten die Simulation an. Die Menüs bleiben bedienbar.

4. WAS DIE ANIMATIONEN ERKLÄREN MÜSSEN

Setze Boden, Figuren, angefügte Körperteile, Effekte und HUD als getrennt\
steuerbare Elemente um. Kopple Schaden, Trefferreaktion und Schadensanzeige\
an denselben Trefferzeitpunkt. So lässt sich auch bei 2× erkennen, welcher\
Angriff tatsächlich getroffen hat.

• Suchen und Bewegen. Im Stand hebt und senkt sich der weiche Körper leicht.\
Beim Anlaufen verlagert er sein Gewicht und federt in Bewegungsrichtung.\
Beim Zielwechsel dreht er sich erkennbar zum neuen Gegner.\
• Tackle. Der Blob wendet sich dem Gegner zu, zieht sich kurz zusammen und\
schnellt mit dem ganzen Körper nach vorn. Beim Kontakt zuckt der Gegner\
zurück und sein Lebensbalken sinkt. Der Blob federt ab, erholt sich und setzt\
seinen nächsten Angriff an. Ein Tackle trifft denselben Gegner pro Vorstoß\
höchstens einmal. Erreicht der Körper das Ziel nicht, geht der Stoß ins Leere.\
• Gegner. Zeige Entdecken, Annähern, Ausholen, Treffen und Besiegtwerden.\
Eine kurze Gegenbewegung oder ein stilisierter Farbspritzer macht den\
Treffer lesbar. Beim Tod verschwindet das Ziel nach einer kurzen Reaktion.\
Erfahrung und Gegnerzähler reagieren auf dasselbe Ereignis.\
• Mutation und neuer Angriff. Nach der Wahl wächst das Körperteil in einem\
kurzen Übergang an seinem Ansatzpunkt. Es folgt dem Körper beim Drehen und\
Bewegen. Eine Schere öffnet sich, schnappt am Trefferpunkt zu und geht in\
ihre Ruhepose zurück. Flügelschlag und Abstand zum Bodenschatten machen\
sichtbar, dass ein geflügelter Blob über ein schädliches Bodenfeld hinwegfliegt.\
Prüfe die Lesbarkeit dieser Merkmale beim vorgesehenen Kamerazoom.\
• Aktive Fähigkeiten. Bei Heilung laufen ein kurzer Impuls am Blob und das\
Auffüllen des Lebensbalkens synchron. Bei Teilung streckt sich der Körper,\
schnürt sich ein und teilt sich in insgesamt drei kleinere, eigenständig\
handelnde Blobs mit reduziertem Leben und Angriff. Alle folgen dem aktuellen\
Befehl. Behalte bei allen drei Einheiten die Erkennungsmerkmale des Builds bei.\
• Funde und Entscheidungen. Ein erreichter Meteorit bekommt Risse, öffnet\
sich und gibt seinen Fund sichtbar frei. Beim Level-up genügt ein kurzer\
Impuls vor der Ausbauwahl. Beim Gebietsabschluss soll die Auswahl der drei\
neuen Merkmale klar als eigener Moment erkennbar sein.

5. ERSTER SPIELBARER STAND

Nutze wenige austauschbare Testeffekte, um die vollständige Schleife zu\
zeigen. Halte Mutationen, Fähigkeiten, Artefakte, Gegnerarten und Zahlen als\
erweiterbare Daten. Die konkreten Inhalte, Werte, Bossmuster und Geheimnisse\
werden später gestaltet. Priorität haben funktionierende Build-Entscheidungen\
und ihr sichtbares Ergebnis im Kampf.

Prüfe den Ablauf in einer kurzen Spielprobe. Lass den Basisblob ohne Eingabe\
einen Gegner finden und tacklen. Verstärke Tackle beim ersten Level-up. Wähle\
in einem Testlauf nach Gebiet 1 die Schere aus drei angebotenen Merkmalen.\
Im nächsten Kampf muss sie am Blob sitzen, sichtbar zuschnappen und einen\
eigenen Schadensbeitrag neben Tackle erzeugen.\
Prüfe danach Teilung mit gemeinsamem Fokus sowie einen späteren Run mit einer\
durch Gegner-Kills freigespielten Startmutation.
