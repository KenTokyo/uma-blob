# Gespräch 4 (Lowkey): UMA-Kreaturen – Lowkeys eigene Gegner

Dieses Gespräch sammelt **alle Kreaturen-Ideen von Lowkey**. Jede Kreatur kommt als neuer Gegner ins Spiel und ist danach über ihre **sechs Eigenschaften – Kopf, Körper, Rücken, Hand, Füße, Spezial** – in der Alien-Werkstatt von Hand veränderbar (dieselben sechs Plätze wie in Gespräch 1).

Lowkeys Worte: „Das wird das individuelle UMA gespräch. hier kommen alle meine ideen von kreaturen hinein die dann anschließend auf der basis ihrer 6 eigenschaften manuell verändert werden können. DIe 6 eigenschaften waren: Kopf, Körper, Rücken, Hande, Füße und SPiezial. entnehme den entwurf für den nächsten genger aus deem beigefügten bild“

Dauer: etwa 0 Minuten (fertig)

## Improved prompt

Baue Lowkeys Entwurf **„Nippelzwicker“** (UMA-Kreatur, Typ „Scharfblicker“; Entwurfsbild: `docs/aufgaben/kreaturen/nippelzwicker.jpg`) als sechste Gegnerart in AlienBlob.

**Aussehen (nach Bild):** rot-oranger, weicher Körper. Großer runder Kopf mit zwei kleinen Löchern oben, zwei riesige, hohle Augen mit gelb leuchtender Hypnose-Spirale; ein geringelter Rüssel seitlich am Kopf; zwei sehr lange, dünne Arme, jeder endet in einer Zwicker-Hand mit genau zwei Fingern (helle Krallenspitzen); schmaler Hals, birnenförmiger Bauch mit kleinen Nippeln; winzige Mini-Füße. Silhouette: großer Kopf, weit ausgestreckte Arme.

**Bewegungen:** Idle (aufmerksam, starrer Blick, Spiralen drehen), Gehen (humpelig, wackelig), Angriff (präziser Greif-Zwick mit langem Arm), Spezial Hypnoseblick (Augen glühen auf, Ringe), Treffer (taumelt, Blick bleibt fixiert), Tod (erschlafft, Augen erlöschen).

**Kampf (nach Gameplay-Notizen):** sieht dich aus großer Entfernung (wird früh wach), sehr langsam und unbeholfen (Mini-Füße), große Reichweite durch die langen Arme, Spezial **Hypnoseblick**: fixiert dich und blendet kurz bzw. erlaubt einen besonders weiten, präzisen Zwick. „Gefährlich, wenn er dich erst im Blick hat.“

**Sechs Eigenschaften:** Seine Merkmale sind seine Werks-Einstellung in den sechs Plätzen und damit in der Werkstatt änderbar, abwählbar und auch anderen Aliens anlegbar: Kopf = Hypnoseaugen, Körper = Nippelbauch, Hand = Zwicker-Hand (lange Arme), Füße = Mini-Füße, Spezial = Hypnoseblick. Rücken zeigt das Bild nicht → ab Werk frei (Lowkey kann eine Idee nachreichen).

**Varianten (nach Bild):** Hypnose-Variante (lila, stärkerer Blick, blendet mehrere), Blutungs-Variante (zwickt hart, Blutung), Elite-Variante (gold mit Krone, mehr Reichweite, wachsamer, zäher). Farben je Gebiet: Standard/Pilzfeld rot, Sumpf grün, Kristall lila, Salzsteppe blass, Thermal orange.

Grenzen: Handy zuerst und flüssig; Klänge nur aus vorhandenen Dateien; F2-KI-Chat bleibt; `pnpm typecheck`, `pnpm build`, `pnpm check` müssen durchlaufen. Nichts committen.

## Schritte

- [x] Der Nippelzwicker lebt und kämpft wie im Entwurf: Hypnoseaugen, Rüssel, lange Zwickarme, Nippelbauch, Mini-Füße, eigene Bewegungen, Hypnoseblick — neue Art in data.ts, eigener 3D-Körper + Animationen, Merkmale als Werks-Slots (MODS), sim.ts, Gruppen in Gebiet 1, UMA-Dex, Bild in icons.ts
- [x] Teile tauschen: seine Eigenschaften passen an die anderen Aliens, und die alten Werkstatt-Teile passen an ihn — 3D in modparts.ts für beide Richtungen
- [x] Varianten und Farben zum Auswählen: Hypnose, Blutung, Elite, „Gemischt“ und die fünf Gebiets-Farben — Werkstatt, neuer Hand-Eintrag Blutzwicker an allen sechs Arten

## Kreaturen in diesem Gespräch

1. **Nippelzwicker** (Scharfblicker) – Entwurf `docs/aufgaben/kreaturen/nippelzwicker.jpg` – spielbar in Gebiet 1 (drei Gruppen), Vorschau `docs/ansehen/nippelzwicker.png`, Teile `teile-nippel.png`/`teile-uma.png`, Varianten und Farben `nippel-varianten.png`; Rücken ab Werk frei (wartet auf Lowkeys Idee)
