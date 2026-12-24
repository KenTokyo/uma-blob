/** Gespräch 6 (Lowkey Skilltree): Prüfung der situationsabhängigen Fähigkeiten, Hybrid-Synergien, Schwellen und Endlos-Schutz.
 *  Jeder Effekt wird einzeln an einer Sim nachgewiesen (Schaden, Schild, Heilung, Tempo, Mana, Stapel) – ohne Browser.
 *  Aufruf: node tools/skilltree-check.mts */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});
let bad = 0, good = 0;
const ok = (c: unknown, msg: string) => { if (c) good++; else { bad++; console.log(`✗ ${msg}`); } };
installDom({ fine: true, storage: true });
const E = await import('../src/game/evolution.ts');
const L = await import('../src/game/skilltree/lauf.ts');
const W = await import('../src/game/skilltree/werte.ts');
const { Sim } = await import('../src/game/sim.ts');
const { COMBAT, HEROES, HERO_IDS, PERK_HERO } = await import('../src/game/helden.ts');
const { PARTS } = await import('../src/game/data.ts');
type SimT = InstanceType<typeof Sim>;
type EnemyT = SimT['enemies'][number];
const KE = () => E.keineEvo();
const mk = (skills: Record<string, number>, evo: Record<string, number> | null = null, hero: 'uma' | 'pip' | 'bork' = 'uma', seed = 7) =>
  new Sim(seed, { hero, evo: evo ? { ...KE(), ...evo } : null, skills: Object.keys(skills).length ? skills : null });
const foe = (s: SimT, i = 0): EnemyT => { const e = s.enemies.filter((x) => x.alive && !x.dummy)[i]; if (!e) throw new Error('kein Gegner'); e.hp = e.max = 100000; return e; };
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e;

console.log('— Situations-Fähigkeiten');
{ // Überschüssige Biomasse: 3 % Überschuss → Schild, höchstens 3 % max HP
  const s = mk({ biomasse: 1 }), b = s.main; b.max = 200; b.hp = 200;
  s.skill!.ueberschuss(b, 40);
  ok(near(s.skill!.schildVon(b.id), 1.2), `Biomasse: 3 % von 40 = 1,2 Schild (${s.skill!.schildVon(b.id)})`);
  s.skill!.ueberschuss(b, 400);
  ok(near(s.skill!.schildVon(b.id), 6), 'Biomasse: Deckel 3 % von 200 = 6');
  ok(s.skill!.schildSchluck(b, 5) === 5 && near(s.skill!.schildVon(b.id), 1), 'Biomasse: Schild schluckt 5, 1 bleibt');
}
{ // Häutung: Schild zerbricht → negativer Statuseffekt weg
  const s = mk({ biomasse: 1, haeutung: 1 }), b = s.main; b.max = 200; b.hp = 200;
  s.skill!.ueberschuss(b, 400); b.poison = 3; b.bleed = 2; b.slow = 2;
  s.skill!.schildSchluck(b, 999);
  ok(b.poison === 0 && s.skill!.schildVon(b.id) === 0, 'Häutung: Gift entfernt, Schild weg');
  ok(b.bleed === 2 && b.slow === 2, 'Häutung: nur EIN negativer Effekt je Schildbruch');
  s.skill!.haeutung(b); ok(b.bleed === 0 && b.slow === 2, 'Häutung: zweiter Abbau entfernt Blutung');
  s.skill!.haeutung(b); ok(b.slow === 0, 'Häutung: danach Langsam-Effekt entfernt');
  const ohne = mk({ biomasse: 1 }), ob = ohne.main; ob.max = 200; ob.hp = 200; ohne.skill!.ueberschuss(ob, 400); ob.poison = 3; ohne.skill!.schildSchluck(ob, 999);
  ok(ob.poison === 3, 'ohne Häutung bleibt Gift bestehen');
}
{ // Ruhephase: nach 5 s ohne Schaden verdoppelt sich die natürliche Regeneration
  const s = mk({ ruhephase: 1 }), b = s.main; b.max = 200; b.hp = 100;
  const ruhig = s.skill!.regenFuer(b, 1);
  s.skill!.step(5.01);
  const ruhig2 = s.skill!.regenFuer(b, 1);
  ok(ruhig2 > ruhig * 1.9, `Ruhephase: Regeneration ${ruhig.toFixed(2)}/s → ${ruhig2.toFixed(2)}/s nach 5 s`);
  s.skill!.getroffen(b);
  ok(s.skill!.regenFuer(b, 1) < ruhig2, 'Ruhephase: Treffer setzt Ruhe zurück');
  const ohne = mk({}), ob = ohne.main; ob.hp = 100; ok(near(ohne.held.values().regen, COMBAT.lifeRegen), 'ohne Ruhephase normale Regeneration');
}
{ // Riesenzelle: Schwellen werden aus dem aktuellen Wert berechnet, nur die höchste gilt
  const s = mk({ riesenzelle: 1 }, { leben: 0.6 }), b = s.main; b.hp = 10;
  const basis = s.held.values().regen, r15 = s.skill!.regenFuer(b, 1);
  ok(near(r15 - basis, b.max * W.SKILL_WERTE.riesenzelle.schwellen[0].regen, 0.01), `Riesenzelle bei 160 % Basis-HP: +${(r15 - basis).toFixed(2)}/s (0,2 % von ${b.max})`);
  s.evo = { ...KE(), leben: 4 }; b.max = s.held.values().hp; b.hp = 10;
  const r5 = s.skill!.regenFuer(b, 1);
  ok(near(r5 - basis, b.max * W.SKILL_WERTE.riesenzelle.schwellen[3].regen, 0.02), `Riesenzelle bei 500 % Basis-HP: +${(r5 - basis).toFixed(2)}/s (1 % von ${b.max})`);
  s.evo = { ...KE(), leben: 0 }; b.max = s.held.values().hp; b.hp = 10;
  const r0 = s.skill!.regenFuer(b, 1);
  ok(near(r0, basis, 0.001), 'Riesenzelle unter 150 %: keine Zusatz-Regeneration');
}
{ // Lazarus: einmal pro Run mit 20 % HP zurück
  const s = mk({ lazarus: 1 }), b = s.main; b.hp = 1;
  (s as unknown as { downBlob(x: unknown): void }).downBlob(b);
  ok(b.hp === Math.max(1, Math.round(b.max * 0.2)) && b.alive && b.hp > 0, `Lazarus: wiederbelebt mit ${b.hp}/${b.max} LP`);
  b.hp = 1; (s as unknown as { downBlob(x: unknown): void }).downBlob(b);
  ok(!b.alive && b.hp === 0, 'Lazarus: zweiter tödlicher Treffer endet');
}
{ // Kampfrausch: Stapel bis 10, 1 % je Stapel, kurzzeitig
  const s = mk({ kampfrausch: 1 }), e = foe(s, 0), e2 = foe(s, 1); const sk = s.skill!;
  ok(sk.schadenVorher(e, 100, false, 'tackle') === 100, 'Kampfrausch: ohne Stapel 100');
  sk.beiTod(e);
  ok(sk.schadenVorher(e, 100, false, 'tackle') === 101, 'Kampfrausch: 1 Stapel = +1 %');
  for (let i = 0; i < 12; i++) sk.beiTod(e);
  ok(sk.kampfrauschStapel === 10 && sk.schadenVorher(e2, 100, false, 'tackle') === 110, 'Kampfrausch: höchstens 10 Stapel = +10 %');
  sk.step(W.SKILL_WERTE.kampfrausch.dauer + 0.1);
  ok(sk.kampfrauschStapel === 0 && sk.schadenVorher(e2, 100, false, 'tackle') === 100, 'Kampfrausch: nach Ablauf wieder 100');
}
{ // Eskalation: aufeinanderfolgende Treffer auf dasselbe Ziel +1 %, max 10 %; Zielwechsel setzt zurück
  const s = mk({ eskalation: 1 }), e = foe(s, 0), f = foe(s, 1); const sk = s.skill!;
  const werte = Array.from({ length: 12 }, () => sk.schadenVorher(e, 100, false, 'tackle'));
  ok(werte[0] === 100 && werte[1] === 101 && werte[10] === 110 && werte[11] === 110, `Eskalation: ${werte[0]}, ${werte[1]}, … ${werte[10]}, ${werte[11]}`);
  ok(sk.schadenVorher(f, 100, false, 'tackle') === 100, 'Eskalation: Zielwechsel setzt zurück');
}
{ // Massenträgheit: Distanz verstärkt den nächsten Tackle (max 25 %), danach verbraucht
  const s = mk({ massentraegheit: 1 }), e = foe(s, 0); const sk = s.skill! as unknown as { distanz: number; schadenVorher(e: EnemyT, d: number, c: boolean, f: string): number };
  sk.distanz = 10;
  ok(sk.schadenVorher(e, 100, false, 'tackle') === 125, 'Massenträgheit: 10 m = +25 % auf den nächsten Tackle');
  ok(sk.schadenVorher(e, 100, false, 'tackle') === 100, 'Massenträgheit: danach wieder 100');
  sk.distanz = 99;
  ok(sk.schadenVorher(e, 100, false, 'tackle') === 125, 'Massenträgheit: gedeckelt bei +25 %');
}
{ // Hinrichtung: +15 % unter 15 % HP
  const s = mk({ hinrichtung: 1 }), e = foe(s, 0);
  e.max = 100; e.hp = 14; ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 115, 'Hinrichtung: bei 14 % LP +15 %');
  e.hp = 15; ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 100, 'Hinrichtung: bei 15 % LP noch kein Bonus'); e.max = 100000;
}
{ // Apex Predator: jeder 5. Tackle löst eine Schockwelle aus (halb Schaden an die anderen)
  const s = mk({ apex: 1 }); const e = foe(s, 0), o = foe(s, 1); o.x = e.x + 1; o.z = e.z; const sk = s.skill!;
  for (let i = 0; i < 4; i++) sk.treffer(e, 200, false, 'tackle');
  ok(o.hp === o.max, 'Apex: die ersten 4 Tackles lösen nichts aus');
  sk.treffer(e, 200, false, 'tackle');
  ok(o.max - o.hp === 100 && sk.standApex === 5, `Apex: 5. Tackle Schockwelle = ${o.max - o.hp} Schaden am Nachbarn`);
}
{ // Doppelschaltung: jeder 10. Primärangriff wiederholt mit 40 %
  const s = mk({ doppelschaltung: 1 }), e = foe(s, 0); const sk = s.skill!;
  for (let i = 0; i < 9; i++) sk.treffer(e, 200, false, 'tackle');
  ok(e.hp === e.max, 'Doppelschaltung: die ersten 9 Primärangriffe einfach');
  sk.treffer(e, 200, false, 'tackle');
  ok(e.max - e.hp === 80, `Doppelschaltung: 10. Angriff wiederholt mit ${e.max - e.hp} (40 % von 200)`);
}
{ // Endlos-Schutz: Apex + Doppelschaltung zusammen lösen keine Ketten aus
  const s = mk({ apex: 1, doppelschaltung: 1 }), e = foe(s, 0), o = foe(s, 1); o.x = e.x + 1; o.z = e.z; const sk = s.skill!;
  for (let i = 0; i < 10; i++) sk.treffer(e, 200, false, 'tackle');
  ok(e.max - e.hp === 80 && o.max - o.hp === 200 && sk.standApex === 10 && sk.standDoppel === 10, `Kette verhindert: Ziel −${e.max - e.hp}, Nachbar −${o.max - o.hp}, Zähler ${sk.standApex}/${sk.standDoppel}`);
}
{ // Ballistische Synapsen: 50 % des Zusatz-Bewegungstempos als Projektilgeschwindigkeit
  const a = mk({ ballistischeSynapsen: 1 }, { lauf: 0.5 }, 'pip'), b = mk({}, { lauf: 0.5 }, 'pip');
  ok(near(a.skill!.projektilFaktor(), 1.25, 1e-6) && b.skill === null, `Ballistische Synapsen: +50 % Tempo → Projektil ×${a.skill!.projektilFaktor().toFixed(2)}`);
  const c = mk({}, {}, 'pip');
  ok(c.held.values().speed > 0, 'Vergleichswert PIP vorhanden');
}
{ // Überreaktion: Krit gibt 2 s +10 % Tempo
  const s = mk({ ueberreaktion: 1 }), e = foe(s, 0), b = s.main; const sk = s.skill!;
  ok(sk.tempoLauf(b) === 1, 'Überreaktion: vorher normal');
  sk.treffer(e, 10, true, 'tackle');
  ok(near(sk.tempoLauf(b), 1.1), 'Überreaktion: nach Krit +10 % Tempo');
  sk.step(W.SKILL_WERTE.ueberreaktion.dauer + 0.1);
  ok(near(sk.tempoLauf(b), 1), 'Überreaktion: nach 2 s wieder normal');
}
{ // Geschwindigkeitsrausch: ab 150 % Grundtempo +10 % Angriffstempo
  const a = mk({ geschwindigkeitsrausch: 1 }, { lauf: 0.6 }), b = mk({}, { lauf: 0.6 });
  ok(near(a.skill!.tempoFaktor(a.main), 1.1) && near(a.held.values().speed / b.held.values().speed, 1, 1e-6), 'Geschwindigkeitsrausch: ab 150 % Grundtempo ×1,10 Angriffstempo');
  const c = mk({ geschwindigkeitsrausch: 1 }, { lauf: 0.2 });
  ok(near(c.skill!.tempoFaktor(c.main), 1), 'Geschwindigkeitsrausch: unter 150 % noch nicht');
}
{ // Adrenaline Rush: Treffer in Folge bis +15 %, nach Pause zurück
  const s = mk({ adrenalin: 1 }), e = foe(s, 0); const sk = s.skill!;
  sk.treffer(e, 10, false, 'tackle');
  ok(near(sk.tempoFaktor(s.main), 1.015, 1e-6), 'Adrenaline: 1 Treffer = +1,5 %');
  for (let i = 0; i < 12; i++) sk.treffer(e, 10, false, 'tackle');
  ok(near(sk.tempoFaktor(s.main), 1.15, 1e-6), 'Adrenaline: höchstens +15 %');
  sk.step(W.SKILL_WERTE.adrenalin.dauer + 0.1);
  ok(near(sk.tempoFaktor(s.main), 1), 'Adrenaline: Pause setzt Stapel zurück');
}
{ // Manamembran: unter 30 % LP absorbiert Mana bis zu 15 %
  const s = mk({ manamembran: 1 }), b = s.main, sk = s.skill!;
  b.max = 140; s.held.mana = 100; b.hp = 40; ok(near(sk.manamembran(b, 100), 85) && near(s.held.mana, 85), 'Manamembran: 15 % von 100 Schaden = 15 Mana, Rest 85');
  s.held.mana = 5; b.hp = 30; ok(sk.manamembran(b, 100) === 95 && near(s.held.mana, 0), 'Manamembran: nur so viel Mana wie da ist');
  s.held.mana = 100; b.hp = 100; ok(sk.manamembran(b, 100) === 100 && near(s.held.mana, 100), 'Manamembran: ab 30 % LP nichts');
}
{ // Geistesblitz: Krit gibt Mana
  const s = mk({ geistesblitz: 1 }), e = foe(s, 0); s.held.mana = 0;
  s.skill!.treffer(e, 10, true, 'tackle');
  ok(near(s.held.mana, W.SKILL_WERTE.geistesblitz.mana), `Geistesblitz: Krit gibt ${s.held.mana} Mana`);
}
{ // Überladung & Konzentration: stärkere Spezialfähigkeit
  const s = mk({ ueberladung: 1, konzentration: 1 }), sk = s.skill!;
  ok(near(sk.spezialBoost(true).boost, 1.15), 'Überladung: volles Mana +15 %');
  ok(near(sk.spezialBoost(false).boost, 1), 'Konzentration: direkt nach dem Einsatz noch nicht');
  sk.step(W.SKILL_WERTE.konzentration.sekunden + 0.05);
  ok(near(sk.spezialBoost(true).boost, 1.25), 'Überladung + Konzentration nach 5 s: +25 %');
  ok(near(sk.spezialBoost(false).boost, 1), 'nach dem Einsatz wieder normal');
}
{ // Overmind: jede 3. Spezialfähigkeit wird mit halber Stärke wiederholt (auch als Schild bei BORK)
  const s = mk({ overmind: 1 }, null, 'bork'), sk = s.skill!;
  ok(sk.spezialBoost(false).wiederholung === 0 && sk.spezialBoost(false).wiederholung === 0 && sk.spezialBoost(false).wiederholung === 0.5, 'Overmind: jede 3. Aktivierung 0,5');
  const sim = mk({ overmind: 1 }, null, 'bork'); const h = sim.held;
  const werte: number[] = [];
  for (let i = 0; i < 3; i++) { h.specialCd = 0; h.mana = h.manaMax; h.shield = 0; h.shieldT = 0; h.leap = null; h.barrage = null; sim.skill!.spezialSeit = 0; const okC = h.useSpecial(); werte.push(h.shield); ok(okC, `Overmind: Spezial ${i + 1} gezündet`); }
  ok(near(werte[2], werte[0] * 1.5, 2), `Overmind: 3. Schild ${werte[0]} → ${werte[2]} (×1,5 = wiederholt mit halber Stärke)`);
}
{ // Dominantes Gen: erste neue Mutation 10 % stärker
  const s = mk({ dominantesGen: 1 }), e = foe(s, 0), sk = s.skill!;
  sk.beiNeuerMutation('schere'); sk.beiNeuerMutation('panzer');
  ok(sk.ersteMutation === 'schere' && near(sk.mutWert('schere'), 1.1) && sk.mutWert('panzer') === 1, 'Dominantes Gen: erste Mutation ×1,1, zweite nicht');
  ok(sk.schadenVorher(e, 100, false, 'schere') === 110 && sk.schadenVorher(e, 100, false, 'panzer') === 100, 'Dominantes Gen: Schaden Schere 110, Panzer 100');
}
{ // Evolutionärer Druck: unter 30 % LP wirken Mutationen stärker
  const s = mk({ evolutionsdruck: 1 }), e = foe(s, 0), b = s.main;
  b.hp = b.max; ok(s.skill!.schadenVorher(e, 100, false, 'schere') === 100, 'Evolutionsdruck: über 30 % LP normal');
  b.hp = Math.floor(b.max * 0.2); ok(s.skill!.schadenVorher(e, 100, false, 'schere') === 125, 'Evolutionsdruck: unter 30 % LP Mutation ×1,25');
}
{ // Symbiose: zwei Mutationen derselben biologischen Kategorie (Element) → +8 %
  const s = mk({ symbiose: 1 }), e = foe(s, 0);
  s.parts.set('stachelruecken', 1); ok(s.skill!.schadenVorher(e, 100, false, 'stachelruecken') === 100, 'Symbiose: eine Mutation der Kategorie noch kein Bonus');
  s.parts.set('dornenpanzer', 1); ok(s.skill!.schadenVorher(e, 100, false, 'stachelruecken') === 108, 'Symbiose: zweite Mutation gleicher Kategorie → +8 %');
}
{ // Fehlbildung: Chance auf positiven Nebeneffekt bei neuer Mutation
  const s = mk({ fehlbildung: 1 }); s.rnd = () => 0; const vor = s.perks.leben, maxVor = s.main.max;
  s.skill!.beiNeuerMutation('schere');
  ok(s.perks.leben === vor + 1 && s.main.max === maxVor + PERK_HERO.leben, 'Fehlbildung: Chance getroffen → zusätzlicher Wert (Leben +35)');
  const s2 = mk({ fehlbildung: 1 }); s2.rnd = () => 0.99; const vor2 = s2.perks.leben;
  s2.skill!.beiNeuerMutation('schere'); ok(s2.perks.leben === vor2, 'Fehlbildung: kein Treffer → kein Nebeneffekt');
}
{ // Chimera: zwei kompatible Angriffs-Mutationen im selben Bereich, die zweite mit 40 %
  const s = mk({ chimera: 1 }), e = foe(s, 0), sk = s.skill!;
  s.parts.set('schere', 1);
  ok(sk.slotErlaubt('rammfaust') && !sk.slotErlaubt('stirnauge'), 'Chimera: Rammfaust (Hand, Angriff) kompatibel mit Schere, Stirnauge (ohne Angriff) nicht');
  (s as unknown as { wahl: string }).wahl = 'mutation';
  s.choose({ kind: 'neu', part: 'rammfaust' });
  ok(s.parts.has('schere') && s.parts.has('rammfaust') && sk.istZweitTeil('rammfaust'), 'Chimera: beide Angriffe derselben Körperstelle bleiben nebeneinander');
  ok(sk.schadenVorher(e, 100, false, 'rammfaust') === 40, 'Chimera: zweite Mutation wirkt mit 40 %');
}

console.log('\n— Hybrid-Synergien');
{ // Koloss: zusätzliche HP verstärken physische Angriffe
  const s = mk({ koloss: 1 }, { leben: 0.5 }), e = foe(s, 0);
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 105, 'Koloss: +50 % HP → +5 % Schaden');
  const s2 = mk({ koloss: 1 }, { leben: 2 }), e2 = foe(s2, 0);
  ok(s2.skill!.schadenVorher(e2, 100, false, 'tackle') === 106, 'Koloss: gedeckelt bei +6 %');
}
{ // Seelenmembran: 10 % verbrauchtes Mana werden zu Heilung
  const s = mk({ seelenmembran: 1 }), b = s.main; b.hp = 60;
  s.skill!.manaAusgegeben(b, 40);
  ok(near(b.hp, 64), `Seelenmembran: 10 % von 40 Mana = ${b.hp - 60} Heilung`);
}
{ // Fluchtinstinkt: unter 30 % HP mehr Bewegungstempo
  const s = mk({ fluchtinstinkt: 1 }), b = s.main;
  b.hp = 100; ok(s.skill!.tempoLauf(b) === 1, 'Fluchtinstinkt: über 30 % LP normal');
  b.hp = 20; ok(near(s.skill!.tempoLauf(b), 1.25), 'Fluchtinstinkt: unter 30 % LP +25 % Tempo');
}
{ // Stammzelltherapie: neue Mutation heilt 10 % HP
  const s = mk({ stammzelltherapie: 1 }), b = s.main; b.hp = 50;
  s.skill!.beiNeuerMutation('schere');
  ok(near(b.hp, 50 + b.max * 0.1, 1), `Stammzelltherapie: neue Mutation heilt ${(b.hp - 50).toFixed(1)} LP (10 %)`);
}
{ // Kinetische Energie: Bewegungstempo verbessert Schaden
  const s = mk({ kinetischeEnergie: 1 }, { lauf: 0.6 }), e = foe(s, 0);
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 106, 'Kinetische Energie: +60 % Tempo → +6 % Schaden (Deckel)');
  const s2 = mk({ kinetischeEnergie: 1 }, { lauf: 0.2 }), e2 = foe(s2, 0);
  ok(s2.skill!.schadenVorher(e2, 100, false, 'tackle') === 102, 'Kinetische Energie: +20 % Tempo → +2 % Schaden');
}
{ // Kampfmeditation: Spezial verstärkt den nächsten Primärangriff
  const s = mk({ kampfmeditation: 1 }), e = foe(s, 0);
  s.skill!.spezialBoost(false);
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 120, 'Kampfmeditation: nächster Primärangriff +20 %');
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 100, 'Kampfmeditation: nur der nächste');
}
{ // Fleischformung: Körper-Mutationen stärker
  const s = mk({ fleischformung: 1 }), e = foe(s, 0);
  ok(near(s.skill!.mutWert('panzer'), 1.25) && near(s.skill!.mutWert('schere'), 1), 'Fleischformung: Panzer (Körper) ×1,25, Schere (Hand) nicht');
  ok(s.skill!.schadenVorher(e, 100, false, 'panzer') === 125, 'Fleischformung: Panzer-Schaden +25 %');
}
{ // Synapsenfeuer: Krit verkürzt die Abklingzeit der Spezialfähigkeit
  const s = mk({ synapsenfeuer: 1 }), e = foe(s, 0); s.held.specialCd = 5;
  s.skill!.treffer(e, 10, true, 'tackle');
  ok(near(s.held.specialCd, 4.8), `Synapsenfeuer: Krit −0,2 s Abklingzeit (5 → ${s.held.specialCd})`);
}
{ // Beschleunigte Evolution: kürzere Abklingzeit für Mutationen
  const a = mk({ beschleunigteEvolution: 1 }), b = mk({});
  ok(near(a.skill!.mutationsTempo('schere'), 0.85) && a.skill!.mutationsTempo('tackle') === 1 && near(a.cooldownOf('schere'), b.cooldownOf('schere') * 0.85, 1e-6), 'Beschleunigte Evolution: Mutations-Abklingzeit ×0,85, Primärangriff unverändert');
}
{ // Genmanipulation: einmal pro Run die Verbesserungs-Karten neu würfeln
  const s = mk({ genmanipulation: 1 }); s.parts.set('panzer', 1); s.parts.set('schere', 1); s.parts.set('sporen', 1); s.parts.set('fluegel', 1);
  (s as unknown as { wahl: string }).wahl = 'verbesserung';
  const vor = s.wahlOffers().map((o) => (o.kind === 'stufe' ? o.part : '')).join(',');
  ok(s.skill!.neuMoeglich() && s.neuWuerfeln(), 'Genmanipulation: Neuwürfeln möglich');
  const nach = s.wahlOffers().map((o) => (o.kind === 'stufe' ? o.part : '')).join(',');
  ok(vor !== nach, `Genmanipulation: Karten geändert (${vor} → ${nach})`);
  ok(!s.skill!.neuMoeglich() && !s.neuWuerfeln(), 'Genmanipulation: nur einmal pro Run');
}

console.log('\n— Neue Hybride ab 5 und 10 Punkten');
{
  // 5er: Zellkraft (+5 % Schaden über 70 % Leben)
  const s = mk({ zellkraft: 1 }), e = foe(s, 0), b = s.main;
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 103, 'Zellkraft: über 70 % Leben +3 % Schaden');
  b.hp = Math.floor(b.max * 0.69);
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 100, 'Zellkraft: unter 70 % Leben wieder 100');
}
{
  // 10er: Kampfreserve (+8 % Schaden und +6 % Angriffstempo unter 50 % Leben)
  const s = mk({ kampfreserve: 1 }), e = foe(s, 0), b = s.main;
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 100 && near(s.skill!.tempoFaktor(b), 1), 'Kampfreserve: über 50 % Leben normal');
  b.hp = Math.floor(b.max * 0.49);
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 104 && near(s.skill!.tempoFaktor(b), 1.02), 'Kampfreserve: unter 50 % Leben +4 % Schaden, +2 % Angriffstempo');
}
{
  // 5er/10er: Schnellkonter / Jagdfieber nach einem besiegten Gegner
  const s = mk({ schnellkonter: 1 }), b = s.main, e = foe(s, 0);
  ok(s.skill!.tempoLauf(b) === 1, 'Schnellkonter: vor dem Sieg normal');
  s.skill!.beiTod(e);
  ok(near(s.skill!.tempoLauf(b), 1.04), 'Schnellkonter: nach einem besiegten Gegner +4 % Lauftempo');
  s.skill!.step(W.SKILL_WERTE.schnellkonter.dauer + 0.1);
  ok(near(s.skill!.tempoLauf(b), 1), 'Schnellkonter: nach Ablauf wieder normal');
  const s2 = mk({ jagdfieber: 1 }), b2 = s2.main, e2 = foe(s2, 0);
  s2.skill!.beiTod(e2);
  ok(near(s2.skill!.tempoFaktor(b2), 1.05) && near(s2.skill!.tempoLauf(b2), 1.05), 'Jagdfieber: nach dem Sieg +5 % Angriffstempo und +5 % Lauftempo');
  s2.skill!.step(W.SKILL_WERTE.jagdfieber.dauer + 0.1);
  ok(near(s2.skill!.tempoFaktor(b2), 1) && near(s2.skill!.tempoLauf(b2), 1), 'Jagdfieber: nach Ablauf wieder normal');
}
{
  // 5er/10er: Funkenschlag / Synapsensturm bei kritischen Treffern
  const s = mk({ funkenschlag: 1 }), e = foe(s, 0);
  s.held.mana = 0;
  s.skill!.treffer(e, 10, false, 'tackle');
  ok(s.held.mana === 0, 'Funkenschlag: kein Krit → kein Mana');
  s.skill!.treffer(e, 10, true, 'tackle');
  ok(near(s.held.mana, W.SKILL_WERTE.funkenschlag.mana), 'Funkenschlag: Krit gibt 1 Mana');
  const s2 = mk({ synapsensturm: 1 }), e2 = foe(s2, 0);
  s2.held.mana = 0; s2.held.specialCd = 5;
  s2.skill!.treffer(e2, 10, true, 'tackle');
  ok(near(s2.held.mana, 2) && near(s2.held.specialCd, 4.95), 'Synapsensturm: Krit gibt 2 Mana und −0,05 s Spezial-Abklingzeit');
  const s3 = mk({ funkenschlag: 1, synapsensturm: 1, synapsenfeuer: 1, geistesblitz: 1 }), e3 = foe(s3, 0);
  s3.held.mana = 0; s3.held.specialCd = 5;
  s3.skill!.treffer(e3, 10, true, 'tackle');
  ok(near(s3.held.mana, 1 + 2 + 4) && near(s3.held.specialCd, 5 - 0.05 - 0.2), 'Krit-Hybride und alte Krit-Skills stapeln Mana (7) und Abklingzeit (−0,25 s)');
}
{
  // 5er/10er: Mutationsfunke / Erkenntnisschub bei neuer Mutation
  const s = mk({ mutationsfunke: 1 }), b = s.main;
  s.held.mana = 0; b.hp = 50;
  s.skill!.beiNeuerMutation('schere');
  ok(near(s.held.mana, 8) && near(b.hp, 50), 'Mutationsfunke: neue Mutation gibt 8 Mana, kein Leben');
  const s2 = mk({ erkenntnisschub: 1 }), b2 = s2.main;
  s2.held.mana = 0; b2.hp = 50;
  s2.skill!.beiNeuerMutation('schere');
  ok(near(s2.held.mana, 12) && near(b2.hp, 50 + b2.max * 0.02, 0.01), `Erkenntnisschub: neue Mutation gibt 12 Mana und heilt 2 % Leben (${(b2.hp - 50).toFixed(1)})`);
}
{
  // 5er/10er: Heilimpuls / Lebensdrang nach einer Heilung
  const s = mk({ heilimpuls: 1 }), e = foe(s, 0), b = s.main;
  b.hp = 50;
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 100, 'Heilimpuls: vor der Heilung normal');
  ok(s.heal(), 'Heilimpuls: Heilung geht los');
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 104, 'Heilimpuls: nach der Heilung 4 s +4 % Schaden');
  s.skill!.step(W.SKILL_WERTE.heilimpuls.dauer + 0.1);
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 100, 'Heilimpuls: nach 4 s wieder normal');
  const s2 = mk({ lebensdrang: 1 }), b2 = s2.main; b2.hp = 50;
  ok(s2.heal(), 'Lebensdrang: Heilung geht los');
  ok(near(s2.skill!.tempoFaktor(b2), 1.06) && near(s2.skill!.tempoLauf(b2), 1.04), 'Lebensdrang: nach der Heilung +6 % Angriffstempo, +4 % Lauftempo');
  s2.skill!.step(W.SKILL_WERTE.lebensdrang.dauer + 0.1);
  ok(near(s2.skill!.tempoFaktor(b2), 1) && near(s2.skill!.tempoLauf(b2), 1), 'Lebensdrang: nach 4 s wieder normal');
}
{
  // 5er/10er: Ausweichdrang / Instinktschub unter 50 % / 40 % Leben
  const s = mk({ ausweichdrang: 1 }), b = s.main;
  b.hp = Math.floor(b.max * 0.51); ok(near(s.skill!.tempoLauf(b), 1), 'Ausweichdrang: über 50 % Leben normal');
  b.hp = Math.floor(b.max * 0.49); ok(near(s.skill!.tempoLauf(b), 1.06), 'Ausweichdrang: unter 50 % Leben +6 % Lauftempo');
  const s2 = mk({ instinktschub: 1 }), b2 = s2.main;
  b2.hp = Math.floor(b2.max * 0.45); ok(near(s2.skill!.tempoLauf(b2), 1) && near(s2.skill!.tempoFaktor(b2), 1), 'Instinktschub: über 40 % Leben normal');
  b2.hp = Math.floor(b2.max * 0.39); ok(near(s2.skill!.tempoLauf(b2), 1.10) && near(s2.skill!.tempoFaktor(b2), 1.05), 'Instinktschub: unter 40 % Leben +10 % Lauftempo, +5 % Angriffstempo');
}
{
  // 5er/10er: Fokusfaden / Geisteshieb nach einer Spezialfähigkeit
  const s = mk({ fokusfaden: 1 }), e = foe(s, 0);
  s.skill!.spezialBoost(false);
  ok(s.skill!.schadenVorher(e, 100, false, 'schere') === 100, 'Fokusfaden: andere Angriffe verbrauchen den Bonus nicht');
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 105, 'Fokusfaden: nächster Primärangriff +5 %');
  ok(s.skill!.schadenVorher(e, 100, false, 'tackle') === 100, 'Fokusfaden: nur der nächste Primärangriff');
  const s2 = mk({ geisteshieb: 1 }), e2 = foe(s2, 0), b2 = s2.main;
  s2.skill!.spezialBoost(false);
  ok(s2.skill!.schadenVorher(e2, 100, false, 'tackle') === 110 && near(s2.skill!.tempoFaktor(b2), 1.04), 'Geisteshieb: nächster Primärangriff +10 %, danach 2,5 s +4 % Angriffstempo');
  s2.skill!.step(W.SKILL_WERTE.geisteshieb.dauer + 0.1);
  ok(near(s2.skill!.tempoFaktor(b2), 1), 'Geisteshieb: nach 2,5 s wieder normal');
}
{
  // 5er/10er: Flinkes Erbe / Rascher Wandel (Mutations-Abklingzeit)
  const a = mk({ flinkesErbe: 1 }), b = mk({});
  ok(near(a.skill!.mutationsTempo('schere'), 0.96) && a.skill!.mutationsTempo('tackle') === 1 && near(a.cooldownOf('schere'), b.cooldownOf('schere') * 0.96, 1e-6), 'Flinkes Erbe: Mutations-Abklingzeit ×0,96, Primärangriff unverändert');
  const c = mk({ rascherWandel: 1 }), c0 = mk({});
  ok(near(c.skill!.mutationsTempo('schere'), 0.94) && near(c.skill!.tempoFaktor(c.main), 1.03) && near(c.cooldownOf('schere'), c0.cooldownOf('schere') * 0.94 / 1.03, 1e-6), 'Rascher Wandel: Mutationen ×0,94, Angriffstempo ×1,03');
  const all = mk({ flinkesErbe: 1, rascherWandel: 1, beschleunigteEvolution: 1 });
  ok(near(all.skill!.mutationsTempo('schere'), 1 - 0.04 - 0.06 - 0.15), 'Flinkes Erbe + Rascher Wandel + Beschleunigte Evolution: −25 % Mutations-Abklingzeit');
}
{
  // 5er/10er: Manadhaut / Seelenfluss (Mana zu Heilung) und Organkraft / Fleischkraft (Körper-Mutationen)
  const s = mk({ manadhaut: 1 }), b = s.main; b.hp = 60;
  s.skill!.manaAusgegeben(b, 40);
  ok(near(b.hp, 60 + 40 * W.SKILL_WERTE.manadhaut.anteil), 'Manadhaut: 2 % von 40 Mana = 0,8 Heilung');
  const s2 = mk({ seelenfluss: 1 }), b2 = s2.main; b2.hp = 60;
  s2.skill!.manaAusgegeben(b2, 40);
  ok(near(b2.hp, 60 + 40 * W.SKILL_WERTE.seelenfluss.anteil), 'Seelenfluss: 5 % von 40 Mana = 2,0 Heilung');
  const s3 = mk({ manadhaut: 1, seelenfluss: 1, seelenmembran: 1 }), b3 = s3.main; b3.hp = 50;
  s3.skill!.manaAusgegeben(b3, 40);
  ok(near(b3.hp, 50 + 40 * 0.17, 0.01), 'Manadhaut + Seelenfluss + Seelenmembran stapeln: 17 % von 40 Mana = 6,8 Heilung');
  const p = mk({ organkraft: 1 }), e = foe(p, 0);
  ok(near(p.skill!.mutWert('panzer'), 1.06) && p.skill!.mutWert('schere') === 1 && p.skill!.schadenVorher(e, 100, false, 'panzer') === 106, 'Organkraft: Panzer (Körper) +6 %, Schere (Hand) nicht');
  const f = mk({ fleischkraft: 1 }), e2 = foe(f, 0);
  ok(near(f.skill!.mutWert('panzer'), 1.12) && f.skill!.schadenVorher(e2, 100, false, 'panzer') === 112, 'Fleischkraft: Panzer (Körper) +12 %');
  const alle = mk({ organkraft: 1, fleischkraft: 1, fleischformung: 1 });
  ok(near(alle.skill!.mutWert('panzer'), 1.43), 'Organkraft + Fleischkraft + Fleischformung: Körper-Mutation ×1,43');
}

console.log('\n— Vollständigkeit, Kette, Lauf');
const vollStand = { version: 2 as const, punkte: 380, verbraucht: Object.fromEntries(E.EVO_KNOTEN.map((k) => [k.id, k.rang])) };
const profil = L.skillProfil(vollStand);
const effekte = E.EVO_KNOTEN.filter((k) => k.effekt);
ok(effekte.length === 55 && effekte.every((k) => profil[k.effekt!] === 1) && Object.keys(profil).length === 55, `alle ${effekte.length} Situations-Skills stehen im Kampf-Profil`);
ok(E.EVO_KNOTEN.every((k) => k.implementiert), 'alle 130 Skills sind implementiert und kaufbar');
ok(E.pruefeBaum().length === 0 && E.EVO_KNOTEN.length === 130 && E.EVO_KNOTEN.reduce((s, k) => s + k.rang, 0) === 380, 'Baum: 130 Skills, 380 Ränge, keine Überlappung, keine Kreise');
const evoVoll = E.evoBoni(vollStand);
for (const h of HERO_IDS) {
  const s = new Sim(21, { hero: h, evo: evoVoll, skills: profil, ablauf: true });
  const { naechsteWahl } = await import('../src/game/ablauf.ts');
  let t = 0, k = 0, fehler = '';
  try {
    while (!s.over && t < 900) {
      const art = naechsteWahl(s);
      if (art === 'level') { s.choose(s.offers()[k++ % 3]); continue; }
      if (art) { const o = s.wahlOffers(); if (!o.length) { s.skipWahl(); continue; } s.choose(o[0]); s.startEncore(o[0].kind === 'neu' || o[0].kind === 'stufe' ? o[0].part : 'tackle'); continue; }
      if (!s.encore && s.specialReady) s.useSpecial();
      s.step(1 / 60); t += 1 / 60; s.events.length = 0;
    }
  } catch (e) { fehler = String(e); }
  ok(!fehler && s.over === 'win' && Number.isFinite(s.main.hp) && s.kills > 0, `${HEROES[h].name} mit allen 55 Situations-Skills + 250 Punkten: ${s.over} nach ${Math.round(t)} s, Level ${s.level}, Fehler: ${fehler || 'keiner'}`);
}
{
  const vlast = readFileSync(new URL('../docs/skilltree/bericht.md', import.meta.url), 'utf8');
  ok(existsSync(new URL('../docs/skilltree/bericht.md', import.meta.url)) && vlast.includes('Fehlende Skills') && E.EVO_KNOTEN.every((k) => vlast.includes(k.name)), 'Bericht docs/skilltree/bericht.md nennt jeden der 130 Skills und die fehlenden Skills');
}

console.log(`\n${good} gut, ${bad} schlecht`);
if (bad) process.exit(1);
