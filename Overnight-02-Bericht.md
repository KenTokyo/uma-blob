# UMA Blob · Overnight 02 · Abschluss

**Stand 20.12.2026 · Gespräch 13 · lokaler Prüfstand.** Keine Veröffentlichung, kein Commit. Keine neuen Welten, Währungen oder Skills. Echte Profile, laufende Spielstände und Balancewerte blieben unverändert. Sicherung vor Overnight 02 unter `docs/sicherung/vor-overnight-02-20261220-0213.tgz` (Archiv lesbar, gzip-Prüfung bestanden, Wiederherstellung ungeprüft).

Auf der ersten leichten Station gewannen alle zwölf Gruppen jeden gewerteten Kampf. Die Siegzeit trennt die Profile hier besser als die Siegquote. Die aktuelle DNA-Kurve erreicht im 2×-Modell schon nach 147,3 Stunden die Grenze. Die Testvariante B erreicht sie nach geschätzt 270,7 Stunden. Ob das bei echten Spielern zutrifft, ist offen.

## Wo du die Funktionen findest

- In der Lobby „UMA Blob“ 1,2 Sekunden halten. **Game Master → Balancing → Testkampf** öffnet Serien, einzelne Läufe und CSV. **Game Master → Balancing → Fortschritt** zeigt Inventur, Sterne, DNA / Zeit und A/B.
- Im Lauf öffnet das **Porträt unten links** oder **C** das pausierte Inventar. Ein Wert zeigt auf Tipp seine Quellen. Nach Sieg oder Niederlage findest du **Letzte 10 Sekunden**, **Was hat mein Build gebracht?** und **Sternziele** auf dem Ergebnisbildschirm.
- **Lobby → Universum → Galaxie → Planet** zeigt dauerhafte Sterne und Ziele je Grad. Die Lobby zeigt das ausgebbare Guthaben unter **Sterne**. Unter **Erfolge** kannst du Prämien einlösen, im **Sternenshop** Ränge kaufen.

## Testkampf · simuliert

[Overnight-02-Messwerte.csv](Overnight-02-Messwerte.csv) liegt neben diesem Bericht in `/Users/kentoky/Downloads/alienblob-kollegen/`. UTF-8, Semikolon, 27 Spalten, 132 Datenzeilen. Node ohne Webspeicher, `src/game/testkampf.ts`, `new TestkampfLauf`, `schritt(50)` bis fertig, `testkampfCsv(ergebnis())`. Alle 132 Zeilen tragen `Simuliert=TRUE`. Für diese Datei wurden Kampfzeit, Rest-HP, Heilung, Schild, Stillstandszeiten und Zeitpunkte der Entscheidungen auf höchstens drei Nachkommastellen gerundet. Der Spiel-Export blieb unverändert. Die Tabelle beruht auf den ungerundeten Werten aus `fasseTestkampfZusammen`. Beim Nachrechnen aus der CSV können sich kleine Rundungsdifferenzen ergeben.

Moosmond, erste aktive Station **Einschlagstelle** (`moosmond-1`), leicht (Gegnerleben und Schaden ×0,85, Tempo ×0,95). Gleiche Startteile, keine Startartefakte. Automatik heilt unter 40 %, nutzt Spezial bei gültigem Ziel und nimmt die erste Karte. Pro Blob und Profil eine ungewertete Probe mit Seed 700, dann **700, 701, 702, 703, 704, 705, 706, 707, 708, 709**. Die Probe und die erste Wertung stimmten jeweils bis auf die Probemarkierung überein.

**Kampfprofil A** startet frisch, **B** mit legalem Baum (je Durchgang ein Rang pro zulässigem Knoten in Datenreihenfolge bis 250, inklusive Hybridbedingungen). **C** setzt alle zehn Shopwerte auf Rang 10, **D** kombiniert Baum und Shop. Alle laufen mit der aktuellen Balance. Die Kostenvarianten A/B weiter unten sind ein separater Vergleich.

| Blob und Profil | Siege/Versuche | Ø Rest-HP % | Sieg s | Tod s | Schaden tackle / schere / sterne | Heilung | Schild | Stillstände Anzahl / s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| UMA A | 10/10 | 99,04 | 17,73 | – | 3114 / 958 / 82 | 212,20 | 0,00 | 2 / 8,25 |
| UMA B | 10/10 | 100,00 | 13,13 | – | 3517 / 574 / 0 | 15,50 | 26,50 | 3 / 15,77 |
| UMA C | 10/10 | 99,88 | 15,75 | – | 2945 / 1131 / 0 | 72,80 | 0,00 | 2 / 8,18 |
| UMA D | 10/10 | 100,00 | 12,98 | – | 3967 / 181 / 6 | 0,00 | 23,00 | 3 / 15,70 |
| PIP A | 10/10 | 99,77 | 24,18 | – | 3839 / 429 / 42 | 105,20 | 0,00 | 1 / 4,27 |
| PIP B | 10/10 | 100,00 | 13,73 | – | 3743 / 551 / 24 | 8,52 | 15,48 | 0 / 0,00 |
| PIP C | 10/10 | 100,00 | 16,69 | – | 3762 / 512 / 0 | 32,00 | 0,00 | 0 / 0,00 |
| PIP D | 10/10 | 100,00 | 11,74 | – | 4219 / 369 / 12 | 0,00 | 5,00 | 0 / 0,00 |
| BORK A | 10/10 | 100,00 | 19,63 | – | 3056 / 942 / 0 | 86,00 | 100,00 | 0 / 0,00 |
| BORK B | 10/10 | 100,00 | 12,67 | – | 2785 / 1249 / 0 | 2,43 | 15,57 | 1 / 7,32 |
| BORK C | 10/10 | 100,00 | 15,60 | – | 3134 / 942 / 0 | 30,00 | 32,00 | 0 / 0,00 |
| BORK D | 10/10 | 100,00 | 12,45 | – | 3037 / 1117 / 0 | 0,00 | 8,00 | 0 / 0,00 |

**120/120 Siege** ohne Abbruch, Fehler, Zeitlimit oder blockierten Lauf. Rest-HP und mediane Siegzeit beziehen sich auf Siege, für den Todesmedian fehlen Niederlagen (–). Zeiten sind aktive Kampfsekunden. Schaden je Quellen-ID ohne Übertreffer, wirksame Heilung, absorbierter Schildschaden und Stillstände sind Summen pro Gruppe. Heilknopf und Leuchtfühler jeweils 0. Stillstand zählt das gesamte Intervall ab vier Sekunden ohne Treffer, erlittenen Schaden, Schildtreffer, Kill oder wirksame Heilung.

## Inventur · aus Konfiguration berechnet

Level 1, Werkblob. „Rang 1“ bedeutet je einen Rang aller zehn Shopwerte. Voll bedeutet Maximalshop und legaler Baum. Die rechte Spalte vergleicht den rechnerischen Primärschaden pro Sekunde inklusive Krit mit dem frischen Blob, ohne Bewegung und situative Effekte.

| Blob | Frisch | Rang 1 | Voll Variante A | Voll Variante B | Zuwachs voll A |
|---|---:|---:|---:|---:|---:|
| UMA HP | 140 | 145 | 261 | 234 | +130,7 % |
| PIP HP / AGI | 80 / 16 | 85 / 17 | 179 / 31,018 | 151 / 26,246 | +148,0 % |
| BORK HP + Festung | 155 + 39 | 160 + 41 | 282 + 89 | 255 + 81 | +142,3 % |

**Stärkster einzelner Shopvorteil im Rechenbeispiel ist Rüstung.** Gegen normale 5er-Treffer senkt Rang 10 den Schaden auf gerundet 2. UMA hält mit 140 HP rechnerisch 70 statt 28 Treffer aus (×2,5). Mit Baum bleibt 1 Schaden je Treffer. Das hängt vom Rohschaden ab. Gift umgeht Rüstung.

DNA kauft freie Punkte. Erst Verteilen wirkt, flache Shopwerte vor einmaligen Talentprozenten. Keine zweite Gutschrift durch den Punktekauf. PIP bekommt über Schaden und Beweglichkeit zusammen +10 AGI, danach +19,3 % vom Baum. Schuss und Salve profitieren, das AGI-Tempo kommt aus Laufwahlen. BORKs HP stärken auch die Festung, INT verstärkt sie zusätzlich. Bei 66 Heilung und 10 fehlenden HP zählen 10 effektiv. Nur 56 Überschuss liefern 1,68 Biomasseschild (3 %, maximal 3 % der Maximal-HP).

## Sternbudget · rechnerisches Potenzial

- 15 Planeten × 3 Grade × 3 Ziele (Sieg, Zeit, Zusatz) = **135** dauerhafte Planetensterne. Die Galaxieschwellen 0 / 12 / 35 sind mit vorgelagerten Planeten erreichbar.
- Aktuell 2.179 rohe Erfolgssterne. `sternbudget()` berücksichtigt 227 von 379 Erfolgen mit **1.370** einmaligen Sternen. Ausgenommen sind 809 Sterne, davon 656 ohne belegtes Stationsangebot, 147 ohne gesicherten Nachweis und 6 wegen deaktivierter Teilung. Die README nennt noch 1.699 roh und 329 ausgenommen. Set- und NPC-Prämien bleiben separat außen vor.
- **135 + 1.370 = 1.505**. Pro Shopwert kosten die Ränge 1 + 2 + 3 + 5 + 7 + 10 + 13 + 17 + 22 + 30 = 110 Sterne. Zehn Werte kosten **1.100**, Rest **405**, Fehlbetrag **0**. Keine Kostensenkung aus Budgetgründen nötig.
- Keine dauerhaften gegenseitigen Ausschlüsse oder zwingenden Eigenkäufe im geprüften Katalog. Andere Läufe und kostenlose Neuverteilung sind zulässig. Sammler brauchen andere Prämien. Kristallgarten ist über den Vorgänger erreichbar, Geheimnis 15 ist entbehrlich. „Alle Hybride“ prüft zehn. Der Modellnachweis verwendet auch konstruierte Zähler und wiederholbare positive Erträge.
- **C und D sind rechnerisch erreichbar.** Der Maximalshop ist auch mit dem engeren Sternbudget finanzierbar. Der Testkampf prüft nur die Rohsumme und zeigt für beide Profile keinen Theoriehinweis. Das vollständige Erspielen aller nötigen Freischaltungen bleibt **ungeprüft**.

## DNA und Zeit · geschätzt

**Basis separat simuliert und nachgerechnet.** `vergleicheAB` mit frischem Profil, allen drei Blobs, Automatik, Moosmond normal. Station 1 mit Seeds 13/14 ergab sechs Siege, 157 DNA, 127,87 s und 25 Wahlen. Station 7 mit Seed 13 ergab drei Niederlagen, 19 DNA, 145,20 s und 13 Wahlen. Diese neun Läufe sind von der CSV-Serie getrennt. Jeder der sechs Startsiege lieferte 22–47 DNA, genug für Punkt 1 (20 DNA, „Dicke Membran“). „Erste Landung“ bringt beim Einlösen den einen Stern für Rang 1 HP. Ob übliche Spieler das in ein bis zwei Versuchen schaffen, bleibt offen.

`fortschrittProjektion()` wiederholt diesen Mix inklusive Niederlagen. Annahmen sind 3 aktive Bediensekunden je Wahl und 5 je Start, also 159 s zusätzlich, keine Pause. **176 × 3.600 / (273,07 / Tempo + 159)** ergibt rund **1.466 / 2.144 DNA je aktiver Stunde** bei 1× / 2× vor Einmalprämien. Diese zählen erst bei der jeweiligen Schwelle und nur einmal. Der Standard setzt Erfolgsprämien und Zähler des Mixes an, keine vollständigen Planetenversuche. Günstigster nächster Shoprang zuerst. Baum und Shop laufen parallel.

| Aktive Stunden | Punkte A 1× / 2× | Punkte B 1× / 2× | Shopränge beide 1× / 2× |
|---:|---:|---:|---:|
| 1 | 16 / 20 | 16 / 20 | 34 / 38 |
| 10 | 53 / 64 | 52 / 61 | 50 / 50 |
| 25 | 84 / 102 | 78 / 93 | 50 / 50 |
| 50 | 120 / 145 | 106 / 124 | 50 / 50 |
| 100 | 170 / 205 | 142 / 166 | 50 / 50 |
| 150 | 208 / 250 | 168 / 197 | 50 / 50 |
| 200 | 240 / 250 | 189 / 220 | 50 / 50 |

**Punktegrenze** 250 von 380 Rängen (5 × 70 + 30 Hybride). A kostet 250 × (20 + 2.510) / 2 = 316.250 DNA, geschätzt **215,3 / 147,3 h**. B kostet 581.000 DNA, geschätzt **395,8 / 270,7 h**. Bei ±25 % DNA-Rate reicht B bei 2× von 216,6 bis 361,0 h. Das Modell erreicht bei 200 h nur 50 von 100 Shoprängen. Die Zeit zum letzten Kauf und damit zum Gesamtausbau ist unbekannt.

## A/B „Overnight 02“ · nur Testmodus

A bleibt die aktuelle Konfiguration. B lässt sich im GM bewusst aktivieren und auf A zurückstellen. Nur die Testauswahl wird lokal gespeichert. Ränge und Guthaben bleiben erhalten. Ohne Testmodus gilt A.

| Änderung | A → B | Begründung |
|---|---|---|
| DNA je 50 Punkte von 1 bis 250 | immer Faktor 1 → 1 / 1,3 / 1,6 / 1,9 / 2,2 | Ersten Kauf günstig halten, späte Punkte auch bei 2× über 200 h strecken |
| HP pro Rang | 5 → 3 | +50 auf PIPs 80 Start-HP und zusätzliche Festung bei BORK dämpfen |
| Schaden pro Rang | 0,5 → 0,3 | Verstärkt STR und AGI vor den Talentprozenten |
| Beweglichkeit pro Rang | 0,5 → 0,3 | Zusammen mit Schaden +6 statt +10 AGI für PIP |
| Rüstung pro Rang | 0,5 → 0,3 | Starken Vorteil gegen kleine Treffer verringern |

**Separat simuliert** mit `vergleicheAB`, Kampfprofil D, gleiche Ränge, Station, Automatik und Seeds 700–709 wie in der CSV. Je Variante 30/30 Siege. Mediane in Sekunden A → B bei UMA 12,98 → 12,78, PIP 11,74 → 11,58 und BORK 12,45 → 12,32. Schwächere Boni verlängerten diese kurzen Kämpfe nicht. Die Stichprobe belegt keine allgemeine Überlegenheit. Für einen Vergleich der Überlebenschancen wäre eine schwierigere Station aussagekräftiger.

## Sternziele und Laufende · isoliert geprüft

**Konstruierte Testfälle mit echter Auswertung und Buchung** auf Moosmond Leicht, Pflichtstationen erfüllt. Seed 13 mit 600 von 600 s und aktiver Bossheilung ergab Sieg und Zeit (+2). Seed 14 mit 601 s, früher Heilung und passiver Regeneration beim Boss brachte nur den neuen Zusatz (+1). Seed 15 mit 40 s brachte keine neuen Sterne (+0). Einzelboss Seed 16 gab keine Planetensterne. Neuladen und erneutes Abrechnen verdoppelten nichts. Nach dem HP-Kauf blieb das Guthaben bei 2, der Fortschritt bei 3 Sternen. Auch eine bereits geöffnete Galaxie blieb offen.

**Separat simuliert** wurde eine vollständige Expedition mit PIP, Seed 12, GM-Schutz vor Lebensverlust, 159,85 s, drei neue Sterne. Zielzeit folgt der Kampfzeit, auch bei 2×. Die Anzeige unterscheidet „Neu verdient“, „Bereits erreicht“, „Verfehlt“ und „In diesem Modus nicht verfügbar“.

**Automatisiert (Node) geprüft** wurden Berechnungen, CSV-Export und mit minidom die Bedienung und Struktur der Oberfläche. Die Sternzieltests verwendeten 320 × 568 und 1440 × 900 als simulierte Fenstergrößen. Inventar mit Basisdifferenz, Bonusquellen, Krit in Prozentpunkten, Slots, Rängen, XP, Level, Punkten und Wiederherstellung von Pause und Tempo. Laufende mit PIP Seed 1 und getrennten Grenzfällen für tödlichen Treffer, HP davor, tatsächlichen Verlust, Schild, gespeicherte Heilbereitschaft, Lazarus-Rettung, Top-3-Quellen, Übertreffer, Überheilung, Mutationen und Kontrolle.

**Manuell auf Gerät: ungeprüft** – Sicht, Touch und Bedienung auf Handy und Desktop.

## Drei manuelle Testwege

1. **Vergleich starten.** Halte „UMA Blob“ in der Lobby gedrückt und öffne im Game Master „Testkampf“. Wähle Moosmond, Einschlagstelle, leicht, alle Blobs und Profile, Startwert 700 und 10 Seeds. Tippe auf „Serie starten“, dann „CSV exportieren“.
2. **Kosten vergleichen.** Öffne im Game Master „Fortschritt“ und wähle erst „DNA / Zeit“, dann „A/B · Overnight 02“. Schalte den Testmodus ein, tippe auf „B aktivieren“, vergleiche den ersten Kauf und wähle „Zurück zu A“.
3. **Lauf nachvollziehen.** Wähle im Testprofil Moosmond → Leicht → „Planetenversuch starten“ → Blob → „Los“. Öffne per C oder Porträt einen Wert, schließe mit × und spiele weiter. Klappe am Ende „Letzte 10 Sekunden“, „Was hat mein Build gebracht?“ und „Sternziele“ auf.

## Abschlussprüfung · automatisiert (Node) geprüft · Node 25.9.0

Nach der CSV-Rundung waren `testkampf-check`, `testkampf-ui-check`, `pnpm typecheck` und `pnpm build` erneut grün. Alle 132 Datenzeilen wurden mit den ursprünglichen Werten abgeglichen.

31 Werkzeuge einzeln mit `node tools/<Name>.mts` ausgeführt, **24 grün, 7 fremde Prüfungen rot**. Dazu Typprüfung und Bau. Die Tabelle nennt den letzten Stand je Prüfung. Kein vollständiger Durchlauf aller übrigen Projekttests.

| Prüfung | Ergebnis | Befund |
|---|---|---|
| `pnpm typecheck`, `pnpm build` | grün | Vite warnt vor großen Dateien und dem zugleich statischen und dynamischen Import von boss.ts |
| testkampf-check, testkampf-ui-check, fortschritt-check, fortschritt-ui-check | grün | Sim-Abgleich, Seed-Reihen, Export, Budget, A/B und isolierte Speicher |
| inventar-check, runverstehen-check, sternziele-check, overnight01-check | grün | Inventar 156/156, Laufende, Buchung, Galaxien 123/123 |
| skilltree-check | erst rot, jetzt grün | Nach Korrektur 130/130 |
| helden-check, sim-check, kampfanalyse-check, pois-check | grün | Helden 56/56, Kampfanalyse 134/134 |
| lobby-check, lobby-run, dna-check, ablauf-check, endbild-check, beenden-check, kampf-hud-check | grün | Einschließlich Ergebnis, HUD und Rückkehr zur Lobby |
| evolution-check, erfolge-check, karte-check, karte-spiel-check | grün | 115, 21, 115 und 225 Einzelprüfungen |
| gm-run, gmseiten-check | rot · fremd | Erwartung von neun Arten, Artefaktmatrix, Abbruch bei `join` und Meldungen zu offenen Ereignislistenern, GM-Seiten 299/314 |
| gmtest-check | rot · fremd | Abbruch in Zeile 371 bei `ev.some(signs[part])` mit fehlender Funktion. Die bekannte spätere `loseLife`-Quellprüfung wurde hier nicht erreicht |
| gmlive-check | rot · fremd | 143/144, Handy-Liste mit Bildern und Wirkungen |
| gegner-ki-check | rot · fremd | 49/50, erwartet zehn Gegnertypen, Katalog enthält 70 |
| overnight-check | rot · fremd | 54/56, erwartet 13 Mutationen und 130 Erfolge, aktuell 96 und 379 |
| levelup-karten-check | rot · fremd | Acht Fehler bei grünen Wertzeilen passiver Karten, darunter Kryokern und Resonanzohr |

**Eigene Korrektur** in `src/game/sim.ts`. Der direkte Lazarus-Test ruft `downBlob` ohne Trefferdaten auf. Die Laufanalyse schrieb dabei in einen fehlenden Eintrag. Sie markiert Rettung oder Tod jetzt nur bei vorhandenem Treffer. Kampfregeln bleiben gleich. Skilltree, Laufanalyse, Testkampf, Sternziele, Simulation, Typprüfung und Bau wurden danach erneut geprüft. Nach der Korrektur ergab die Wiederholung aller 132 Läufe eine bytegleiche ungerundete CSV. Die fremden Fehler blieben unberührt.

**Offen und ungeprüft** bleiben echte Bedienzeiten, langfristige DNA-Raten, spätere Zielerfolge, der Einfluss stärkerer Builds auf Wiederholungen und die tatsächliche Zeit zum Gesamtausbau. Aus den Botläufen folgt keine Aussage über echte Spieler.
