# Skilltree-Bericht – UMA Blob (Gespräch 6)

Stand nach dem Umbau des Entwicklungssystems: **130 Skills, 380 investierbare Ränge, höchstens 250 dauerhafte Skillpunkte**. Alle 130 Skills sind eingebaut und kaufbar; es fehlen keine Skills. Die Einzelprüfung `node tools/skilltree-check.mts` weist jeden der 55 situativen Effekte und Hybrid-Synergien im Kampf nach; `node tools/evolution-check.mts` prüft Baum, Punkte, DNA-Preise, Speicherung, Neuverteilung, Migration und Oberfläche.

## Übersicht

| Pfad | Passive (5 Ränge) | Spezialisierungen (3 Ränge) | Synergien (1 Rang) | Ultimative Evolutionen (1 Rang) | Ränge gesamt |
|---|---|---|---|---|---|
| Leben | 10 | 5 | 3 | 2 | 70 |
| Muskeln | 10 | 5 | 3 | 2 | 70 |
| Nerven | 10 | 5 | 3 | 2 | 70 |
| Geist | 10 | 5 | 3 | 2 | 70 |
| Erbgut | 10 | 5 | 3 | 2 | 70 |
| Hybrid-Synergien | – | – | 30 | – | 30 |
| **Gesamt** | **50** | **25** | **45** | **10** | **380** |

## Punkte und DNA

- DNA kauft dauerhafte Skillpunkte mit steigender Preislinie (erster Punkt 20 DNA, jeder weitere +10 DNA; Höchstzahl 250; zentral in `src/game/skilltree/werte.ts`).
- Jeder investierte Rang kostet genau 1 Punkt. Punkte gelten dauerhaft für alle Helden, Läufe, Expeditionen und Einzelmissionen.
- **Neu verteilen** holt alle Ränge zurück an den Kern; erworbene Punkte bleiben immer erhalten. Voraussetzungen werden danach neu geprüft.
- Alte Spielstände (`version 1`, `stufen`) werden beim Laden übernommen: alte Skill-IDs (membran … urahn) leben als passive Skills weiter, fehlende neue Voraussetzungen werden einmalig ergänzt, kein Punkt geht verloren.
- Hybrid-Synergien setzen investierte Punkte in beiden verbundenen Pfaden voraus: je Pfad-Paar gibt es drei eigene – ab 5 Punkten (klein), ab 10 Punkten (mittel) und ab 15 Punkten (groß, die bisherigen zehn). Die Stärke staffelt sich entsprechend: die 5er sind sanfte Alltagsboni (z. B. +3 % Schaden, 1 Mana, +4 % Lauftempo), die 10er spürbar stärker, aber unter den 15ern (z. B. +4 % Schaden und +2 % Angriffstempo, 2 Mana und −0,05 s, −6 % Mutations-Abklingzeit und +3 % Angriffstempo), die 15er bleiben die größten (z. B. bis +6 % Schaden, +25 % Lauftempo, −15 % Mutations-Abklingzeit, 10 % Mana zu Heilung).

## Pfad Leben

| Skill | Art | Ränge | Status | Aktivierung |
|---|---|---|---|---|
| Dicke Membran | Passiv | 5 | fertig | Immer aktiv |
| Selbstheilung | Passiv | 5 | fertig | Immer aktiv |
| Chitinplatten | Passiv | 5 | fertig | Immer aktiv |
| Zellverdichtung | Passiv | 5 | fertig | Immer aktiv |
| Starke Heilung | Passiv | 5 | fertig | Immer aktiv |
| Fettreserve | Passiv | 5 | fertig | Immer aktiv |
| Wundverschluss | Passiv | 5 | fertig | Immer aktiv |
| Urhülle | Passiv | 5 | fertig | Immer aktiv |
| Membranschaum | Passiv | 5 | fertig | Immer aktiv |
| Zellteilung | Passiv | 5 | fertig | Immer aktiv |
| Regenerationskammer | Spezialisierung | 3 | fertig | Immer aktiv |
| Schildhülle | Spezialisierung | 3 | fertig | Immer aktiv |
| Heilquelle | Spezialisierung | 3 | fertig | Immer aktiv |
| Zellvorrat | Spezialisierung | 3 | fertig | Immer aktiv |
| Notfallreserve | Spezialisierung | 3 | fertig | Immer aktiv |
| Überschüssige Biomasse | Synergie | 1 | fertig | Wenn Heilung das volle Leben übersteigt |
| Häutung | Synergie | 1 | fertig | Wenn dein Schild vollständig zerbricht |
| Ruhephase | Synergie | 1 | fertig | Ab 5 s ohne erlittenen Schaden |
| Riesenzelle | Ultimative Evolution | 1 | fertig | Ab 150 / 200 / 300 / 500 % Basis-Leben |
| Lazarus | Ultimative Evolution | 1 | fertig | Einmal pro Run, bei einem tödlichen Treffer |

## Pfad Muskeln

| Skill | Art | Ränge | Status | Aktivierung |
|---|---|---|---|---|
| Faserbündel | Passiv | 5 | fertig | Immer aktiv |
| Wuchtmuskel | Passiv | 5 | fertig | Immer aktiv |
| Zähe Fasern | Passiv | 5 | fertig | Immer aktiv |
| Kraftfasern | Passiv | 5 | fertig | Immer aktiv |
| Urkraft-Gen | Passiv | 5 | fertig | Immer aktiv |
| Sehnenstrang | Passiv | 5 | fertig | Immer aktiv |
| Muskelgedächtnis | Passiv | 5 | fertig | Immer aktiv |
| Druckkammer | Passiv | 5 | fertig | Immer aktiv |
| Schnellkraft | Passiv | 5 | fertig | Immer aktiv |
| Bisskraft | Passiv | 5 | fertig | Immer aktiv |
| Wutmuskel | Spezialisierung | 3 | fertig | Immer aktiv |
| Panzerfaust | Spezialisierung | 3 | fertig | Immer aktiv |
| Beschleuniger | Spezialisierung | 3 | fertig | Immer aktiv |
| Massenmuskel | Spezialisierung | 3 | fertig | Immer aktiv |
| Reflexmuskel | Spezialisierung | 3 | fertig | Immer aktiv |
| Eskalation | Synergie | 1 | fertig | Bei Treffern auf dasselbe Ziel in Folge |
| Massenträgheit | Synergie | 1 | fertig | Nach zurückgelegtem Weg, beim nächsten Tackle |
| Hinrichtung | Synergie | 1 | fertig | Gegner unter 15 % Leben |
| Kampfrausch | Ultimative Evolution | 1 | fertig | Je besiegtem Gegner, 6 s lang (10 Stapel) |
| Apex Predator | Ultimative Evolution | 1 | fertig | Jeder 5. Tackle-Treffer |

## Pfad Nerven

| Skill | Art | Ränge | Status | Aktivierung |
|---|---|---|---|---|
| Reflexbahnen | Passiv | 5 | fertig | Immer aktiv |
| Zuckfasern | Passiv | 5 | fertig | Immer aktiv |
| Sinneszellen | Passiv | 5 | fertig | Immer aktiv |
| Schnelle Synapsen | Passiv | 5 | fertig | Immer aktiv |
| Blitzreflex | Passiv | 5 | fertig | Immer aktiv |
| Axonschutz | Passiv | 5 | fertig | Immer aktiv |
| Feinmotorik | Passiv | 5 | fertig | Immer aktiv |
| Gleichgewicht | Passiv | 5 | fertig | Immer aktiv |
| Reizfilter | Passiv | 5 | fertig | Immer aktiv |
| Reaktionskette | Passiv | 5 | fertig | Immer aktiv |
| Blitzbahn | Spezialisierung | 3 | fertig | Immer aktiv |
| Zielsucher | Spezialisierung | 3 | fertig | Immer aktiv |
| Flinkbeine | Spezialisierung | 3 | fertig | Immer aktiv |
| Feuerwerk | Spezialisierung | 3 | fertig | Immer aktiv |
| Ausweichnerv | Spezialisierung | 3 | fertig | Immer aktiv |
| Ballistische Synapsen | Synergie | 1 | fertig | Bei Schüssen, mit mehr Tempo als der Grundwert |
| Überreaktion | Synergie | 1 | fertig | Nach einem kritischen Treffer, 2 s |
| Geschwindigkeitsrausch | Synergie | 1 | fertig | Ab 150 % des Grund-Bewegungstempos |
| Doppelschaltung | Ultimative Evolution | 1 | fertig | Jeder 10. Primärangriff |
| Adrenaline Rush | Ultimative Evolution | 1 | fertig | Je Treffer in Folge, bis 10 Stapel |

## Pfad Geist

| Skill | Art | Ränge | Status | Aktivierung |
|---|---|---|---|---|
| Denkknoten | Passiv | 5 | fertig | Immer aktiv |
| Manadrüse | Passiv | 5 | fertig | Immer aktiv |
| Fokus | Passiv | 5 | fertig | Immer aktiv |
| Gedankennetz | Passiv | 5 | fertig | Immer aktiv |
| Schwarmgeist | Passiv | 5 | fertig | Immer aktiv |
| Traumfokus | Passiv | 5 | fertig | Immer aktiv |
| Manapumpe | Passiv | 5 | fertig | Immer aktiv |
| Ruhefokus | Passiv | 5 | fertig | Immer aktiv |
| Meditationskammer | Passiv | 5 | fertig | Immer aktiv |
| Willenskraft | Passiv | 5 | fertig | Immer aktiv |
| Tiefenmane | Spezialisierung | 3 | fertig | Immer aktiv |
| Schnelldenker | Spezialisierung | 3 | fertig | Immer aktiv |
| Spezialkern | Spezialisierung | 3 | fertig | Immer aktiv |
| Wissensspeicher | Spezialisierung | 3 | fertig | Immer aktiv |
| Fokusaura | Spezialisierung | 3 | fertig | Immer aktiv |
| Geistesblitz | Synergie | 1 | fertig | Bei kritischen Treffern |
| Überladung | Synergie | 1 | fertig | Spezial bei vollem Mana |
| Konzentration | Synergie | 1 | fertig | Ab 5 s ohne Spezialfähigkeit |
| Manamembran | Ultimative Evolution | 1 | fertig | Unter 30 % Leben |
| Overmind | Ultimative Evolution | 1 | fertig | Jede 3. Spezialfähigkeit |

## Pfad Erbgut

| Skill | Art | Ränge | Status | Aktivierung |
|---|---|---|---|---|
| Lernzellen | Passiv | 5 | fertig | Immer aktiv |
| Anpassung | Passiv | 5 | fertig | Immer aktiv |
| Erbgedächtnis | Passiv | 5 | fertig | Immer aktiv |
| Stammzellen | Passiv | 5 | fertig | Immer aktiv |
| Erbe des Urahns | Passiv | 5 | fertig | Immer aktiv |
| Genarchiv | Passiv | 5 | fertig | Immer aktiv |
| Mutationsdruck | Passiv | 5 | fertig | Immer aktiv |
| Anpassungsgabe | Passiv | 5 | fertig | Immer aktiv |
| Instinktcode | Passiv | 5 | fertig | Immer aktiv |
| Wandelgen | Passiv | 5 | fertig | Immer aktiv |
| Mutationsschmiede | Spezialisierung | 3 | fertig | Immer aktiv |
| Erfahrungsgen | Spezialisierung | 3 | fertig | Immer aktiv |
| Kraftgen | Spezialisierung | 3 | fertig | Immer aktiv |
| Lebensgen | Spezialisierung | 3 | fertig | Immer aktiv |
| Wandelkern | Spezialisierung | 3 | fertig | Immer aktiv |
| Evolutionärer Druck | Synergie | 1 | fertig | Unter 30 % Leben |
| Symbiose | Synergie | 1 | fertig | Ab zwei Mutationen derselben Kategorie |
| Fehlbildung | Synergie | 1 | fertig | Bei jeder neuen Mutation |
| Dominantes Gen | Ultimative Evolution | 1 | fertig | Erste neue Mutation im Run |
| Chimera | Ultimative Evolution | 1 | fertig | Zwei Angriffs-Mutationen im selben Körperbereich |

## Hybrid-Synergien

Je Pfad-Paar drei eigene Skills: ab 5, ab 10 und ab 15 Punkten in beiden Pfaden (je 1 Rang).

| Skill | Verbundene Pfade | Ränge | Status | Aktivierung |
|---|---|---|---|---|
| Koloss | Leben + Muskeln | 1 | fertig | 15 Punkte in Leben und Muskeln |
| Kinetische Energie | Muskeln + Nerven | 1 | fertig | 15 Punkte in Muskeln und Nerven |
| Synapsenfeuer | Nerven + Geist | 1 | fertig | 15 Punkte in Nerven und Geist · bei kritischen Treffern |
| Genmanipulation | Geist + Erbgut | 1 | fertig | 15 Punkte in Geist und Erbgut · einmal pro Run |
| Stammzelltherapie | Erbgut + Leben | 1 | fertig | 15 Punkte in Erbgut und Leben · bei neuer Mutation |
| Fluchtinstinkt | Leben + Nerven | 1 | fertig | 15 Punkte in Leben und Nerven · unter 30 % Leben |
| Kampfmeditation | Muskeln + Geist | 1 | fertig | 15 Punkte in Muskeln und Geist · nach jeder Spezialfähigkeit |
| Beschleunigte Evolution | Nerven + Erbgut | 1 | fertig | 15 Punkte in Nerven und Erbgut · immer aktiv |
| Seelenmembran | Geist + Leben | 1 | fertig | 15 Punkte in Geist und Leben · bei Spezialfähigkeiten |
| Fleischformung | Erbgut + Muskeln | 1 | fertig | 15 Punkte in Erbgut und Muskeln · Körper-Mutationen |

| Zellkraft | Leben + Muskeln | 1 | fertig | 5 Punkte in Leben und Muskeln · über 70 % Leben |
| Schnellkonter | Muskeln + Nerven | 1 | fertig | 5 Punkte in Muskeln und Nerven · nach einem besiegten Gegner |
| Funkenschlag | Nerven + Geist | 1 | fertig | 5 Punkte in Nerven und Geist · bei kritischen Treffern |
| Mutationsfunke | Geist + Erbgut | 1 | fertig | 5 Punkte in Geist und Erbgut · bei neuer Mutation |
| Heilimpuls | Erbgut + Leben | 1 | fertig | 5 Punkte in Erbgut und Leben · nach jeder Heilung |
| Ausweichdrang | Leben + Nerven | 1 | fertig | 5 Punkte in Leben und Nerven · unter 50 % Leben |
| Fokusfaden | Muskeln + Geist | 1 | fertig | 5 Punkte in Muskeln und Geist · nach jeder Spezialfähigkeit |
| Flinkes Erbe | Nerven + Erbgut | 1 | fertig | 5 Punkte in Nerven und Erbgut · immer aktiv |
| Manadhaut | Geist + Leben | 1 | fertig | 5 Punkte in Geist und Leben · bei Spezialfähigkeiten |
| Organkraft | Erbgut + Muskeln | 1 | fertig | 5 Punkte in Erbgut und Muskeln · Körper-Mutationen |
| Kampfreserve | Leben + Muskeln | 1 | fertig | 10 Punkte in Leben und Muskeln · unter 50 % Leben |
| Jagdfieber | Muskeln + Nerven | 1 | fertig | 10 Punkte in Muskeln und Nerven · nach einem besiegten Gegner |
| Synapsensturm | Nerven + Geist | 1 | fertig | 10 Punkte in Nerven und Geist · bei kritischen Treffern |
| Erkenntnisschub | Geist + Erbgut | 1 | fertig | 10 Punkte in Geist und Erbgut · bei neuer Mutation |
| Lebensdrang | Erbgut + Leben | 1 | fertig | 10 Punkte in Erbgut und Leben · nach jeder Heilung |
| Instinktschub | Leben + Nerven | 1 | fertig | 10 Punkte in Leben und Nerven · unter 40 % Leben |
| Geisteshieb | Muskeln + Geist | 1 | fertig | 10 Punkte in Muskeln und Geist · nach jeder Spezialfähigkeit |
| Rascher Wandel | Nerven + Erbgut | 1 | fertig | 10 Punkte in Nerven und Erbgut · immer aktiv |
| Seelenfluss | Geist + Leben | 1 | fertig | 10 Punkte in Geist und Leben · bei Spezialfähigkeiten |
| Fleischkraft | Erbgut + Muskeln | 1 | fertig | 10 Punkte in Erbgut und Muskeln · Körper-Mutationen |

## Fehlende Skills

Keine. Alle 130 Skills sind fertig eingebaut und kaufbar; es gibt keine gesperrten „bald verfügbar“-Knoten.

## Grenzen und Auslegungen (ehrlich)

- **Chimera:** Zwei kompatible Mutationen desselben Körperbereichs sind zwei Angriffs-Mutationen (Schaden > 0) im selben Slot; die zweite wirkt mit 40 % Schaden. Reine Werte-Mutationen (z. B. Flügel, Stirnauge) lassen sich nicht doppelt stecken.
- **Dominantes Gen / Evolutionärer Druck / Fleischformung:** Die Stärkung greift auf den Schaden von Mutations-Angriffen und auf die reaktiven Mutationswerte (Dornenpanzer, Spiegelhaut, Klettfüße); dauerhafte Werte-Mutationen wie Flügel-Tempo oder Stirnauge-Krit werden nicht mitmultipliziert.
- **Symbiose:** Biologische Kategorie = Element des Teils (Wucht, Stahl, Gift, Dornen …), ohne den Grund-Tackle; ab zwei eigenen Mutationen derselben Kategorie wirken Angriffe dieser Kategorie 8 % stärker.
- **Riesenzelle:** Basis-HP = Grund-Leben des Helden auf Level 1; die Regeneration wird bei jedem Zug aus dem aktuellen Wert und dem aktuellen maximalen Leben berechnet.
- **Massenträgheit:** 2,5 % je gelaufenem Meter, höchstens 25 % (ab 10 m); gilt für den nächsten gelandeten Primär-Tackle.
- **Genmanipulation:** Einmal pro Run dürfen die Verbesserungs-Karten auf der Verbesserungs-Wahl neu gemischt werden (Knopf „Nochmal würfeln“ erscheint nur mit dieser Hybrid-Synergie und nur, solange das Neuwürfeln übrig ist).
- **Neue Hybride ab 5 und 10 Punkten:** Sie sind eigene, dauerhaft kaufbare Skills je Pfad-Paar und stapeln sich mit dem großen 15er-Hybrid (drei Punkte insgesamt). Werte bewusst gestaffelt: 5er klein (z. B. +5 %, 1 Mana, +6 % Tempo), 10er mittel (z. B. +8 %, 2 Mana, +8 %/+6 %), 15er bleiben die stärksten (z. B. bis +6 % Schaden, +25 % Tempo, −15 % Mutations-Abklingzeit, 10 % Mana zu Heilung).
- **Keine Endlos-Ketten:** Zusatzschaden (Apex-Schockwelle, Doppelschaltung) läuft unter einer Tiefensperre und löst keine weiteren Zusätze aus; Schilder und Heilung sind gedeckelt (Biomasse-Schild höchstens 10 % max. HP, Abklingzeit und Heil-Abklingzeit höchstens 50 % kürzer).
- **Nicht im Browser angesehen:** Die Optik des neuen Netzes und der Kauf-/Neuverteilen-Ablauf sind in der Prüfumgebung ohne Bild geprüft (Baum, Geometrie, Treffertest, Texte, Knocken); ein Blick auf einem echten Bildschirm steht noch aus.
