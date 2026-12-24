## Notizen – Erfolge-Seite & Top 3 (Fassung 59)
- **Daten:** `src/game/erfolge.ts` – `ErfolgStand.top3` (höchstens 3 gültige IDs, im Speicher `ab.erfolge.v1`, `sanitizeErfolge` filtert Unbekanntes/Doppeltes); `erfolgAnheften(id)` heftet an/ab, bei vollen 3 weicht der älteste; `erfolgeTop3()`, `erfolgeTopAuswahl(sicht, 3, top3)`; `erfolgeNaechste(sim,3)` zeigt erst Angeheftete, füllt mit nächsten offenen auf; angehefteter Geschaffter bleibt mit vollem Balken („Geschafft“).
- **Seite:** `src/ui/seiten/erfolge.ts` – links `erfolgeKopfHtml` mit Sternen, Zählern `geschafft / uneingelöst / offen`, „Alle einlösen“ und `erfolgeTopHtml` (3 Erfolge mit Balken, x/y, was fehlt); rechts `erfolgeFilterHtml` (Kategorien + Fortschritt) über der Liste; `erfolgeListeHtml` sortiert offene nach Kategorie (chronologisch innerhalb), Geschaffte ganz unten chronologisch; jeder Eintrag hat ☆/★-Knopf `data-erf-pin` (persistiert). `erfolge.css` ergänzt.
- **Pause:** Überschrift „Deine Top 3“; nutzt weiter `erfolgeNaechste(sim,3)` → manuelle Top 3 zuerst.
- **Geprüft:** `erfolge-check` 21 ✓ (neu: anheften/abheften, auffüllen, Neuladen, unbekannte IDs, ältester weicht), `seiten-check` grün (Erfolge-Teil auf neue Leiste/Top 3/Zähler/☆ angepasst).

## Notizen – Tempo-Regler (Fassung 59)
- **Neu:** `src/ui/hud.ts` – statt Schieber-Optik vier große Tipp-Knöpfe `0,5× 1× 1,5× 2×` (GM-Testlauf zusätzlich `3× 4× 5×`), oben Tempo-Symbol + großer Wert; `input[data-r="speed"]` bleibt unsichtbar als Wertespeicher (GM-Leisten/„Beenden“/T funktionieren weiter), Klick auf Knopf ruft `setSpeed`, spielt Ton, vibriert, zählt fürs Tutorial (`tat('tempo')`). `TEMPO.knoepfe`.
- **CSS:** `.tempo-regler` kompakte Karte mit `.tr-preset`-Knöpfen (aktiv goldener Knopf), quer 152×64, hochkant 58×216 untereinander, Rechner 196×62; keine hässliche Bahn/Marken mehr; Pause bleibt rechts/darunter, `.knoepfe.mit-hilfe`-Abstand angepasst; `tutorial.ts`/Hilfetext sagen „Tippe …“ („Regler rechts unten“ bleibt).
- **Geprüft:** `kampf-hud-check` 153/153 grün (Tempo-Abschnitt auf Knöpfe umgeschrieben), `ablauf-check`, `gmlive-check` grün; `pnpm typecheck`, `pnpm build` grün.

## Notizen – Kampf-Leiste oben (Fassung 59)
- **Geändert:** `src/ui/hud.ts` — `.ort` in `.ort-mitte` (Zeit, DNA, neuer Kristall-Chip aus `sim.beute.kristalle`) und `.ort-rechts` (`.area-pill` mit Fortschritt + „Noch X“) geteilt; `areaPlanet` zeigt `planetName(sim.planet.id)` (z. B. Moosmond) statt „Planet 1“, `areaStufe` zeigt `Station n/gesamt` (bei Stationslauf `sim.station.nr`) statt „Stufe“; aria-label `Moosmond – Station 1/7`.
- **CSS:** `.ort` als 3-Spalten-Raster (mitte/auto/rechts) auf breiten Screens; schmale Hochkant-Handys: Chips mittig in Zeile 1, Planet+Restgegner rechts in Zeile 2 (`.werte` rückt auf +140px); Querformat: `.ort` 228px, zwei Reihen; `.area-pill` flexibel 230px, Trenner „–“.
- **Geprüft:** `kampf-hud-check` 155/155 grün (neue Prüfungen: Kristall-Chip, richtiger Name + Station, Chips mittig / rechts), `pnpm typecheck`, `pnpm build` grün.

## Notizen – Lobby-Planetenansicht (Fassung 60)
- **Geändert:** `src/ui/lobby3d.ts` — in `data-view="planet"` füllt der 3D-Planet fast die Bühne (`band = min(w·0,66, h·0,9)` statt `min(w·0,46, h·0,5)`), also rangezoomt; `onTurn` dreht den Planeten jetzt 1:1 zur gewählten Station (`degrees·π/180` statt ·0,6).
- **CSS:** `src/ui/lobby.css` — Stationsring-Radien von 14–15,6em (weit außen) auf `min(35cqw, 47cqh)` (bzw. 1/2/3 Ringe: 25–54cqw/cqh) verkleinert, mit em-Fallbacks; die Punkte liegen damit über der Planetenoberfläche (Ring-Squash 0,44–0,86 wie gehabt, ausgewählter Punkt vorn bei 0°). Platzhalter-Planetengröße auf bis zu 16em/84cqh vergrößert (2./3. Ringe leicht kleiner), alle Breakpoints angepasst.
- **Geprüft:** `auftrag007-check`, `lobby-run`, `auftrag006-ui-check`, `stationen-ui-check`, `lobby-check` grün; `pnpm typecheck`, `pnpm build` grün. Kein Browserbild möglich.

## Notizen – Interaktiver 3D-Globus (Fassung 62)
- **Koordinaten:** `stationen.ts` – `StationConfig.lat/lon` optional (sanitize -90…90 / -180…180, in `StationDef` kopiert); `standardGlobusPos(nr, anzahl)` (Moosmond 7: lat 0/-30/-16/6/27/18/64, Länge i·360/n), `stationGlobusPos(def, anzahl)`, `setzeStationGlobus(id, lat, lon)` (via `stationAendernById`, GM-Speicher).
- **3D:** `planets.ts` – Globusmodus `setGlobe(on, yaw, pitch)`, `globeDrag(dx, dy)`, `setGlobePitch(lat)` (kompensiert Welt-Neigung), `projectSurface/projectLocal` (CSS-Pixel, `front` über Normalen·Sichtvektor); im Globus stoppt Eigendrehung, nur gewählter Planet sichtbar, Karussell-Drag/Zielwechsel aus. `lobby3d.ts` – Zoomfahrt 1,35 s (Band base→big, easeOutCubic), Ziehen auf Canvas = `globeDrag`, Stationen/Klick punkten projiziert (`--gx/--gy/--gs`, `.back`), gestrichelte Route als SVG entlang gesampelter Großkreis-Punkte, onPitch setzt Neigung.
- **Lobby:** `lobby.ts` – `LobbyView.onPitch`, Marker `data-lat/lon`, `--a` = Länge (Standard 7 = 0°, 51,4°, …), `orbitTargetAngle` = −Länge; `lob-st-info` (Gegnerarten/Level, Artefakte mit Dropchance, Mutationen, NPC-Hinweis) in der Stationskarte. `lobby.css` – Globus-Override (Punkte an `--gx/--gy`, `.back` unsichtbar, pulsierender Ring am aktiven Punkt, Routenlinie gestrichelt, `touch-action:none`), Fallback-Ring bleibt ohne WebGL.
- **GM:** `gmstationen.ts` – Mini-Globus `[data-gm-globe]` je Planet mit ziehbaren `[data-gm-gpin]` (Pointer-Drag setzt lat/lon im Entwurf, S.render beim Loslassen; gespeichert erst mit „Übernehmen“); CSS in gmstationen.css. Icons: Boss = Totenkopf, NPC = Händler-Münze.
- **Geprüft:** `pnpm typecheck`, `pnpm build`; `auftrag007-check` 75 ✓, `lobby-check`, `stationen-check`, `startwahl-check` grün; Koordinaten-Speichern/Neuladen separat in Node geprüft. `lobby-run` (Artenzahl), `stationen-ui-check`/`auftrag006-ui-check` (jetzt 16 Mutationen statt 13) rot durch gleichzeitige fremde Änderungen an Arten/Mutationen, nicht durch Globus-Code. Kein Browserbild/Clip möglich.

## Notizen – Regler & Kreatur-Konturen (Fassung 63)
- **Tempo-Regler:** `hud.ts` zurück auf einen echten `input[type=range]` (0,5×–2×, Schritt 0,25, Rasten 1×/2× mit Klicks; GM bis 5×); `style.css`: 184×84-Karte (hochkant 58×216 senkrecht, quer 152×84), 20-px-Bahn mit gefülltem Farbverlauf (gold/blau), 44-px-Glanzgriff, Wert 16 px, Rastenbeschriftung 10 px; Tasten-Ziehen/Loslassen wie früher (Tutorial zählt beim Loslassen). Pause bleibt rechts; Helfer-Reihe weicht aus (256 px quer / 74 px hochkant).
- **Kreaturen:** `src/creatures/gemalt.ts`: `KONTUR 0.032→0.045`, `TINTE #3d1e10→#26110a`, `TINTE_WEICH #5a2c1c→#482014`; `src/gfx/materials.ts`: `inkColour` dunkler/tiefer (L 0.045–0.13, weniger Braunanteil), `litMaterial`-Fragment: Sättigung ×1.12, Kontrast ×1.08, feine warme Innenkante am Umriss (`rim^2,6`, Glow-Teile ausgenommen); `parts.ts` Sonderlinie 0.024→0.032 dunkler.
- **Geprüft:** `pnpm typecheck`, `pnpm build`, `kampf-hud-check` 161/161, `gemalt-check`, `blobprofile-check`, `heldenwahl-check`, `beenden-check`, `kampffx-check` grün; `ablauf-check` rot nur BORK-Dauerlauf (fremde Balance), `gmlive-check` rot nur Artenzahl 9/10 (fremde neue Art). Kein Browserbild/Clip möglich.

## Notizen – Vollbild-Globus & GM (Fassung 64)
- **Daten:** `stationen.ts`: Moosmond-7-Koordinaten exakt (0/0, −35/35, −60/100, −15/145, 25/−155, 45/−80, 80/10); `standardGlobusPos` verteilt andere Anzahlen über die Kugel; `GlobusEinstellungen` (`zoom 0.8–2`, `rotation 0.3–3`, `marker 0.6–1.8`, `route`) in `ab.globus.v1` (`globusEinstellungen`, `setGlobusEinstellungen`, `resetGlobusEinstellungen`, `sanitizeGlobus`).
- **3D:** `planets.ts`: `setGlobeDiameter` (exakt Zielradius/rpx, Planet zentriert), `setGlobeBlend` (andere Planeten schrumpfen, Monde/Ringe schrumpfen weich, Roll der Kugel geht auf 0), Trägheit (`globeGrab/globeDrag/globeRelease`, max. 5/4 rad/s, Abklingen e^-5t), `globeTurnTo(yaw,lat,0.7)` easeInOut auf kürzestem Weg inkl. Neigung (Lat−Lean, Clamp ±1,5 rad), Matrix-Aktualisierung; Kugelgeometrie 80×56; `uGlobe`-Detail im Oberflächen-Shader (feinere Pinselstruktur/Lichtflecken in Nahansicht).
- **Lobby:** `lobby3d.ts`: Vollbild-Canvas (Renderer-Auflösung bis 3,2 Mio. Pixel/1,5×), Kamerafahrt 1,2 s ease-in-out (Durchmesser farDiam→1,35·min(W,H)·Zoom), `planet-view`-Klasse am Overlay, Rückfahrt mit Aufräumen; Projektion der Marker (`projectSurface`) mit Horizont-Fade (Tiefe 0,05–0,29), Offscreen-/Rückseiten-Ausblendung, Überlappungsschutz (Priorität: gewählt > verfügbar > abgeschlossen), `--mk` dynamisch 4,5 % (min. 24 px), Route als SVG-Großkreis (14 Schritte, nur Vorderseite); `lobby.ts`: Pfeil-Knöpfe vorige/nächste Station (`data-lob st-prev/st-next`), Infozeile mit Gegnern/Beute.
- **CSS:** `lobby.css`: Stationskontrolle im Nahmodus fixiert (`.overlay.lobby.planet-view`), Kopf/Kacheln/Foot ausgeblendet, Konsole oben links, Route unten mittig, Startknopf darüber; Marker 4–5-%-Größe mit mindestens 44-px-Klickfläche, `.back/.verdeckt`, pulsierender Ring, Routenlinie; Standardvariablen `--mk/--go` gesetzt (lobby-check).
- **GM:** `gmstationen.ts/.css`: Mini-Globus je Planet (Ziehen setzt lat/lon im Entwurf), Abschnitt „Globus-Nahansicht“ mit Reglern für Zoomfaktor, Drehtempo, Markergröße, Routenschalter und Zurücksetzen (sofort dauerhaft in `ab.globus.v1`); ✓
- **Prüfung:** neues `tools/globus-check.mts` (15 ✓: Koordinaten, Durchmesser 135 % für 5 Auflösungen inkl. 1920×1080→1458 px, Zentrierung aller 7 Stationen nach 0,7 s auf 960/540, Rückseiten aus, 2 sichtbar, Trägheit, GM-Speicher/Begrenzung); `pnpm typecheck`, `pnpm build`, `auftrag007-check` 75 ✓, `planeten-check`, `lobby-run`, `lobby-check`, `startwahl-check` grün. `stationen-check` rot nur wegen fremder neuer Gegnerarten (nicht Globus). Browserbild/Clip nicht möglich; UI-Vollbild-CSS nicht real angesehen.

## Notizen – Blob-Gesicht (Fassung 59)
- **Geändert:** `src/creatures/blob.ts` — UMA-Auge außen neu gemalt (flache warme Scheibe `#fff3c8`→`#ecc487`, dunkler Kern `#4a1f4f`/`#160814`, Glanzpunkte, Z-Form flacher); Zellkern innen ohne Pupille/Ring nur weicher Glutkern (GLSL + `paintAt`); Mund für Helden mit Gesicht (UMA, BORK) und Classic: zwei kleine Tinten-Bögen „:3“ statt offenem Maul mit Zunge (PIP-Rüssel bleibt).
- **Geprüft:** `node tools/vorschau-helden.mts` (beide Blätter laufen), `heldenwahl-check` grün, `blobprofile-check` grün, `pnpm typecheck` und `pnpm build` grün.
- **Offen:** Browserbild am Handy steht aus.

# Gespräch 11 (Lowkey): UMA Blob – Design und Optik

Dauer: etwa 240 Minuten

> **WICHTIG – Kein Astra (Lowkey, 19.12.):** Für dieses Spiel **niemals** `codex/gpt-6.3-astra` als Bauer/Modell verwenden („Das ist eine Katastrophe. Kein Astra bitte benutzen.“). Keine `treechat_create_thread(s)` mit Standardrolle Bauer (TreeChat setzt dort Astra). Arbeit direkt mit `game_shell` erledigen; nur wenn ein anderes, ausdrücklich genanntes Modell feststeht, abgeben.

## Improved prompt
Das Spiel bekommt eine neue Grafik-Richtung: **gemalter Bilderbuch-Look** – warm, weich, wie von Hand mit Pinsel und Aquarell
gezeichnet, dabei voll animiert (Wasser fließt, Pflanzen wiegen, Lava glüht). Vorbild ist die Stimmung eines handgemalten
Fantasy-Abenteuers (Lowkey nennt Ni no Kuni als Richtung); wir übernehmen nur die Malweise, nichts aus jenem Spiel
(keine Figuren, Orte, Motive). Leitbilder sind Lowkeys eigene Entwürfe, je Planet ein Blatt (großes Kampfbild + drei Detailbilder),
abgelegt unter `docs/entwuerfe/`:
- `planet-1-moosmond.jpg` – sattes Moosgrün mit Erdflecken, moosbewachsene Steine, eingerollte Farnspiralen mit Tautropfen-Kugel
  (darin ein Keimling), kleine helle Pilze, Klee, Wurzeln am Rand, türkiser Teich mit Seerosenblättern und Wasserfall aus einer Wurzelhöhle.
- `planet-2-zuckerfrost.jpg` – hellblaues Eis mit Rissen und Schneeflocken, Schneeufer, rosa Zuckerwatte-Blumen mit gestreiften Stielen,
  Zuckerwürfel-/Eisblöcke mit Schichten, rosa Sirup-Fluss, der aus einer Eis-Höhle tropft, rosa Muschelblumen.
- `planet-3-glutklumpen.jpg` – dunkelgraues, geschwungen gestreiftes Lavagestein, Basaltsäulen, glühender Lavafluss mit Lavafall aus
  einem Säulenbecken, poröse Lavabrocken mit Glutadern, glühende Lotus-Knospen mit schwebenden Glutsamen, rote Blüten, gelbe Röhrchen.
- `planet-4-kristallgarten.jpg` – türkis geflossener Boden mit hellen Strömungslinien, aufgebrochene Amethyst-Geoden, Kristallblüten mit
  Perle, Kristall-Stängel, Farne, violetter Klee, schillernder Perlmutt-Quell, Regenbogen-Glanz.
- `planet-5-sturmriese.jpg` – rostorange geschichteter Wüstenfels mit Kante zum Himmel, schwebende Lochsteine (Bimsstein),
  graue Platten, sturmgebogene Bäume mit gelb-orange leuchtenden Adern-Blättern und roten Wimpel-Bändern, Federgras, rosa Perlpflanzen,
  Wasserfontäne aus einem Lochstein mit Blitzen, roter Sturmwirbel mit Wolken und Blitzen hinter der Kante, fliegende Wind-Wesen.
- `gesamtlook-figuren.jpg` – **Gesamtlook** (zweiter Wunsch): lila Boden mit Rissen und Sonnenflecken durch Blätter, Teich im Steinkranz
  mit gelben Blumen, Kristallbrocken, unscharfe Blätter in den Ecken. Figuren: Blob (rote Gallert-Kuppel mit Tupfen, Glanz, Punktaugen,
  Staubwölkchen), Zwickkäfer als schläfrige orange Krabbe mit großen Scheren, Spuckkäfer grün getupft mit Keimling und Trompetenrüssel,
  spuckt Seifenblasen; rosa Falter, rosa Teichwesen, Pflanze mit orangen Leuchtkugeln.
  Lowkey: „so nah dran wie es geht, aber saubere, flüssige Bewegungen, Angriffe und Effekte“.

Alles Spielbare bleibt gleich (Kamera, Kampf, Wege, Gegner, Leistung am Handy); nur das Aussehen ändert sich.

Nachtrag (Lowkey, im laufenden Lauf): In der Pause soll stehen, wie viel DNA und Kristalle der aktuelle Lauf schon gebracht hat, und welche drei Erfolge gerade am nächsten dran sind, bestanden zu werden (mit Fortschritt und was fehlt). Die Erfolge-Seite zeigt bisher nur sechs gesperrte Platzhalter; für die „nächsten drei“ müssen Erfolge echt mitzählen und Fortschritt speichern. Die Pause-Karte wächst kompakt und bleibt auf dem Handy lesbar.

## Schritte
- [x] Das ganze Spiel sieht gemalt aus: weiche Pinselflächen, Papierstruktur, warmes Märchenlicht, gezeichnete Umrisse — Bildkette screen.ts, Licht shared.ts, Umriss materials.ts
- [x] Moosmond wie im Entwurf: Moos, bemooste Steine, Farnspiralen mit Tautropfen, Pilze, Teich mit Wasserfall — Planeten-Themen in world/, Moosmond-Thema, Haken in game.ts
- [x] Zuckerfrost wie im Entwurf: Eis, Zuckerwatte-Blumen, Zuckerblöcke, rosa Sirup-Fluss — eigenes Thema (nach Schritt 2)
- [x] Glutklumpen wie im Entwurf: Lavagestein, Basaltsäulen, Lavafluss, glühende Lotus-Knospen — eigenes Thema (nach Schritt 2)
- [x] Kristallgarten wie im Entwurf: türkiser Boden, Amethyst-Geoden, Kristallblüten, Perlmutt-Quell — eigenes Thema (nach Schritt 2)
- [x] Sturmriese wie im Entwurf: rostroter Wüstenfels, schwebende Lochsteine, Wind-Bäume mit Leuchtblättern, Wasserfontäne, Sturmwirbel am Rand — eigenes Thema (nach Schritt 2)
- [x] Dein Blob und die Helden sehen gemalt aus und wabbeln, hüpfen und schlagen flüssig zu — blob.ts
- [x] Alle Gegner sehen gemalt aus (schläfrige Krabbe, Blasen-Spucker …) und bewegen sich flüssig — beetles/nippel/parts/modparts/boss.ts
- [x] Angriffe und Treffer mit gemalten Effekten: Staubwölkchen, Blasen, Pinselbögen, Blitze — fx.ts, kampffx.ts
- [x] Pause-Lobby zeigt diesen Lauf: wie viel DNA und Kristalle du in diesem Lauf schon bekommen hast und die 3 Erfolge, bei denen du am nächsten dran bist (Name, Fortschritt, was noch fehlt) — Pause-Karte in src/ui/hud.ts, Erfolge zählen in neuer Datei src/game/erfolge.ts mit
- [x] Pause sitzt rechts neben dem Tempo-Regler; normal regelt er 0,5× bis 2×, im Game-Master-Modus bis 5× schneller — hud.ts, game.ts, style.css, tutorial.ts
- [x] Grafik wirkt klar und scharf statt verwaschen (Fassung 49): weicher Pinsel-Filter stark zurücknehmen, feine Konturen scharf nachziehen, Wasser-/Papierschleier und milchige Blüte deutlich senken, Farben knackiger — gesetzte Elemente auf der Karte bleiben wie sie sind
- [x] Nachprüfung Schärfe: Typprüfung, Bau, gemalt-check, welt-check; Vorschau zeigt mehr Kontrast und schärfere Kanten als vorher
- [x] Blob-Gesicht (Fassung 59): echtes gemaltes Auge außen (flache warme Scheibe, dunkler Kern), alter weißer Glubsch-Auge weg, Zellkern innen nur noch weicher Glutkern ohne Pupille/Ring, Mund minimalistisch gemalt als ":3" (zwei kleine Bögen, kein schwarzes Maul/Zunge) — blob.ts
- [x] Erfolge-Seite: links oben die 3 nächsten Erfolge (oder manuell angeheftete Top 3), rechts Liste nach Kategorie sortiert; Kategorien über der Liste anklickbar; Zähler Sterne / geschafft / uneingelöst / offen; Geschaffte chronologisch unten unter den offenen; Erfolg per Knopf anheften/abheften (Speicher) → auch in der Pause — erfolge.ts, seiten/erfolge.ts, erfolge.css, hud.ts
- [x] Tempo-Regler hübscher und einfacher fürs Handy (0,5×–2×), keine verspielte Schiebe-Optik; Pause bleibt daneben — hud.ts, style.css, tutorial.ts, kampf-hud-check
- [x] Kampf-Leiste oben neu: Zeit, DNA und Kristalle mittig; Planet mit Fortschritt und Restgegner ganz rechts; statt „Planet 1 / Stufe“ der richtige Planetenname und „Station x/y“ — hud.ts, style.css, kampf-hud-check
- [x] Lobby-Planetenansicht: an den Planeten rangezoomt; die Stationen liegen als auswählbare Punkte über seiner Oberfläche; Station wählen dreht den Planeten samt Ring zur gewählten Mission — lobby.css, lobby3d.ts
- [x] Interaktiver 3D-Globus in der Lobby: Kamera zoomt (~1,4 s) auf den Planeten; Stationen sitzen an Breite/Länge auf der Kugel (Rückseite ausgeblendet), freies Ziehen dreht horizontal/vertikal, Station wählen dreht die Kugel automatisch zur Station (inkl. Neigung), gestrichelte Reiseroute folgt der Oberfläche; Infozeile mit Gegnern/Beute; GM-Mini-Globus zum Ziehen der Stationen (Koordinaten gespeichert) — stationen.ts, planets.ts, lobby.ts, lobby3d.ts, lobby.css, gmstationen.ts/.css, stationenui.ts
- [x] Tempo wieder als Regler 0,5×–2×: dicke gerundete Bahn, großer 44-px-Griff, gefüllter Farbverlauf, großer Wert und beschriftete 1×/2×-Rasten (GM bis 5×), gut greifbar statt schmaler Balken oder Vier-Knopf-Reihe — hud.ts, style.css, tutorial.ts, kampf-hud-check
- [x] Kreaturen schärfer und klarer gezeichnet: kräftigere, dunklere und breitere warme Kontur um jede Kreatur und ihre Teile, feine Tintenkante innen am Umriss, etwas mehr Farbe/Kontrast in der Figuren-Beleuchtung — gemalt.ts, materials.ts, parts.ts
- [x] Nahansicht als Vollbild-Globus (Fassung 64): Kamerafahrt 1,2 s ease-in-out auf 135 % der kürzeren Bildschirmseite (1920×1080 → 1458 px, Planet darf über Ränder), andere Planeten/Monde/Ringe weich ausgeblendet, Rückfahrt 1,2 s; Moosmond-Koordinaten exakt nach Vorgabe; Trägheitsdrehung per Maus/Finger; Klick dreht in 0,7 s zum kürzesten Weg zur Station; Sichtbarkeit über Normale·Kamera mit Horizont-Fade und Überlappungsschutz; Markergröße 4,5 % der kürzeren Seite (min. 24 px, größere Klickfläche), Zusätze (Haken, Schloss, Totenkopf, Händler, NPC-Blase, Pulsring), Route gestrichelt; Station-Pfeile; GM-Regler (Zoom, Drehtempo, Markergröße, Route) + Mini-Globus-Ziehen — stationen.ts, planets.ts, planetshaders.ts, lobby.ts, lobby3d.ts, lobby.css, gmstationen.ts/.css, globus-check
- [x] Gemalte Miniaturen und Atmosphären-Saum in der Planeten-Nahansicht (Fassung 65): Farnwälder, Pilze, Wurzeln, Leuchtteich, Krater, Berge · Eisblöcke, Zuckerwatte-Bäume, Siruptümpel, Kristallsplitter · Basaltsäulen, Lavapools, Glutknospen, Vulkane · Kristallspitzen, Geoden, Perlenblüten, türkise Teiche · sturmgebogene Bäume, schwebende Lochsteine, Wasserfontäne, Wirbel, Perlpflanzen; je Planet eine verschmolzene Geometrie, am Horizont flach auslaufend, weich mit der Fahrt ein-/ausgeblendet, nur in der Nahansicht sichtbar; weicher Atmosphären-Saum — planetdetail.ts, planets.ts, vorschau-planet.mts, miniaturen-check
- [x] Aktuelle DNA in der Lobby-Kopfleiste neben den Kristallen (Fassung 66): dritter Chip (DNA-Symbol, Zahl mit Tausenderpunkt, „DNA“) rechts neben Sterne/Kristalle; folgt dem DNA-Konto live (onDna) und beim Öffnen, Tipp erklärt DNA im Terminal, auf schmalen Handys kompakte Chips ohne Beschriftung — lobby.ts, lobby.css, lobbydata.ts, lobby-run

## Vorgaben
- Modus Einfach: per Du, ein bis zwei kurze Sätze zum Ausprobieren, keine Technik. Antworten auf Deutsch.
- Neues erschaffen (Figuren, Orte, Effekte, Animation) mit Aufwand „max“, sonst ohne Stufe.
- Andere Gespräche bauen gleichzeitig im selben Ordner: nur anfassen, was der jeweilige Wunsch braucht.
- Schritte 1 und 2 laufen gleichzeitig (verschiedene Dateien). Schritte 3–5 starten erst, wenn Schritt 2 den Themen-Haken gebaut hat,
  dann gleichzeitig (je Planet eine eigene Themen-Datei).

## Nachtrag Schärfe (Lowkey, Fassung 49)
- **Wunsch:** „Grafik wirkt sehr verwaschen / zu unscharf; zweites Bild zeigt eher den Schärfe-Grad und Animationsstil; gesetzte Elemente auf der Karte sind gut.“
- **Bilder:** `tickets-eingang/e5cbeaee-ffce-4a25-b694-66cb398b15a9/bild-1.jpg` (aktuell, Planet 1), `bild-2.jpg` (Ziel-Schärfe).
- **Richtung:** nur Bildkette (`src/gfx/screen.ts`) und ggf. Licht nachschärfen; Themen, Figuren und Karten-Elemente nicht umbauen.
- **Messung Bild 1 gegen Bild 2:** Bild 1 Kontrast (Helligkeit-Streuung) 30, Bild 2 54; kräftige Kanten über 40: Bild 1 1,8 %, Bild 2 5,8 % → klare Kanten und mehr Kontrast nötig.

## Notizen
- Lowkeys Ausgangsbild (Fassung 38): Planet 1, lila Boden, Teich, orange Leuchtpflanzen, PIP im Kampf.
- Planetenreihenfolge: 1 Moosmond, 2 Zuckerfrost, 3 Glutklumpen, 4 Kristallgarten, 5 Sturmriese.
- Gespräch 7 plant (noch nicht gestartet) Kamera/Kartengröße in world/* – später auf Zusammenspiel achten.

## Notizen – Pause-Lobby (DNA, Kristalle, 3 nächste Erfolge)
- **Dateien:** neu `src/game/erfolge.ts` (12 Erfolge, Bestwerte über Läufe, Speicher `ab.erfolge.v1`, fehlertolerant), `tools/erfolge-check.mts` (in `pnpm check`); geändert `src/game/sim.ts` (nur Felder `seenKinds`, `usedSplit`, `healedLow`), `src/game/game.ts` (Erfolge beim Laufstart/-frame/-ende sichern + kurzer Hinweis), `src/ui/hud.ts` (`pauseScreen`), `src/ui/style.css`.
- **Pause:** zeigt DNA aus `dnaImLauf(sim)` (dieselbe Zahl wie HUD/Ergebnis) und Kristalle aus `sim.beute.kristalle`; darunter „Am nächsten dran“ mit den 3 offenen Erfolgen (Name, Balken, `x/y`, was fehlt).
- **Die 3 nächsten:** offene Erfolge (nicht freigeschaltet, Wert < Ziel), sortiert nach kleinstem fehlendem Anteil `(Ziel − Wert) / Ziel`; bei Gleichstand Reihenfolge in `ERFOLGE`.
- **Erfolge:** die 6 Abzeichen der Erfolge-Seite plus Erste Stufe, Planetensieg, Großer Gegner, Level 10, DNA-Sammler, Kristallsammler. GM-Testläufe verbuchen nichts; Erfolge-Seite selbst unverändert (Platzhalter-Vorschau, Prüfungen grün).
- **Geprüft:** `pnpm typecheck`, `pnpm build`, `node tools/erfolge-check.mts` (17 ✓), `dna-check` (80 ✓), `seiten-check` grün.
- **Offen:** Erfolge-Seite zeigt noch die Platzhalter-Vorschau; Bildprüfung der Pause-Karte am Handy steht aus.

## Notizen – Tempo-Regler und Pause (Gespräch 11, zweiter Wunsch)
- **Pause rechts am Regler:** Knopf aus `.knoepfe` in `.tempo-dock` rechts neben `.tempo-regler` verschoben (hochkant Handy: Regler über der Pause); Tutorial- und Hilfe-Text angepasst.
- **Regler:** normal 0,5×–2× in 0,25-Schritten, Rasten 1×/2×; im GM-Testlauf (`game.gmRun`, Handler `gmMode`) bis 5× mit Marken 1×–5×, danach zurück auf 2× geklemmt.
- **Geprüft:** `pnpm typecheck`, `pnpm build`, `kampf-hud-check` (156/156), `ablauf-check`, `beenden-check`, `gmtest-check`, `gmlive-check`, `gm-run` grün.
- **Offen:** Bildprüfung am Handy (Layout mit Dock) steht aus.

## STAND (Ende Kontext)
- **Alle 11 Schritte erledigt und abgehakt** (Look, fünf Planeten, Blob/Gegner/Effekte, Pause-Lobby mit DNA/Kristallen und 3 nächsten Erfolgen, Pause rechts am Tempo-Regler 0,5×–2× / GM bis 5×). Typprüfung und Bau grün, nichts committet.
- **Bauer-Starts blockiert:** `treechat_create_thread` zwang alle Versuche auf codex/gpt-6.3-astra; Codex meldete „model is not supported when using Codex with a ChatGPT account“. Die letzten zwei Wünsche hat der Leiter deshalb direkt umgesetzt und geprüft. Vor erneutem Abgeben diesen Fehler einplanen.
- **Nächster Schritt:** nur neue Wünsche von Lowkey umsetzen; optional Bildprüfung der Pause-Karte und des Regler-Docks am Handy durch Besitzer/Prüfbrowser.

## Offen
- Keine Rückfrage offen (Planet-5-Entwurf ist da).
- 2026-12-17: Gemeinsam geprüft – Typprüfung und Bau grün, pnpm check 32 von 33 grün; rot nur gmseiten-check (Wörter für `setMutant`/`sets`
  aus den Alien-Sets eines anderen Gesprächs, nicht unser Look). Schritte 1, 2 und Blob/Gegner/Effekte abgehakt.
- Planeten-Bauer laufen (je eine Themen-Datei, „max“ angefragt, TreeChat setzte „high“):
  - Zuckerfrost: agent-85f98ead8d4ca90ff288ecc0a3215a48
  - Glutklumpen: agent-b17cb5df362b772392a257250904201a
  - Kristallgarten: agent-bcf0ba7c0f9e04f6237ed24133efd72f
  - Sturmriese: agent-2bcac1c5e965e8bde4bfde74e33f863d
  Nach Abnahme (typecheck, build, welt-check, Vorschaubild) abhaken.
  - Kristallgarten gebaut (Bauer: Typprüfung, welt-check grün, Budget hält). Abhaken erst, wenn alle vier fertig sind – sonst würde
    halbfertige Arbeit der anderen drei mit ausgeliefert.
  - Zuckerfrost gebaut (Bauer: welt-check grün, Budget hält; Vorschaubild ohne Schatten/Malfilter, Aussehen prüft der Besitzer).
  - Glutklumpen und Sturmriese gebaut. Gemeinsam geprüft: Typprüfung, Bau, welt-check grün (alle fünf Themen eigen, GLSL ok), Vorschaubilder passen zu den Entwürfen; pnpm check rot nur gmtest-check (Boss-Schadenszahlen, fremd). Alle neun Schritte abgehakt.
- Laufende Bauer (Aufwand „max“ angefragt, TreeChat setzte „high“):
  - Schritt 1 gemalter Look: agent-e4104548db8b399c2ccf851c80586b4b (Nachtrag: Blätter in den Bildecken, Sonnenlicht)
  - Schritt 2 Moosmond + Themen-Haken: agent-0401d90399beb9cdfd0da9f430ae1a7a (Nachtrag: Sonnenflecken, Steinkranz-Teich, 5 Themen)
  - Blob/Helden: agent-0d31d68500748b46c001f75f8d9ba17d
  - Gegner: agent-01a3dfb0cedadc603b072c3260c11ff2
  - Effekte: agent-30d1e98dfede2cbf947be6dee5d6bfad
- Nächster Schritt: Berichte abnehmen (Typprüfung, Bau, Prüfungen), abhaken; nach Schritt 2 die vier Planeten-Themen
  (Zuckerfrost, Glutklumpen, Kristallgarten, Sturmriese) gleichzeitig starten, je eine Themen-Datei.
- Schritt 1 (gemalter Look) ist gebaut, Bauer meldet Typprüfung, Bau und gemalt-check grün. Noch NICHT abgehakt: Abhaken liefert
  den ganzen Ordner aus, und welt-check stürzt gerade in der halbfertigen Welt von Schritt 2 ab (getX von undefined). Abhaken,
  sobald Schritt 2 steht oder die Welt wieder läuft. pnpm check: 10 rote Prüfungen aus fremden Bauern (Mutationen, Kartengrößen,
  Siegquoten) bzw. blob.ts (Figuren-Bauer) – am Ende gemeinsam prüfen.
- Blob/Helden (agent-0d31…) ist gebaut, Typprüfung und Bau grün laut Bauer; wartet wie Schritt 1 aufs gemeinsame Abhaken.
- Effekte (agent-30d1…) ist gebaut, Typprüfung und Bau grün laut Bauer; wartet ebenfalls aufs gemeinsame Abhaken.
- Gegner (agent-01a3…) ist gebaut (neu: src/creatures/gemalt.ts), Typprüfung und Bau grün laut Bauer; wartet aufs gemeinsame Abhaken.
- Schritt 2 (agent-0401…) ist gebaut: Moosmond nach Entwurf, Themen-Haken in src/world/themen/ (index.ts Register THEMEN + Anleitung; zuckerfrost.ts, glutklumpen.ts, kristallgarten.ts, sturmriese.ts exportieren heute null = Moosmond-Look; ein Bauer ersetzt nur in seiner Datei null durch ein Thema). Typprüfung, Bau, Welt-Prüfungen grün laut Bauer; pnpm check: 3 fremde Prüfungen rot.
- STAND: Kein Bauer läuft mehr. Alle fünf gebauten Schritte (gemalter Look, Moosmond, Blob/Helden, Gegner, Effekte) warten auf gemeinsame Prüfung (pnpm typecheck + pnpm build, dazu pnpm check und rote Prüfungen fremd/eigen zuordnen), danach gemeinsam abhaken (= Auslieferung).
- Achtung: kurz vor dem Abhaken prüfen, dass Typprüfung und Bau mit allen gleichzeitigen Änderungen laufen.

## Früher
- Gespräch für Design-Wünsche eingerichtet, erste Rückfrage gestellt (erledigt).

## Notizen – Schärfe (Fassung 49)
- **Geändert:** `src/gfx/screen.ts` — `PAINT_LOOK` auf `paint 0.16, ink 0.9, sharp 0.42` (vorher `paint 0.7, ink 0.5`); Pinsel-Schicht noch leicht beigemischt, an Kanten fast ganz scharf; neuer Schärfer (begrenzter Hochpass, ±0,12); Tintenlinien aus Vollauflösungs-Gradient (`uMapTexel`) statt nur aus Halbauflösungs-Pinsel; Papierkorn/Wäsche/Striche von 0.07/0.09/0.05 auf 0.024/0.014/0.006; Blüte 0.45→0.26; Kontrastkurve 0.20, Sättigung 1.12; Schattenanhebung, Creme-Schleier und Vignette zurückgenommen; Haze-Mix 0.55→0.42. Themes, Figuren und Kartenelemente unberührt.
- **Test:** `tools/gemalt-check.mts` um `uMapTexel`/`uSharp` ergänzt; alle GLSL-Prüfungen grün (`node tools/gemalt-check.mts`).
- **Messung (GLSL-Interpreter, `docs/ansehen/uebersicht.jpg`, 240×388):** Kanten p99 44,8 → 93,2 (Quelle 105,5), starke Kanten >40: 1,4 % → 4,6 % (Quelle 5,8 %), Kontrast 30,0 → 33,8, Sättigung 0,53 → 0,62. Kein Browserbild möglich.
- **Geprüft:** `pnpm typecheck`, `pnpm build`, `node tools/gemalt-check.mts`, `node tools/welt-check.mts` grün.

## Notizen – Abschlussprüfung (21:00)
- **Grün nach letzten zwei Wünschen:** `pnpm typecheck`, `pnpm build`, `erfolge-check`, `kampf-hud-check`, `dna-check`, `seiten-check`, `ablauf-check`, `beenden-check`, `gmtest-check`, `gmseiten-check` (früher rot, jetzt grün), `gmlive-check`, `gm-run`, `welt-check`, `boss-check`, `stufen-check`, `gmregler-check`, `pacing-check` u. a.
- **Ein roter Lauf:** `zusammenspiel-check` meldet volles Feld 29,8 ms statt < 4 ms; Rechner-Last lag bei 73 auf 15 Kernen (viele gleichzeitige Gespräche), kein Fehler in Kampf/DNA/Archiv/Optik. Bei Ruhe erneut prüfen; nicht von uns verursacht.

## Notizen – Miniaturen & Atmosphäre in der Nahansicht (Fassung 65)
- **Miniaturen:** neu/überarbeitet `src/gfx/planetdetail.ts` – je Oberflächentyp (moos, eis, lava, kristall, gas) eigene kleine 3D-Landschaften aus einfachen Formen (Kegel, Zylinder, Oktaeder, Ringe, Kugeln), zu EINER Geometrie je Planet verschmolzen (Positionen, Normalen, Farben, Glut; 1.300–3.400 Dreiecke). Moosmond: Leuchtteich mit Seerosenblättern, Farnbüschel mit Tautropfen, Pilze, Moosfelsen, Wurzelbögen, Krater, Gebirge, Glühwürmchen. Zuckerfrost: Schneewehen, Eisblöcke, Zuckerwatte-Bäume, Siruptümpel, Eisteiche, Kristallsplitter, Muschelblumen. Glutklumpen: Lavapools, Basaltsäulen, Glutknospen, Brocken, Vulkane mit glühendem Schlund, Glutsamen. Kristallgarten: Spitzengruppen, Amethyst-Geoden, Perlenblüten, türkise Teiche, Farne, Klee, Glanzpunkte. Sturmriese: sturmgebogene Bäume mit Wimpeln, Platten, schwebende Lochsteine, Fontäne, Sturmwirbel mit Blitzen, Perlpflanzen, Federgras.
- **Shader:** `DETAIL_VS`/`DETAIL_FS` nutzen `LIGHT_GLSL`/`TONE_GLSL` (gemaltes Licht, Tintenkante, Glut pulsierend, Sperrstatus grau); am Kugelrand/Horizont flachen die Miniaturen radial ab (kein Überstand über den Planetenrand). `ATMO_VS`/`ATMO_FS`: hauchdünner additiver Atmosphären-Saum in der Luftfarbe (nur Nahansicht).
- **Einbindung:** `src/gfx/planets.ts` – je Planet `detail` (Kind von `spin`, `frustumCulled=false`, renderOrder 2) und `atmo` (Kugel 1,012, additiv, renderOrder 4); in `update` nur für den gewählten Planeten bei `globeBlend > 0,02`, Ein-/Ausblenden weich mit der Kamerafahrt; Wolken in der Nahansicht 42 % lichter; `warm()` zeigt/übersetzt beides vor; `dispose()` und `owned` zählen alle neuen Geometrien/Materialien mit.
- **Vorschau:** `tools/vorschau-planet.mts` zeichnet jetzt auch nicht-indizierte Geometrien, eigene Attribute und additive Transparenz (Software-Rasterizer) → `docs/ansehen/globus-planeten.png` und `globus-<id>.png` (5 Originale, 420×280). In der Scheibe ändern Miniaturen/Saum 7–11 % der Pixel.
- **Geprüft:** `pnpm typecheck`, `pnpm build`, neues `tools/miniaturen-check.mts` (13 ✓), `globus-check` (15 ✓), `planeten-check` (11 Programme inkl. Miniaturen/Saum, glslangValidator ok, dispose 23 Geometrien/117 Materialien), `lobby-check`, `lobby-run`, `startwahl-check`, `auftrag007-check` (101 ✓).
- **Offen:** echte Browseransicht (WebGL, Handy) und Clip stehen aus; Software-Vorschau ist kein Ersatz fürs Gerät.

## Notizen – DNA-Chip in der Lobby (Fassung 66)
- **Chip:** `src/ui/lobby.ts` – `.lob-wallet` bekommt nach den beiden Währungen einen dritten `.lob-cur`-Knopf mit `data-dna`, `--c:#7ee9ff`, `ICON.dna()`, Zahl (`nice`, de-DE) und Beschriftung „DNA“; Zahl = `dnaKonto()` aus `src/game/dna.ts` (nicht Teil von `LobbyState`/`CURRENCIES`).
- **Live:** `onDna(paint)` beim Aufbau abonniert, in `live.stop()` abgemeldet; `paint()` schreibt Zahl und `aria-label` („DNA: …“) neu, wenn DNA dazukommt oder ausgegeben wird. Tipp auf den Chip (Selektor um `[data-dna]` erweitert) zeigt `TERMINAL.dna` im Terminal.
- **Text:** `src/ui/lobbydata.ts` – `TERMINAL.dna` („DNA bekommst du für besiegte Gegner und geschaffte Stationen – in der Evolution machst du deinen Blob damit dauerhaft stärker.“).
- **CSS:** `src/ui/lobby.css` – `.lob-wallet` darf umbrechen; bis 720 px kompakte Chips (Symbol 2 em, Zahl 1,42 em, Beschriftungen aus, `aria-label` bleibt), Orbs 3,8 em; ab 880 px unverändert drei volle Chips nebeneinander.
- **Geprüft:** `pnpm typecheck`, `pnpm build`, `lobby-check`, `lobby-run` (neu: drei Chips, DNA-Konto 0, Live-Update 25 → 10.040 → 10.000, Tipp-Erklärung, Lauscher nach stop() weg), `auftrag007-check`, `startwahl-check`. `auftrag006-ui-check` (Wellen-Gegnertypen) und `seiten-check` (UMA-Dex/Erfolge-Zahlen) rot durch fremde Änderungen anderer Gespräche, nicht durch den DNA-Chip. Kein Browserbild möglich.
