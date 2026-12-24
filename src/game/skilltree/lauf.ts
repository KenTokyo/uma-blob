/** Gespräch 6 (Lowkey Skilltree): die situativen Fähigkeiten und Hybrid-Synergien im echten Kampf.
 *
 * Ein `SkillLauf` hängt an einer Sim (nur bei echten Spieler-Läufen mit `SimOptions.skills`; GM-Testläufe und Prüfungen ohne
 * Profil haben keinen). Er hält nur Lauf-Zustand (Schilde, Stapel, Zähler, Timer) und wird von der Sim an wenigen Stellen gerufen.
 * Alle Zahlen kommen aus `werte.ts`; Schwellen (Riesenzelle, Geschwindigkeitsrausch, Fluchtinstinkt, Hinrichtung, …) werden bei
 * jedem Zug neu aus den aktuellen Werten gerechnet. Zusatzschaden (Apex, Doppelschaltung, Schockwellen) läuft über eine
 * Tiefensperre (`zusatz`): ein Zusatz löst nie wieder Zusätze aus – keine Endlos-Ketten, keine rekursive Heilung. */
import { PARTS, type HitSource, type HeroSource, type PartId, type PerkId } from '../data.ts';
import { COMBAT, PERK_HERO, type HeroDef } from '../helden.ts';
import { SKILL_WERTE } from './werte.ts';
import { EVO_KNOTEN, knoten, stufeVon, type EvoStand } from '../evolution.ts';
import type { Ev, Enemy, Fighter, HurtArt, Sim } from '../sim.ts';
import type { Ev as _Ev } from '../sim.ts';

/** aktive Situations-Effekte eines Spieler-Laufs: Schlüssel = `effekt` (meist die Skill-Id), Wert = Rang (> 0) */
export type SkillProfil = Readonly<Record<string, number>>;

/** aus dem gespeicherten Stand: alle implementierten Situations-Skills, die mindestens einen Rang haben */
export function skillProfil(s?: EvoStand): SkillProfil {
  const stand = s ?? (undefined as unknown as EvoStand);
  const out: Record<string, number> = {};
  for (const k of EVO_KNOTEN) {
    if (!k.effekt || !k.implementiert) continue;
    const r = stufeVon(k.id, stand);
    if (r > 0) out[k.effekt] = r;
  }
  return out;
}

/** was der SkillLauf von der Sim braucht (die Sim reicht sich selbst herein) */
export interface SkillHost {
  readonly messung?: import('../runverstehen.ts').RunMessung;
  readonly hero: HeroDef;
  readonly held: { mana: number; manaMax: number; specialCd: number; ready: boolean; values(): { hp: number; speed: number; atk: number; regen: number } };
  readonly blobs: Fighter[];
  readonly enemies: Enemy[];
  readonly parts: Map<PartId, number>;
  readonly perks: Record<PerkId, number>;
  rnd(): number;
  emit(ev: Ev): void;
  hurtEnemy(e: Enemy, dmg: number, crit: boolean, from: HitSource, fromX: number, fromZ: number, knock: number, quelle?: 'Apex' | 'Doppelschaltung'): void;
}

export class SkillLauf {
  readonly p: SkillProfil;
  private host: SkillHost;
  private basisHp: number;
  private basisSpeed: number;
  /** Schild aus Überschüssiger Biomasse je Blob */
  private schilder = new Map<number, number>();
  /** Sekunden ohne erlittenen Schaden je Blob (Ruhephase) */
  private ruhe = new Map<number, number>();
  private letzterOrt = new Map<number, { x: number; z: number }>();
  private distanz = 0;
  private lazarusBenutzt = false;
  private frauschStapel = 0;
  private frauschT = 0;
  private eskalZiel = 0;
  private eskalStufen = 0;
  private apexZaehler = 0;
  private ueberT = 0;
  private doppelZaehler = 0;
  private adrenStapel = 0;
  private adrenT = 0;
  private spezialSeit = 0;
  private spezialZaehler = 0;
  private ersteMutationsId: PartId | null = null;
  private zweitTeile = new Set<PartId>();
  private primBonus = 0;
  private zusatz = 0;
  private neuUebrig = 0;
  /** Runde 5 (neue Hybride 5/10): Heil-/Kill-/Geist-Timer und der kleine Primärangriff-Bonus nach einer Spezialfähigkeit */
  private heilT = 0;
  private konterT = 0;
  private jagdT = 0;
  private geistT = 0;
  private primBonusGeist = 0;

  constructor(host: SkillHost, profil: SkillProfil) {
    this.host = host; this.p = profil;
    this.basisHp = host.hero.stats.hp;
    this.basisSpeed = COMBAT.speedBase * (host.hero.stats.speed / 100);
    this.neuUebrig = this.hat('genmanipulation') ? SKILL_WERTE.genmanipulation.neu : 0;
  }

  hat(effekt: string): boolean { return (this.p[effekt] ?? 0) > 0; }

  // ---------------------------------------------------------------- Takt
  /** jeder Kampfschritt: Timer, Ruhezeiten, zurückgelegte Distanz */
  step(dt: number): void {
    if (this.frauschT > 0) { this.frauschT -= dt; if (this.frauschT <= 0) { this.frauschT = 0; this.frauschStapel = 0; } }
    if (this.ueberT > 0) this.ueberT = Math.max(0, this.ueberT - dt);
    if (this.adrenT > 0) { this.adrenT -= dt; if (this.adrenT <= 0) { this.adrenT = 0; this.adrenStapel = 0; } }
    if (this.heilT > 0) this.heilT = Math.max(0, this.heilT - dt);
    if (this.konterT > 0) this.konterT = Math.max(0, this.konterT - dt);
    if (this.jagdT > 0) this.jagdT = Math.max(0, this.jagdT - dt);
    if (this.geistT > 0) this.geistT = Math.max(0, this.geistT - dt);
    this.spezialSeit += dt;
    for (const b of this.host.blobs) {
      if (!b.alive) continue;
      this.ruhe.set(b.id, (this.ruhe.get(b.id) ?? 0) + dt);
      if (b.main) {
        const alt = this.letzterOrt.get(b.id);
        if (alt) this.distanz += Math.hypot(b.x - alt.x, b.z - alt.z);
        this.letzterOrt.set(b.id, { x: b.x, z: b.z });
      }
    }
  }

  /** ein Blob hat Leben verloren (jede Schadensart): Ruhephase beginnt neu */
  getroffen(b: Fighter): void { this.ruhe.set(b.id, 0); }
  /** eine Heilung ist passiert (Knopf, Geheimnis, Geschenk, Skill-Heilung): Heilimpuls / Lebensdrang starten */
  geheilt(): void {
    const d = Math.max(this.hat('heilimpuls') ? SKILL_WERTE.heilimpuls.dauer : 0, this.hat('lebensdrang') ? SKILL_WERTE.lebensdrang.dauer : 0);
    if (d > 0) this.heilT = Math.max(this.heilT, d);
  }

  // ---------------------------------------------------------------- Leben: natürliche Regeneration
  /** Leben, das dieser Blob in `dt` Sekunden von selbst zurückgewinnt (normale Regeneration, Ruhephase, Riesenzelle) */
  regenFuer(b: Fighter, dt: number): number {
    if (!(b.alive && b.hp > 0) || b.hp >= b.max) return 0;
    if (b.poison > 0 || b.bleed > 0) return 0;
    const v = this.host.held.values();
    let base = v.regen;
    if (this.hat('ruhephase') && (this.ruhe.get(b.id) ?? 0) >= SKILL_WERTE.ruhephase.sekunden) base *= SKILL_WERTE.ruhephase.faktor;
    let extra = 0;
    if (this.hat('riesenzelle')) {
      const ratio = v.hp / this.basisHp;
      let regen = 0;
      for (const st of SKILL_WERTE.riesenzelle.schwellen) if (ratio >= st.ab) regen = st.regen;
      extra = regen * b.max;
    }
    return (base + extra) * dt;
  }

  // ---------------------------------------------------------------- Schild (Überschüssige Biomasse, Häutung)
  private schildMax(b: Fighter): number { return b.max * SKILL_WERTE.biomasse.maxAnteil; }
  /** überschüssige Heilung wird zu Schild (max. 10 % der maximalen HP) */
  ueberschuss(b: Fighter, menge: number): void {
    if (!this.hat('biomasse') || !(menge > 0)) return;
    const alt = this.schilder.get(b.id) ?? 0, max = this.schildMax(b);
    const neu = Math.min(max, alt + menge * SKILL_WERTE.biomasse.anteil);
    if (neu > alt + 1e-9) {
      this.schilder.set(b.id, neu);
      this.host.emit({ e: 'shield', state: 'an', who: b.id, amount: neu - alt, left: neu, max });
    }
  }
  /** Heilung mit Überschuss: gibt höchstens bis voll Leben, der Rest wandert in den Schild */
  heile(b: Fighter, menge: number, melden = true): number {
    if (!(b.alive && menge > 0)) return 0;
    const fehlt = Math.max(0, b.max - b.hp), echt = Math.min(fehlt, menge);
    this.host.messung?.heilung('Talent', menge, echt, !b.main);
    if (echt > 0) {
      b.hp = Math.min(b.max, b.hp + echt);
      if (melden) this.host.emit({ e: 'heal', who: b.id, amount: echt });
      this.geheilt();
    }
    this.ueberschuss(b, Math.max(0, menge - fehlt));
    return echt;
  }
  /** ein Blob hat einen Schild: er schluckt `pts` (maximal den Schild), Rest bleibt übrig; bei 0 → Häutung */
  schildSchluck(b: Fighter, pts: number): number {
    const s = this.schilder.get(b.id) ?? 0;
    if (!(s > 0) || !(pts > 0)) return 0;
    const weg = Math.min(s, pts), rest = s - weg;
    if (rest > 1e-9) this.schilder.set(b.id, rest);
    else { this.schilder.delete(b.id); this.haeutung(b); }
    this.host.emit({ e: 'shield', state: rest > 1e-9 ? 'treffer' : 'zerbrochen', who: b.id, amount: weg, left: rest, max: this.schildMax(b) });
    return weg;
  }
  /** Häutung: ein Schild ist vollständig zerbrochen → einen negativen Statuseffekt entfernen */
  haeutung(b: Fighter): boolean {
    if (!this.hat('haeutung')) return false;
    if (b.poison > 0) { b.poison = 0; b.poisonAcc = 0; b.poisonDps = 0; return true; }
    if (b.bleed > 0) { b.bleed = 0; b.bleedN = 0; b.bleedAcc = 0; b.bleedDps = 0; return true; }
    if (b.slow > 0) { b.slow = 0; return true; }
    if (b.daze > 0) { b.daze = 0; return true; }
    return false;
  }
  /** aktueller Biomasseschild (für Anzeige/Prüfungen) */
  schildVon(id: number): number { return this.schilder.get(id) ?? 0; }

  /** Lazarus: einmal pro Run nach tödlichem Treffer mit 20 % HP zurück (wird von Sim.downBlob gefragt) */
  lazarus(b: Fighter): boolean {
    if (!this.hat('lazarus') || this.lazarusBenutzt) return false;
    this.lazarusBenutzt = true;
    b.hp = Math.max(1, Math.round(b.max * SKILL_WERTE.lazarus.anteil));
    b.poison = 0; b.poisonAcc = 0; b.poisonDps = 0; b.bleed = 0; b.bleedN = 0; b.bleedAcc = 0; b.bleedDps = 0;
    this.host.emit({ e: 'heal', who: b.id, amount: b.hp });
    this.host.emit({ e: 'burst', x: b.x, z: b.z, foe: false, r: 2 });
    return true;
  }

  // ---------------------------------------------------------------- Geist: Manamembran, Seelenmembran
  /** unter 30 % HP nimmt Mana einen Teil des Schadens auf (bis zu 15 % des Treffers) */
  manamembran(b: Fighter, hit: number): number {
    if (!this.hat('manamembran') || !(hit > 0)) return hit;
    if (b.hp / b.max >= SKILL_WERTE.manamembran.schwelle) return hit;
    const mana = this.host.held.mana;
    if (!(mana > 0)) return hit;
    const weg = Math.min(hit * SKILL_WERTE.manamembran.anteil, mana);
    if (!(weg > 0)) return hit;
    this.host.held.mana = Math.max(0, mana - weg);
    this.host.emit({ e: 'mana', mana: this.host.held.mana, max: this.host.held.manaMax, ready: this.host.held.ready });
    return Math.max(0, hit - weg);
  }
  /** Seelenmembran (10 %), Manadhaut (3 %), Seelenfluss (6 %): verbrauchtes Mana wird zu Heilung */
  manaAusgegeben(b: Fighter, menge: number): void {
    if (!(menge > 0)) return;
    let anteil = 0;
    if (this.hat('seelenmembran')) anteil += SKILL_WERTE.seelenmembran.anteil;
    if (this.hat('manadhaut')) anteil += SKILL_WERTE.manadhaut.anteil;
    if (this.hat('seelenfluss')) anteil += SKILL_WERTE.seelenfluss.anteil;
    if (anteil > 0) this.heile(b, menge * anteil, true);
  }

  // ---------------------------------------------------------------- Nerven: Tempo, Projektile, Spezial
  /** Angriffstempo-Faktor (Geschwindigkeitsrausch, Adrenaline Rush) */
  tempoFaktor(b: Fighter): number {
    let f = 1;
    if (this.hat('geschwindigkeitsrausch')) {
      const v = this.host.held.values();
      if (v.speed / this.basisSpeed >= SKILL_WERTE.geschwindigkeitsrausch.schwelle) f *= 1 + SKILL_WERTE.geschwindigkeitsrausch.tempo;
    }
    if (this.hat('adrenalin') && this.adrenStapel > 0) f *= 1 + Math.min(SKILL_WERTE.adrenalin.max, this.adrenStapel * SKILL_WERTE.adrenalin.proStapel);
    const main = this.host.blobs.find((b) => b.main && b.alive) ?? this.host.blobs[0];
    const hpFrac = main && main.max > 0 ? main.hp / main.max : 1;
    if (this.hat('kampfreserve') && hpFrac < SKILL_WERTE.kampfreserve.schwelle) f *= 1 + SKILL_WERTE.kampfreserve.tempo;
    if (this.hat('jagdfieber') && this.jagdT > 0) f *= 1 + SKILL_WERTE.jagdfieber.tempo;
    if (this.hat('lebensdrang') && this.heilT > 0) f *= 1 + SKILL_WERTE.lebensdrang.tempo;
    if (this.hat('instinktschub') && hpFrac < SKILL_WERTE.instinktschub.schwelle) f *= 1 + SKILL_WERTE.instinktschub.angriff;
    if (this.hat('geisteshieb') && this.geistT > 0) f *= 1 + SKILL_WERTE.geisteshieb.tempo;
    if (this.hat('rascherWandel')) f *= 1 + SKILL_WERTE.rascherWandel.tempo;
    return f;
  }
  /** Lauftempo-Faktor (Fluchtinstinkt, Überreaktion) */
  tempoLauf(b: Fighter): number {
    let f = 1;
    const frac = b.max > 0 ? b.hp / b.max : 1;
    if (this.hat('fluchtinstinkt') && frac < SKILL_WERTE.fluchtinstinkt.schwelle) f *= 1 + SKILL_WERTE.fluchtinstinkt.tempo;
    if (this.hat('ueberreaktion') && this.ueberT > 0) f *= 1 + SKILL_WERTE.ueberreaktion.tempo;
    if (this.hat('schnellkonter') && this.konterT > 0) f *= 1 + SKILL_WERTE.schnellkonter.tempo;
    if (this.hat('jagdfieber') && this.jagdT > 0) f *= 1 + SKILL_WERTE.jagdfieber.lauf;
    if (this.hat('lebensdrang') && this.heilT > 0) f *= 1 + SKILL_WERTE.lebensdrang.lauf;
    if (this.hat('ausweichdrang') && frac < SKILL_WERTE.ausweichdrang.schwelle) f *= 1 + SKILL_WERTE.ausweichdrang.tempo;
    if (this.hat('instinktschub') && frac < SKILL_WERTE.instinktschub.schwelle) f *= 1 + SKILL_WERTE.instinktschub.tempo;
    return f;
  }
  /** Ballistische Synapsen: 50 % des zusätzlichen Bewegungstempos als zusätzliches Projektil-Tempo */
  projektilFaktor(): number {
    if (!this.hat('ballistischeSynapsen')) return 1;
    const v = this.host.held.values();
    const extra = Math.max(0, v.speed / this.basisSpeed - 1);
    return 1 + Math.min(2, extra * SKILL_WERTE.ballistischeSynapsen.anteil);
  }
  /** vor dem Spezial-Einsatz: Stärke-Faktor (Überladung, Konzentration) und Overmind-Wiederholung (0 oder 0.5) */
  spezialBoost(vollMana: boolean): { boost: number; wiederholung: number } {
    let boost = 1, wiederholung = 0;
    if (this.hat('ueberladung') && vollMana) boost += SKILL_WERTE.ueberladung.bonus;
    if (this.hat('konzentration') && this.spezialSeit >= SKILL_WERTE.konzentration.sekunden) boost += SKILL_WERTE.konzentration.bonus;
    this.spezialSeit = 0;
    if (this.hat('overmind')) {
      this.spezialZaehler++;
      if (this.spezialZaehler % SKILL_WERTE.overmind.jede === 0) wiederholung = SKILL_WERTE.overmind.anteil;
    }
    if (this.hat('kampfmeditation')) this.primBonus = SKILL_WERTE.kampfmeditation.bonus;
    let pg = 0;
    if (this.hat('fokusfaden')) pg += SKILL_WERTE.fokusfaden.bonus;
    if (this.hat('geisteshieb')) { pg += SKILL_WERTE.geisteshieb.bonus; this.geistT = SKILL_WERTE.geisteshieb.dauer; }
    if (pg > 0) this.primBonusGeist = pg;
    return { boost, wiederholung };
  }
  /** Beschleunigte Evolution: kürzere Abklingzeit für Mutationsfähigkeiten (nicht der Primärangriff) */
  mutationsTempo(p: PartId): number {
    if (p === 'tackle') return 1;
    let anteil = 0;
    if (this.hat('beschleunigteEvolution')) anteil += SKILL_WERTE.beschleunigteEvolution.anteil;
    if (this.hat('flinkesErbe')) anteil += SKILL_WERTE.flinkesErbe.anteil;
    if (this.hat('rascherWandel')) anteil += SKILL_WERTE.rascherWandel.anteil;
    return Math.max(0.4, 1 - anteil);
  }

  // ---------------------------------------------------------------- Schaden vor dem Treffer
  private istSpezialAngriff(from: HitSource, hero?: HeroSource): boolean {
    return from === 'slam' || from === 'barrage' || hero === 'slam' || hero === 'barrage';
  }
  private istPrimaer(from: HitSource, hero?: HeroSource): boolean {
    return from === 'tackle' || from === 'bioshot';
  }
  /** Multiplikator für Mutationswerte (Dominantes Gen, Fleischformung) – für Angriffe und reaktive Werte */
  mutWert(part: PartId): number {
    let f = 1;
    if (this.hat('dominantesGen') && this.ersteMutationsId === part) f *= 1 + SKILL_WERTE.dominantesGen.bonus;
    if (PARTS[part].slot === 'koerper') {
      let bonus = 0;
      if (this.hat('fleischformung')) bonus += SKILL_WERTE.fleischformung.bonus;
      if (this.hat('organkraft')) bonus += SKILL_WERTE.organkraft.bonus;
      if (this.hat('fleischkraft')) bonus += SKILL_WERTE.fleischkraft.bonus;
      if (bonus > 0) f *= 1 + bonus;
    }
    return f;
  }
  /** Symbiose: kommt die biologische Kategorie (Element) des Teils mindestens zweimal im Blob vor? */
  private symbioseAktiv(part: PartId): boolean {
    if (!this.hat('symbiose')) return false;
    const el = PARTS[part].element;
    let n = 0;
    for (const q of this.host.parts.keys()) if (q !== 'tackle' && PARTS[q].element === el) n++;
    return n >= SKILL_WERTE.symbiose.ab;
  }
  /** Schaden vor allen Regeln (Schwellen, Stapel, Zielzustand) – ein einziger Multiplikator, dann gerundet */
  schadenVorher(e: Enemy, dmg: number, crit: boolean, from: HitSource, hero?: HeroSource): number {
    if (this.zusatz > 0) return dmg;
    if (from === 'sterne' || from === 'glut') return dmg;
    let f = 1;
    const v = this.host.held.values();
    const main = this.host.blobs.find((b) => b.main && b.alive) ?? this.host.blobs[0];
    const hpFrac = main && main.max > 0 ? main.hp / main.max : 1;
    // Muskeln
    if (this.hat('kampfrausch') && this.frauschStapel > 0) f *= 1 + this.frauschStapel * SKILL_WERTE.kampfrausch.proStapel;
    if (this.hat('eskalation')) {
      if (this.eskalZiel === e.id) this.eskalStufen = Math.min(SKILL_WERTE.eskalation.maxStufen, this.eskalStufen + 1);
      else { this.eskalZiel = e.id; this.eskalStufen = 0; }
      f *= 1 + this.eskalStufen * SKILL_WERTE.eskalation.proStufe;
    }
    if (this.hat('hinrichtung') && e.max > 0 && e.hp / e.max < SKILL_WERTE.hinrichtung.schwelle) f *= 1 + SKILL_WERTE.hinrichtung.bonus;
    if (this.hat('zellkraft') && hpFrac >= SKILL_WERTE.zellkraft.schwelle) f *= 1 + SKILL_WERTE.zellkraft.bonus;
    if (this.hat('kampfreserve') && hpFrac < SKILL_WERTE.kampfreserve.schwelle) f *= 1 + SKILL_WERTE.kampfreserve.bonus;
    if (this.hat('heilimpuls') && this.heilT > 0) f *= 1 + SKILL_WERTE.heilimpuls.bonus;
    if (this.hat('massentraegheit') && this.istPrimaer(from, hero) && this.distanz > 0) {
      f *= 1 + Math.min(SKILL_WERTE.massentraegheit.max, this.distanz * SKILL_WERTE.massentraegheit.proMeter);
      this.distanz = 0;
    }
    if (this.hat('kampfmeditation') && this.primBonus > 0 && this.istPrimaer(from, hero)) { f *= 1 + this.primBonus; this.primBonus = 0; }
    if (this.primBonusGeist > 0 && this.istPrimaer(from, hero)) { f *= 1 + this.primBonusGeist; this.primBonusGeist = 0; }
    // Hybride (Leben + Muskeln / Muskeln + Nerven)
    if (this.hat('koloss')) {
      const extra = Math.max(0, v.hp / this.basisHp - 1);
      f *= 1 + Math.min(SKILL_WERTE.koloss.max, extra * SKILL_WERTE.koloss.kante);
    }
    if (this.hat('kinetischeEnergie')) {
      const extra = Math.max(0, v.speed / this.basisSpeed - 1);
      f *= 1 + Math.min(SKILL_WERTE.kinetischeEnergie.max, extra * SKILL_WERTE.kinetischeEnergie.kante);
    }
    // Erbgut: Mutationen (nur Angriffs-Teile; reine Werte-Teile wirken über mutWert in ihren Formeln)
    const part = from !== 'tackle' && from !== 'bioshot' && from !== 'slam' && from !== 'barrage' && !this.istSpezialAngriff(from, hero)
      ? (from in PARTS ? (from as PartId) : null) : null;
    if (part) {
      f *= this.mutWert(part);
      if (this.hat('evolutionsdruck') && hpFrac < SKILL_WERTE.evolutionsdruck.schwelle) f *= 1 + SKILL_WERTE.evolutionsdruck.bonus;
      if (this.zweitTeile.has(part)) f *= SKILL_WERTE.chimera.anteil;
      if (this.symbioseAktiv(part)) f *= 1 + SKILL_WERTE.symbiose.bonus;
    }
    return Math.max(1, Math.round(dmg * f));
  }

  /** nach einem gelandeten Treffer: Krit-Reaktionen, Adrenalin, Apex, Doppelschaltung */
  treffer(e: Enemy, dmg: number, crit: boolean, from: HitSource, hero?: HeroSource): void {
    if (this.zusatz > 0) return;
    const artefakt = from === 'sterne' || from === 'glut';
    if (crit) {
      if (this.hat('ueberreaktion')) this.ueberT = SKILL_WERTE.ueberreaktion.dauer;
      let manaZuwachs = 0;
      if (this.hat('geistesblitz')) manaZuwachs += SKILL_WERTE.geistesblitz.mana;
      if (this.hat('funkenschlag')) manaZuwachs += SKILL_WERTE.funkenschlag.mana;
      if (this.hat('synapsensturm')) manaZuwachs += SKILL_WERTE.synapsensturm.mana;
      if (manaZuwachs > 0) {
        const h = this.host.held, neu = Math.min(h.manaMax, h.mana + manaZuwachs);
        if (neu > h.mana) { h.mana = neu; this.host.emit({ e: 'mana', mana: neu, max: h.manaMax, ready: h.ready }); }
      }
      const cdWeg = (this.hat('synapsenfeuer') ? SKILL_WERTE.synapsenfeuer.sekunden : 0) + (this.hat('synapsensturm') ? SKILL_WERTE.synapsensturm.cd : 0);
      if (cdWeg > 0 && h_ref(this).specialCd > 0) {
        const h = this.host.held;
        h.specialCd = Math.max(0, h.specialCd - cdWeg);
      }
    }
    if (artefakt) return;
    if (this.hat('adrenalin')) {
      this.adrenStapel = Math.min(SKILL_WERTE.adrenalin.maxStapel, this.adrenStapel + 1);
      this.adrenT = SKILL_WERTE.adrenalin.dauer;
    }
    const primaer = this.istPrimaer(from, hero);
    if (primaer && this.hat('apex')) {
      this.apexZaehler++;
      if (this.apexZaehler % SKILL_WERTE.apex.jede === 0) {
        const A = SKILL_WERTE.apex, betrag = Math.max(1, Math.round(dmg * A.anteil)), quelle: HitSource = from === 'bioshot' ? 'tackle' : from;
        this.zusatz++;
        this.host.emit({ e: 'burst', x: e.x, z: e.z, foe: false, r: A.radius });
        for (const o of [...this.host.enemies]) {
          if (!o.alive || o.dummy || o.id === e.id || Math.hypot(o.x - e.x, o.z - e.z) > A.radius + o.r) continue;
          this.host.hurtEnemy(o, betrag, false, quelle, e.x, e.z, A.knock, 'Apex');
        }
        this.zusatz--;
      }
    }
    if (primaer && this.hat('doppelschaltung')) {
      this.doppelZaehler++;
      if (this.doppelZaehler % SKILL_WERTE.doppelschaltung.jede === 0 && e.alive) {
        this.zusatz++;
        this.host.hurtEnemy(e, Math.max(1, Math.round(dmg * SKILL_WERTE.doppelschaltung.anteil)), crit, from, e.x, e.z, 1, 'Doppelschaltung');
        this.zusatz--;
      }
    }
  }

  /** Genmanipulation: ist noch ein Neuwürfeln der Verbesserung übrig? */
  neuMoeglich(): boolean { return this.neuUebrig > 0; }
  neuWuerfeln(): boolean { if (this.neuUebrig <= 0) return false; this.neuUebrig--; return true; }

  /** ein Gegner fällt: Kampfrausch bekommt einen Stapel (kurzzeitig) */
  beiTod(e: Enemy): void {
    if (e.dummy || e.mini) return;
    if (this.hat('schnellkonter')) this.konterT = SKILL_WERTE.schnellkonter.dauer;
    if (this.hat('jagdfieber')) this.jagdT = SKILL_WERTE.jagdfieber.dauer;
    if (this.hat('kampfrausch')) {
      this.frauschStapel = Math.min(SKILL_WERTE.kampfrausch.maxStapel, this.frauschStapel + 1);
      this.frauschT = SKILL_WERTE.kampfrausch.dauer;
    }
  }

  // ---------------------------------------------------------------- Erbgut: neue Mutationen, Chimera
  /** Chimera: darf dieses Teil zusätzlich in einen schon belegten Körperbereich? (nur zwei Angriffs-Teile, nur einmal je Bereich) */
  slotErlaubt(part: PartId): boolean {
    if (!this.hat('chimera') || PARTS[part].power <= 0 || !PARTS[part].slot) return false;
    const slot = PARTS[part].slot;
    const drin = [...this.host.parts.keys()].filter((q) => q !== part && PARTS[q].slot === slot);
    if (drin.length !== 1) return false;
    const q = drin[0];
    return q !== part && PARTS[q].power > 0;
  }
  merkeZweitTeil(part: PartId): void { this.zweitTeile.add(part); }
  istZweitTeil(part: PartId): boolean { return this.zweitTeile.has(part); }
  /** eine neue Mutation gewählt (nachdem sie in `parts` steht): Dominantes Gen, Stammzelltherapie, Fehlbildung */
  beiNeuerMutation(part: PartId): void {
    if (this.ersteMutationsId === null) this.ersteMutationsId = part;
    const main = this.host.blobs.find((b) => b.main && b.alive) ?? this.host.blobs[0];
    if (main && this.hat('stammzelltherapie')) this.heile(main, main.max * SKILL_WERTE.stammzelltherapie.anteil, true);
    if (main && this.hat('erkenntnisschub')) this.heile(main, main.max * SKILL_WERTE.erkenntnisschub.heilung, true);
    let manaGain = 0;
    if (this.hat('mutationsfunke')) manaGain += SKILL_WERTE.mutationsfunke.mana;
    if (this.hat('erkenntnisschub')) manaGain += SKILL_WERTE.erkenntnisschub.mana;
    if (manaGain > 0) {
      const h = this.host.held, neu = Math.min(h.manaMax, h.mana + manaGain);
      if (neu > h.mana) { h.mana = neu; this.host.emit({ e: 'mana', mana: neu, max: h.manaMax, ready: h.ready }); }
    }
    if (this.hat('fehlbildung') && this.host.rnd() < SKILL_WERTE.fehlbildung.chance) {
      const liste: PerkId[] = ['leben', 'kraft', 'krit', 'tempo'], perk = liste[Math.floor(this.host.rnd() * liste.length) % liste.length];
      this.host.perks[perk]++;
      if (perk === 'leben') for (const b of this.host.blobs) { b.max += PERK_HERO.leben; b.hp += PERK_HERO.leben; }
    }
  }
  get ersteMutation(): PartId | null { return this.ersteMutationsId; }
  get kampfrauschStapel(): number { return this.frauschStapel; }
  get standDoppel(): number { return this.doppelZaehler; }
  get standApex(): number { return this.apexZaehler; }
  get distanzMeter(): number { return this.distanz; }
}

/** kleine Hilfe für den Kram oben (hält die Zeile lesbar) */
function h_ref(l: SkillLauf): { specialCd: number } { return (l as unknown as { host: { held: { specialCd: number } } }).host.held; }
