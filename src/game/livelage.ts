/** Die Live-Lage für den Spiel-Chat (Gespräch 1, Schritt 7): solange ein GM-Testlauf läuft, trägt jede Nachricht an uns kurz mit, in welcher Lage sie
 * geschrieben wurde – Planet, Stufe/Welle, Tempo, lebende Gegner, Boss, Unverwundbar, Blob-Leben und Level, und welche Game-Master-Bereiche vom Werk
 * abweichen (nur wie viele Werte je Bereich, keine Daten). src/ui/chat.ts hängt sie in `whereabouts()` an (`where` + „GM live …“, `context.live`).
 * Außerhalb eines GM-Testlaufs gibt `liveLage` null: der Chat bleibt wie er war.
 * Ohne DOM und ohne spiel-kit, damit tools/gmlive-chat-check.mts sie kopflos an echten Sims prüfen kann. */
import { SPECIES, type Species } from './data.ts';
import type { Sim } from './sim.ts';
import { rateText, speedText, stufeText } from './gmlive.ts';
import { currentPlanets, diffSnapshots, FACTORY_PLANETS } from './planetprofile.ts';
import { currentSet, FACTORY } from './encounters.ts';
import { patchOf } from './aliens.ts';
import { currentBoss, currentBosse, FACTORY_BOSS } from './boss.ts';
import { currentBlob, FACTORY_BLOB } from './blobprofile.ts';
import { currentKarten } from './karte.ts';
import { freischalt, sanitizeFreischalt } from './freischalt.ts';

/** was die Lage vom Spiel braucht (src/game/game.ts `Game` hat alles) */
export interface LiveLageGame {
  readonly gmRun: { planet: string; seed: number | null } | null;
  readonly phase: string;
  readonly speed: number;
  readonly paused: boolean;
  readonly sim: Sim;
}

/** die Lage, kurz: nur Zeichenketten und kleine Zahlen (geht so in den Kontext der Nachricht) */
export interface LiveLage {
  planet: string;
  seed: number;
  stufe: string;
  tempo: string;
  spawnrate: string;
  /** lebende Gegner kurz: „Zwickkäfer×3, Spucker×2“ (höchstens sechs Arten, der Rest als „+n“) */
  gegner: string;
  gegnerZahl: number;
  boss: string;
  unverwundbar: boolean;
  blob: string;
  level: number;
  /** je GM-Bereich, wie viele Werte vom Werk abweichen (nur Bereiche mit Abweichung) */
  gmWerte: Record<string, number>;
}

/** der Modus, in dem die Lage mitgeht: ein GM-Testlauf, der Lauf hat begonnen (nicht die Lobby) */
export const istLive = (g: Pick<LiveLageGame, 'gmRun' | 'phase'>): boolean => !!g.gmRun && g.phase !== 'title';

/** wie viele Arten die Gegnerzeile höchstens nennt */
export const GEGNER_ARTEN_MAX = 6;
/** höchstens so viele Werte zählt ein Bereich (darüber „500+“: die Lage bleibt kurz, das Zählen schnell) */
export const WERTE_MAX = 500;

/** die lebenden Gegner ohne den Boss, nach Art gezählt (die meisten zuerst) */
export function gegnerKurz(sim: Sim): { text: string; n: number } {
  const zahl = new Map<Species, number>();
  let n = 0;
  for (const e of sim.enemies) {
    if (!e.alive || e.dummy || e.boss) continue;
    zahl.set(e.sp, (zahl.get(e.sp) ?? 0) + 1);
    n++;
  }
  if (!n) return { text: 'keine', n: 0 };
  const liste = [...zahl].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const teile = liste.slice(0, GEGNER_ARTEN_MAX).map(([sp, k]) => `${SPECIES[sp]?.name ?? sp}×${k}`);
  const rest = liste.slice(GEGNER_ARTEN_MAX).reduce((s, [, k]) => s + k, 0);
  return { text: teile.join(', ') + (rest ? ` +${rest}` : ''), n };
}

/** der Boss in einer Zeile: kein Boss / wartet / kommt / Phase 2/3 · 63 % Leben / besiegt */
export function bossKurz(sim: Sim): string {
  const b = sim.boss;
  if (!b) return 'kein Boss';
  switch (b.state) {
    case 'warten': return `${b.name}: wartet`;
    case 'auftritt': return `${b.name}: kommt`;
    case 'tot': return `${b.name}: besiegt`;
    case 'kampf': {
      const e = sim.enemies.find((x) => x.id === b.id);
      const anteil = e && e.max > 0 ? Math.round((Math.max(0, e.hp) / e.max) * 100) : null;
      return `${b.name}: Phase ${b.phase + 1}/${b.of}${anteil === null ? '' : ` · ${anteil} % Leben`}${b.wandel > 0 ? ' · verwandelt sich' : ''}`;
    }
  }
}

const zaehle = (werk: unknown, jetzt: unknown): number => Math.min(WERTE_MAX + 1, diffSnapshots(werk, jetzt).length);

/** je GM-Bereich, wie viele Werte vom Werk abweichen (0 fällt weg). Ein Bereich, der sich nicht lesen lässt, fehlt – die Lage wirft nie. */
export function gmAbweichungen(): Record<string, number> {
  const out: Record<string, number> = {};
  const bereich = (name: string, f: () => number) => {
    try { const n = f(); if (n > 0) out[name] = n; } catch { /* ein kaputter Bereich hält die Nachricht nicht auf */ }
  };
  bereich('Planeten', () => zaehle(FACTORY_PLANETS, currentPlanets()));
  bereich('Begegnungen', () => zaehle(FACTORY, currentSet()));
  bereich('Aliens', () => {
    let n = 0;
    for (const sp of Object.keys(SPECIES) as Species[]) {
      const p = patchOf(sp) as Record<string, unknown>;
      for (const [k, v] of Object.entries(p)) n += k === 'slots' && v && typeof v === 'object' ? Object.keys(v).length : 1;
    }
    return n;
  });
  bereich('Boss', () => {
    let n = zaehle(FACTORY_BOSS, currentBoss());
    for (const b of currentBosse().slice(1)) n = Math.min(WERTE_MAX + 1, n + zaehle({}, b));
    return n;
  });
  bereich('Charakter', () => zaehle(FACTORY_BLOB, currentBlob()));
  bereich('Karten', () => Object.values(currentKarten().karten).filter(Boolean).length);
  bereich('Freischaltungen', () => zaehle(sanitizeFreischalt({}), freischalt()));
  return out;
}

/** die Lage jetzt; null außerhalb eines GM-Testlaufs */
export function liveLage(g: LiveLageGame): LiveLage | null {
  if (!istLive(g)) return null;
  const sim = g.sim;
  const blob = sim.blobs.find((b) => b.main) ?? sim.blobs[0];
  const gegner = gegnerKurz(sim);
  return {
    planet: sim.planet?.name ?? g.gmRun!.planet,
    seed: sim.seed,
    stufe: stufeText(sim),
    tempo: g.paused ? `${speedText(g.speed)} (gerade Pause)` : speedText(g.speed),
    spawnrate: rateText(sim.live?.rate ?? 1),
    gegner: gegner.text,
    gegnerZahl: gegner.n,
    boss: bossKurz(sim),
    unverwundbar: sim.live?.god === true,
    blob: blob ? `${Math.max(0, Math.round(blob.hp))}/${Math.round(blob.max)} Leben${blob.alive ? '' : ' (tot)'}` : '–',
    level: sim.level,
    gmWerte: gmAbweichungen(),
  };
}

/** die Lage als kurze Zeile für `where` (geht wörtlich an uns): Tempo, Gegner, Boss, Unverwundbar, Blob, GM-Abweichungen */
export function liveZeile(l: LiveLage): string {
  const werte = Object.entries(l.gmWerte).map(([k, n]) => `${k} ${n > WERTE_MAX ? `${WERTE_MAX}+` : n}`).join(', ');
  return [
    'GM live',
    `Tempo ${l.tempo}`,
    `Spawnrate ${l.spawnrate}`,
    `Gegner ${l.gegnerZahl ? `${l.gegnerZahl}: ${l.gegner}` : 'keine'}`,
    l.boss,
    l.unverwundbar ? 'unverwundbar AN' : 'unverwundbar aus',
    `Blob ${l.blob}`,
    `GM-Werte ${werte ? `geändert: ${werte}` : 'alle wie Werk'}`,
  ].join(' · ');
}
