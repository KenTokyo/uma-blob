/** Gespräch 10, Schritt 2: wie die drei Helden (UMA, PIP, BORK – Werte in src/game/helden.ts) kämpfen. sim.ts ruft das hier auf und bleibt
 * selbst schmal; alle Zahlen kommen aus helden.ts.
 *
 * - `heroValues`: die Kampfwerte eines Helden im Lauf (Grundwerte, Level, Level-up-Verstärkungen, Mutationen, GM-Blobprofil als Zuschlag).
 * - `HeroFight` (eine je Lauf, `sim.held`): Primärangriff (Nahkampf mit Ausholen und Aufprall oder sichtbares Geschoss), Spezialfähigkeit
 *   (Body Slam / Organic Barrage / Cellular Fortress), Mana, Schild, BORKs Schadensverringerung, Zielwahl mit Hysterese, PIPs Abstandhalten.
 *
 * Grundsätze: Schaden kommt genau beim sichtbaren Treffer (Nahkampf beim Aufprall nach `windup`, Geschoss beim Auftreffen); jeder Angriff trifft
 * ein Ziel höchstens einmal; nie auf Tote (Ziel stirbt beim Ausholen → 'abort', im Flug → das Geschoss verpufft: 'fizzle', es sucht nie neu). */
import { clamp } from '../core/math.ts';
import { HEAL_AMOUNT, HEAL_CD, MUTATION_WERTE, type HitSource, type PerkId, type PartId } from './data.ts';
import { dmgFactor, lifeFactor, moveFactor, rageMove, type BlobProfile } from './blobprofile.ts';
import { agiTempo, attrFaktor, COMBAT, GM_HERO, INT_WIRKUNG, KITE, PART_HERO, PERK_HERO, type AttrBoni, type HeroDef, type ScaleStat } from './helden.ts';
import { dryPoint, GRID, HALF_X, HALF_Z, OBSTACLES } from './layout.ts';
import type { Action, Enemy, Ev, Fighter, Meteor, Shot, Sim } from './sim.ts';
import type { EvoBoni } from './evolution.ts';
import { SHOP_WERTE, type ShopRanks } from './sternshopWerte.ts';
import { ovAngriffTempoFaktor } from './overnightBegegnungen.ts';

/** die Kampfwerte eines Helden jetzt */
export interface HeroValues {
  /** größtes Leben beim Start (ohne später gewählte „Dicke Haut“, die `choose` dazurechnet) */
  hp: number;
  str: number; int: number; agi: number;
  mana: number;
  /** Lauftempo in m/s */
  speed: number;
  crit: number;
  /** Angriffstempo-Faktor (Primär-Intervall und Mutationen ÷) */
  atk: number;
  /** flache Verteidigung (GM-Profil + Panzer-Teil), je Punkt `COMBAT.armourPerPoint` weniger je Treffer */
  armour: number;
  /** Krit-Schaden: Faktor (COMBAT.critMul, mit Stirnauge mehr) */
  critMul: number;
  /** Anteil weniger eingehender Schaden (BORK) */
  reduction: number;
  /** Grundschaden der Mutationen (`PART_HERO.share` × Mittel aus STR und AGI) */
  partBase: number;
  /** Runde 3, Phase 2/3 (Evolution): Leben pro Sekunde von selbst, Faktor auf die Abklingzeit der Spezialfähigkeit, Faktor auf EP je Gegner */
  regen: number; abkling: number; ep: number;
  /** Heilung (jeder Held): wie viel Leben eine Heilung gibt und wie viele Sekunden sie danach lädt */
  heal: number; healCd: number;
  /** Manaregeneration je Sekunde (Basis + permanenter Sternenshop; wird in HeroFight.step mit dem INT-Faktor multipliziert) */
  manaRegen: number;
}

/** `boni` (Phase 3): wie oft jeder Wert zählt – gewählte Karten plus Zufallsgaben (helden.ts `ATTR_UP`, Auftrag 003; fehlt = keins) */
export interface HeroInput { blob: BlobProfile; perks: Record<PerkId, number>; level: number; parts: ReadonlyMap<PartId, number>; flying: boolean; boni?: AttrBoni;
  /** Runde 3, Phase 2/3: die gekaufte Evolution (src/game/evolution.ts `evoBoni`; fehlt = keine – GM-Testlauf, Prüfungen) */
  evo?: EvoBoni | null;
  /** Gespräch 6 (Overnight 3/3): die permanenten Ränge des Sternenshops (fehlt = keine – GM-Testlauf, Prüfungen) */
  shop?: ShopRanks | null }

/** die Werte aus helden.ts mit Level, Verstärkungen, Mutationen und dem GM-Profil (Zuschlag) obendrauf */
export function heroValues(h: HeroDef, o: HeroInput): HeroValues {
  const s = h.stats, g = o.blob.stats, grow = 1 + COMBAT.levelGrowth * Math.max(0, o.level - 1);
  // Phase 3: die gewählten Werte-Level-ups (ohne Wahl alles × 1, + 0)
  const b = o.boni, k = (id: keyof AttrBoni) => (b ? attrFaktor(id, b[id]) : id === 'crit' ? 0 : 1);
  // Runde 3, Phase 2/3: die Evolution (Prozent auf den Wert des Helden, Krit in Prozentpunkten, Panzer in Punkten; ohne = alles wie vorher)
  const e = o.evo, ev = (id: keyof EvoBoni) => (e ? e[id] : 0);
  // Gespräch 6 (Overnight 3/3): die permanenten, additiven Sternenshop-Grundboni – Schritt 2 vor dem Skilltree (Schritt 3) und den Lauf-Boni (Schritt 4)
  const sh = (id: keyof ShopRanks) => (o.shop ? o.shop[id] ?? 0 : 0), sw = SHOP_WERTE;
  // 1. Charakterbasiswerte + 2. Shopboni (additiv)
  const basisHp = s.hp + sh('maxHp') * sw.maxHp;
  const basisStr = s.str + sh('schaden') * sw.schaden;
  const basisAgi = s.agi + sh('beweglichkeit') * sw.beweglichkeit + sh('schaden') * sw.schaden;
  const basisInt = s.int + sh('intelligenz') * sw.intelligenz;
  const basisMana = s.mana + sh('mana') * sw.mana;
  const basisTempo = s.speed + sh('tempo') * sw.tempo;
  const basisKrit = s.crit + sh('krit') * sw.krit;
  const basisRuestung = sh('ruestung') * sw.ruestung;
  // 3. permanenter Skilltree (Evolution): Prozent auf das Basis+Shop-Ergebnis, flache Werte dazu
  const basisKritMul = COMBAT.critMul + sh('kritSchaden') * sw.kritSchaden;
  const hp3 = basisHp * (1 + ev('leben'));
  const str3 = basisStr * (1 + ev('str'));
  const agi3 = basisAgi * (1 + ev('agi'));
  const int3 = basisInt * (1 + ev('int'));
  const mana3 = basisMana * (1 + ev('mana'));
  const tempo3 = COMBAT.speedBase * (basisTempo / 100) * (1 + ev('lauf'));
  const krit3 = basisKrit + ev('krit');
  const ruestung3 = basisRuestung + ev('panzer');
  // 4. temporäre Run-Verbesserungen (Levelwachstum, Werte-Karten, Verstärkungen, Mutationen, GM-Profil)
  const fl = o.parts.get('fluegel') ?? 0, flI = Math.min(2, Math.max(0, Math.round(fl) - 1));
  const sfl = o.parts.get('schimmerfluegel') ?? 0, sflI = Math.min(2, Math.max(0, Math.round(sfl) - 1));
  const flyMul = (fl > 0 ? 1 + MUTATION_WERTE.fluegel.tempo[flI] : 1) * (sfl > 0 ? 1 + MUTATION_WERTE.schimmerfluegel.tempo[sflI] : 1);
  const auge = o.parts.get('stirnauge') ?? 0, auI = Math.min(2, Math.max(0, Math.round(auge) - 1));
  const str = Math.max(1, (str3 * grow + o.perks.kraft * PERK_HERO.kraft + g.dmg) * k('str'));
  const agi = Math.max(1, (agi3 * grow + o.perks.kraft * PERK_HERO.kraft + g.dmg) * k('agi'));
  const panzer = o.parts.get('panzer') ?? 0;
  return {
    hp: Math.max(1, Math.round(hp3 * (g.hp / GM_HERO.hpBase) * lifeFactor(o.blob) * k('hp'))) + o.perks.leben * PERK_HERO.leben,
    str, agi, int: int3 * grow * k('int'),
    mana: mana3 * k('mana'),
    speed: tempo3 * moveFactor(o.blob) * flyMul * k('speed'),
    crit: krit3 + g.krit + o.perks.krit * PERK_HERO.krit + (o.parts.has('schere') ? PART_HERO.schereKrit : 0) + (auge > 0 ? MUTATION_WERTE.stirnauge.krit[auI] : 0) + k('crit'),
    critMul: (auge > 0 ? MUTATION_WERTE.stirnauge.kritMul[auI] : COMBAT.critMul) + sh('kritSchaden') * sw.kritSchaden,
    // Runde 3, Schritt 4: AGI-Wahlen machen auch schneller (gedeckelt, bei PIP halb – helden.ts `AGI_WIRKUNG`)
    atk: (1 + o.perks.tempo * PERK_HERO.tempo) * g.atk * agiTempo(h, b?.agi ?? 0) * (1 + ev('tempo')),
    armour: g.def + (panzer > 0 ? 4 + (panzer - 1) : 0) + ruestung3,
    reduction: h.reduction,
    partBase: PART_HERO.share * (str + agi) / 2 * (1 + ev('mutation')),
    regen: COMBAT.lifeRegen * (1 + ev('heilung')),
    abkling: 1 - ev('abkling'),
    ep: 1 + ev('ep'),
    heal: Math.round(o.blob.abilities.healAmount * (1 + ev('heilmenge'))),
    healCd: o.blob.abilities.healCd * (1 - ev('heilcd')),
    manaRegen: COMBAT.manaRegen + sh('manaRegen') * sw.manaRegen,
  };
}

/** Runde 3: was INT jetzt tut (helden.ts `INT_WIRKUNG`) – je Punkt über dem Grund-INT des Helden: `spezial` = Faktor auf die
 * Spezialfähigkeit (Schaden bzw. Schild), `mana` = Faktor auf Mana pro Sekunde. Mit dem Grund-INT beide 1 */
export function intFaktor(h: HeroDef, v: Pick<HeroValues, 'int'>): { spezial: number; mana: number } {
  const plus = Math.max(0, v.int - h.stats.int);
  return { spezial: 1 + INT_WIRKUNG.spezial * plus, mana: 1 + INT_WIRKUNG.mana * plus };
}

/** was HeroFight von der Sim braucht (die Sim reicht ihre inneren Wege als Funktionen herein) */
export interface HeroHost {
  emit(ev: Ev): void;
  hurtEnemy(e: Enemy, dmg: number, crit: boolean, source: HitSource, fromX: number, fromZ: number, knock: number, teil?: boolean): void;
  hitMeteor(m: Meteor): void;
  contain(u: { x: number; z: number; r: number }, low: boolean): void;
  steer(x: number, z: number, r: number, gx: number, gz: number, side: number, low: boolean): number[];
  nextId(): number;
  /** Schwerkraft: Stöße werfen so viel weiter */
  kn(): number;
}

type Target = Enemy | Meteor;
const isMeteor = (t: Target): t is Meteor => 'burst' in t;
/** Auftrag 004: seconds a blob fights a foe before it runs to a meteor again (no back-and-forth between rock and foe) */
const METEOR_RUHE = 5;

/** PIPs gezielter Schuss: Ausholen bis `dur`, dann fliegt das Geschoss */
export interface Aim { t: number; dur: number; target: number }

/** Body Slam in der Luft: von (fx, fz) nach (tx, tz), landet nach `dur` s */
export interface Leap { who: number; t: number; dur: number; fx: number; fz: number; tx: number; tz: number }
/** Organic Barrage: `fired` von `of` Schüssen sind schon draußen */
export interface Barrage { who: number; t: number; fired: number; of: number; target: number; /** Gespräch 6: Stärke-Faktor (Überladung, Konzentration) */ boost?: number }

export class HeroFight {
  readonly def: HeroDef;
  mana: number;
  /** Sekunden bis die Spezialfähigkeit wieder geht */
  specialCd = 0;
  /** Cellular Fortress: Schild-Punkte jetzt / beim Aufbau, Sekunden bis er verfällt */
  shield = 0; shieldMax = 0; shieldT = 0;
  /** Gespräch 6: Stärke-Faktor des laufenden Spezials (Überladung, Konzentration) und Overmind-Anteil (0.5 = wiederholen) */
  spezBoost = 1; overmind = 0;
  leap: Leap | null = null;
  barrage: Barrage | null = null;
  /** für Prüfungen und die Analyse: eingehender Schaden vor / nach der Verringerung (Punkte), was der Schild schluckte, Spezial-Einsätze */
  readonly tally = { raw: 0, reduced: 0, shielded: 0, specials: 0 };
  private wasReady = false;
  /** BORK: der Bruchteil eines Punkts, der noch nicht abgezogen ist (je Blob) */
  private owe = new Map<number, number>();

  private sim: Sim;
  private host: HeroHost;

  constructor(sim: Sim, host: HeroHost, def: HeroDef) {
    this.sim = sim; this.host = host;
    this.def = def;
    // Runde 3, Phase 2/3: mit der Evolution (mehr Mana) startet der Blob mit seinem ganzen Mana; ohne ist es wie vorher def.stats.mana
    const mx = sim.evo ? this.values().mana : def.stats.mana;
    this.mana = Math.min(mx, Math.max(0, mx * COMBAT.manaStart));
    this.wasReady = this.ready;
  }

  values(): HeroValues {
    const S = this.sim;
    const v = heroValues(this.def, { blob: S.blob, perks: S.perks, level: S.level, parts: S.parts, flying: S.flying, boni: S.boni, evo: S.evo, shop: S.shop });
    // Gespräch 2: passive neue Mutationen und neue Artefakte wirken auch auf die Heldenwerte (Schaden, Tempo, Krit, Schutz)
    const pSch = S.passivSumme('schaden') + S.artSumme('schaden');
    const pTe = S.passivSumme('tempo') + S.artSumme('tempo');
    const pKr = S.passivSumme('krit') + S.artSumme('krit');
    const pKm = S.passivSumme('kritmul') + S.artSumme('kritmul');
    const pVe = S.passivSumme('vert') + S.artSumme('vert');
    // Overnight 01: Begegnungs-Wirkungen aufs Angriffstempo (Rußbert-Fenster, Tick, geliehene Windkraft)
    const ovT = ovAngriffTempoFaktor(S.ov, S.time);
    if (pSch === 0 && pTe === 0 && pKr === 0 && pKm === 0 && pVe === 0 && ovT === 1) return v;
    return { ...v, str: v.str * (1 + pSch), agi: v.agi * (1 + pSch), partBase: v.partBase * (1 + pSch), atk: v.atk * (1 + pTe) * ovT,
      crit: v.crit + pKr, critMul: v.critMul + pKm, armour: v.armour + pVe };
  }
  get manaMax() { return this.values().mana; }
  get specialCdMax() { return this.def.special.cooldown * this.sim.zeitK * (this.sim.evo ? this.values().abkling : 1); }
  /** gerade mitten in der Spezialfähigkeit (Sprung oder Salve) */
  get busy() { return !!this.leap || !!this.barrage; }
  get ready(): boolean {
    const S = this.sim, m = S.main;
    return !S.over && !S.encore && S.pending <= 0 && !!m?.alive && this.mana >= this.def.special.mana && this.specialCd <= 0 && !this.busy;
  }
  /** fliegt dieser Blob gerade im Body Slam? (dann kein Laufen, kein Primärangriff) */
  airborne(b: Fighter) { return this.leap?.who === b.id; }

  private targetById(id: number): Target | undefined {
    if (!id) return undefined;
    return this.sim.enemies.find((e) => e.id === id && e.alive) ?? this.sim.meteors.find((m) => m.id === id && !m.burst);
  }

  // ---------------------------------------------------------------- Schaden
  /** ein Treffer des Helden: `power` × Wert (× Primär-Stufe, × geteilt, × Mutationen), Krit × `v.critMul` */
  strike(b: Fighter, scale: ScaleStat, power: number, primary: boolean) {
    const S = this.sim, v = this.values();
    const crit = S.rnd() < v.crit;
    const up = primary ? 1 + PART_HERO.perLevel * (S.lvl('tackle') - 1) : 1;
    const split = S.splitLeft > 0 ? COMBAT.splitShare : 1;
    const dmg = power * v[scale] * Math.max(1, up) * split * dmgFactor(S.blob, b.hp / b.max) * (crit ? v.critMul : 1);
    return { dmg: Math.max(1, Math.round(dmg)), crit };
  }

  /** DIE Stelle, an der ein Blob Schaden nimmt (Schläge, Schüsse, Stacheln, Knall, Gift, Blutung, Strahlung, Boden): erst die Verringerung
   * (BORK 10 %; Bruchteile werden gesammelt, damit auch 1-Punkt-Gift wirklich 10 % weniger macht), dann der Schild. Gibt die ganzen Punkte
   * zurück, die vom Leben abgehen, und was der Schild schluckte – die Sim zieht `lost` ab (außer im GM-Gottmodus). */
  takeDamage(b: Fighter, amount: number): { lost: number; shielded: number } {
    if (!(amount > 0)) return { lost: 0, shielded: 0 };
    const red = clamp(this.def.reduction, 0, 0.95);
    let pts = amount;
    if (red > 0) {
      const total = amount * (1 - red) + (this.owe.get(b.id) ?? 0);
      pts = Math.floor(total + 1e-9);
      this.owe.set(b.id, total - pts);
    }
    this.tally.raw += amount; this.tally.reduced += pts;
    let shielded = 0, geplatzt = false;
    if (this.shield > 0 && pts > 0) {
      shielded = Math.min(this.shield, pts);
      this.shield -= shielded; pts -= shielded;
      this.tally.shielded += shielded;
      const m = this.sim.main;
      this.host.emit({ e: 'shield', state: this.shield > 0 ? 'treffer' : 'zerbrochen', who: m.id, amount: shielded, left: this.shield, max: this.shieldMax });
      if (this.shield <= 0) { this.shield = 0; this.shieldT = 0; geplatzt = true; }
    }
    // Gespräch 6: Biomasseschild (Überschüssige Biomasse) schluckt den Rest; Häutung bei zerbrochenem Schild
    if (this.sim.skill && pts > 0) {
      const extra = this.sim.skill.schildSchluck(b, pts);
      if (extra > 0) { shielded += extra; pts -= extra; this.tally.shielded += extra; }
    }
    if (geplatzt && this.sim.skill) this.sim.skill.haeutung(b);
    return { lost: pts, shielded };
  }

  // ---------------------------------------------------------------- Primärangriff
  /** das Intervall des Primärangriffs jetzt (Angriffstempo, Zeitperle; in der Vorführung nach dem Level-up schneller wie bisher) */
  interval() { return this.def.primary.interval / this.values().atk * this.sim.zeitK * (this.sim.encore ? 0.45 : 1) / (this.sim.skill ? this.sim.skill.tempoFaktor(this.sim.main) : 1); }

  /** der Primärangriff beginnt, wenn das Ziel in Reichweite ist (die Sim prüft vorher Abklingzeit, Lähmung, Vorführung). true = begonnen */
  tryPrimary(b: Fighter, t: Target, gap: number): boolean {
    const P = this.def.primary;
    if (gap > P.range) return false;
    if (P.kind === 'melee') { if (b.body) return false; b.body = this.startMelee(b, t); return true; }
    if (b.aim) return false;
    b.cds.tackle = this.interval();
    b.aim = { t: 0, dur: P.windup, target: t.id };
    this.host.emit({ e: 'windup', who: b.id, kind: 'shot', dur: P.windup, target: t.id, x: t.x, z: t.z });
    return true;
  }

  /** Nahkampf (auch der vom GM erzwungene „Tackle“ – bei PIP wird daraus ein Schuss beim Ende des Ausholens) */
  startMelee(b: Fighter, t: { id: number; x: number; z: number }): Action {
    const P = this.def.primary, dur = P.windup + COMBAT.recover;
    b.cds.tackle = this.interval();
    this.host.emit({ e: 'windup', who: b.id, kind: P.kind, dur: P.windup, target: t.id, x: t.x, z: t.z });
    this.host.emit({ e: 'attack', who: b.id, part: 'tackle', dur, tx: t.x, tz: t.z });
    return { part: 'tackle', t: 0, dur, target: t.id, tx: t.x, tz: t.z, fx: b.x, fz: b.z, done: 0, hit: [] };
  }

  /** abgebrochen: das Ziel ist weg; die Abklingzeit wird kurz, damit gleich das nächste kommt */
  private abort(b: Fighter, target: number) {
    b.cds.tackle = Math.min(b.cds.tackle ?? 0, 0.15);
    this.host.emit({ e: 'abort', who: b.id, target });
  }

  /** ein Schritt des Nahkampfs: zusammenziehen (zielt mit), dann der Satz nach vorn, Aufprall genau bei `windup` */
  meleeStep(b: Fighter, a: Action, dt: number) {
    const P = this.def.primary, W = P.windup;
    a.t += dt;
    if (!a.done) {
      const t = this.targetById(a.target);
      if (!t) { b.body = null; this.abort(b, a.target); return; }
      const lungeAt = W * COMBAT.lungeAt;
      if (a.t < lungeAt) { a.tx = t.x; a.tz = t.z; a.fx = b.x; a.fz = b.z; }
      else if (P.kind === 'melee') {
        const len = Math.hypot(a.tx - a.fx, a.tz - a.fz) || 1;
        const go = clamp(len - b.r - t.r - 0.05, 0, P.range + 0.5);
        const k = clamp((a.t - lungeAt) / Math.max(1e-3, W - lungeAt)), s = k * (2 - k);
        b.x = a.fx + ((a.tx - a.fx) / len) * go * s; b.z = a.fz + ((a.tz - a.fz) / len) * go * s;
      }
      if (a.t >= W) {
        a.done = 1;
        if (P.kind === 'shot') this.fire(b, t, P.power, 0, 'primary');
        else if (Math.hypot(t.x - b.x, t.z - b.z) - t.r - b.r <= COMBAT.meleeLand && !a.hit.includes(t.id)) {
          a.hit.push(t.id);
          this.impact(b, t, a.hit);
          const kn = this.host.kn();
          b.kx = -Math.sin(b.yaw) * COMBAT.bounce * kn; b.kz = -Math.cos(b.yaw) * COMBAT.bounce * kn;
        } else this.host.emit({ e: 'miss', x: b.x, z: b.z });
      }
    }
    if (a.t >= a.dur && b.body === a) b.body = null;
  }

  /** der Aufprall: Schaden, Rückstoß; ab Tackle-Stufe 3 die Aufprallwelle (jeder andere einmal) */
  private impact(b: Fighter, t: Target, hit: number[]) {
    const P = this.def.primary, S = this.sim;
    if (isMeteor(t)) { this.host.hitMeteor(t); return; }
    const { dmg, crit } = this.strike(b, P.scale, P.power, true);
    this.host.hurtEnemy(t, dmg, crit, 'tackle', b.x, b.z, P.knock, !b.main);
    if (S.lvl('tackle') >= 3) this.splash(t, dmg, 'tackle', hit, !b.main);
  }

  private splash(t: Enemy, dmg: number, source: HitSource, hit: number[], teil = false) {
    this.host.emit({ e: 'burst', x: t.x, z: t.z, foe: false, r: PART_HERO.splashR });
    for (const o of [...this.sim.enemies]) {
      if (o === t || !o.alive || hit.includes(o.id) || Math.hypot(o.x - t.x, o.z - t.z) > PART_HERO.splashR + o.r) continue;
      hit.push(o.id);
      this.host.hurtEnemy(o, Math.max(1, Math.round(dmg * PART_HERO.splashShare)), false, source, t.x, t.z, 3, teil);
    }
  }

  /** PIP zielt: nach `windup` fliegt der Schuss; ist das Ziel vorher tot, wird abgebrochen */
  aimStep(b: Fighter, dt: number) {
    const a = b.aim;
    if (!a) return;
    a.t += dt;
    const t = this.targetById(a.target);
    if (!t) { b.aim = null; this.abort(b, a.target); return; }
    if (a.t < a.dur) return;
    b.aim = null;
    this.fire(b, t, this.def.primary.power, 0, 'primary');
  }

  /** ein sichtbares Geschoss auf `t`: Schaden und Krit stehen beim Abschuss fest, landen aber erst beim Auftreffen */
  private fire(b: Fighter, t: Target, power: number, off: number, kind: 'primary' | 'barrage') {
    const P = this.def.primary, S = this.sim, sp = (P.shotSpeed ?? 16) * (S.skill ? S.skill.projektilFaktor() : 1);
    const { dmg, crit } = this.strike(b, P.kind === 'shot' ? P.scale : 'agi', power, kind === 'primary');
    const ang = Math.atan2(t.x - b.x, t.z - b.z) + off;
    const s: Shot = {
      id: this.host.nextId(), x: b.x + Math.sin(ang) * b.r * 0.6, z: b.z + Math.cos(ang) * b.r * 0.6, vx: Math.sin(ang) * sp, vz: Math.cos(ang) * sp,
      life: (Math.max(P.range, 4) + COMBAT.shotSlack) / sp, foe: false, dmg, target: t.id, source: kind === 'barrage' ? 'barrage' : P.kind === 'shot' ? 'bioshot' : 'tackle',
      crit, split: 0, skip: 0, hero: kind, teil: !b.main,
    };
    if (kind === 'primary' && S.lvl('tackle') >= 3) s.splash = true;
    S.shots.push(s);
    this.host.emit({ e: 'shot', shot: s.id, foe: false, hero: kind, crit });
  }

  /** ein Geschoss des Helden fliegt: es folgt nur seinem Ziel, trifft nur dieses (einmal) und verpufft, wenn das Ziel weg ist */
  shotStep(s: Shot, dt: number) {
    const t = this.targetById(s.target);
    if (!t) { s.life = 0; this.host.emit({ e: 'fizzle', shot: s.id, x: s.x, z: s.z }); return; }
    const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz) || 1, sp = Math.hypot(s.vx, s.vz);
    const turn = 1 - Math.exp(-10 * dt);
    s.vx += ((dx / d) * sp - s.vx) * turn; s.vz += ((dz / d) * sp - s.vz) * turn;
    s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt;
    const S = this.sim;
    if (S.windX || S.windZ) { s.x += S.windX * 0.25 * dt; s.z += S.windZ * 0.25 * dt; }
    if (Math.hypot(t.x - s.x, t.z - s.z) <= t.r + COMBAT.shotHit) {
      s.life = 0;
      this.host.emit({ e: 'burst', x: s.x, z: s.z, foe: false, r: s.splash ? 1.2 : 0.5 });
      if (isMeteor(t)) { this.host.hitMeteor(t); return; }
      const hit = [t.id];
      this.host.hurtEnemy(t, s.dmg, s.crit, s.source, s.x - s.vx * 0.1, s.z - s.vz * 0.1, this.def.primary.knock, s.teil);
      if (s.splash) this.splash(t, s.dmg, s.source, hit, s.teil);
      return;
    }
    if (s.life <= 0) this.host.emit({ e: 'fizzle', shot: s.id, x: s.x, z: s.z });
  }

  // ---------------------------------------------------------------- Spezialfähigkeit
  /** per Knopf: false bei zu wenig Mana, Abklingzeit, tot, Level-up-Pause, Vorführung, Ende, schon mitten drin (oder Barrage ohne Ziel) */
  useSpecial(): boolean {
    if (!this.ready) return false;
    const S = this.sim, b = S.main, D = this.def.special;
    if (D.kind === 'barrage' && !this.barrageTarget(b, 0)) return false;
    const voll = this.mana >= this.manaMax - 1e-6;
    const sp = S.skill ? S.skill.spezialBoost(voll) : { boost: 1, wiederholung: 0 };
    this.spezBoost = sp.boost; this.overmind = sp.wiederholung;
    this.mana -= D.mana;
    this.specialCd = this.specialCdMax;
    this.tally.specials++;
    this.host.emit({ e: 'mana', mana: this.mana, max: this.manaMax, ready: false, spent: D.mana });
    if (S.skill) S.skill.manaAusgegeben(b, D.mana);
    this.wasReady = false;
    if (D.kind === 'slam') {
      // abgebrochenes Ausholen: der Sprung geht vor
      if (b.body?.part === 'tackle' && !b.body.done) { this.abort(b, b.body.target); b.body = null; }
      b.aim = null;
      const t = this.targetById(b.goalId);
      let tx = b.x, tz = b.z;
      if (t) {
        const d = Math.hypot(t.x - b.x, t.z - b.z) || 1, go = clamp(d - t.r - b.r * 0.5, 0, 3);
        tx = b.x + ((t.x - b.x) / d) * go; tz = b.z + ((t.z - b.z) / d) * go;
      }
      const spot = { x: tx, z: tz, r: b.r };
      this.host.contain(spot, S.flying);
      this.leap = { who: b.id, t: 0, dur: D.leap ?? 0.55, fx: b.x, fz: b.z, tx: spot.x, tz: spot.z };
      this.host.emit({ e: 'special', kind: 'slam', phase: 'start', who: b.id, x: spot.x, z: spot.z, r: D.radius ?? 3, dur: this.leap.dur });
    } else if (D.kind === 'barrage') {
      this.barrage = { who: b.id, t: 0, fired: 0, of: Math.max(1, D.shots ?? 5), target: b.goalId, boost: this.spezBoost };
      this.host.emit({ e: 'special', kind: 'barrage', phase: 'start', who: b.id, x: b.x, z: b.z, r: 0, dur: (this.barrage.of - 1) * (D.gap ?? 0.09) });
      this.barrageStep(0);
    } else {
      const basis = Math.max(1, Math.round((D.shieldShare ?? 0.25) * b.max * intFaktor(this.def, this.values()).spezial * this.spezBoost));
      const echo = this.overmind; this.spezBoost = 1; this.overmind = 0;
      const amount = Math.max(1, Math.round(basis * (1 + echo)));
      this.shield = this.shieldMax = amount; this.shieldT = D.duration ?? 5;
      this.host.emit({ e: 'special', kind: 'fortress', phase: 'start', who: b.id, x: b.x, z: b.z, r: b.r, dur: this.shieldT });
      this.host.emit({ e: 'shield', state: 'an', who: b.id, amount, left: amount, max: amount });
    }
    return true;
  }

  /** wohin der nächste Schuss der Salve geht: das aktuelle Ziel, sonst das nächste lebende in Reichweite */
  private barrageTarget(b: Fighter, prefer: number): Enemy | undefined {
    const S = this.sim, reach = this.def.primary.range + 2;
    const p = prefer ? S.enemies.find((e) => e.id === prefer && e.alive && !e.dummy) : undefined;
    if (p) return p;
    const cur = S.enemies.find((e) => e.id === b.goalId && e.alive && !e.dummy);
    if (cur) return cur;
    let best: Enemy | undefined, bd = reach;
    for (const e of S.enemies) { if (!e.alive || e.dummy) continue; const d = Math.hypot(e.x - b.x, e.z - b.z) - e.r - b.r; if (d < bd) { bd = d; best = e; } }
    return best;
  }

  private barrageStep(dt: number) {
    const B = this.barrage, D = this.def.special, S = this.sim;
    if (!B) return;
    B.t += dt;
    const b = S.blobs.find((v) => v.id === B.who && v.alive);
    if (!b) { this.barrage = null; return; }
    const gap = D.gap ?? 0.09, spread = D.spread ?? 0.35;
    while (B.fired < B.of && B.t >= B.fired * gap) {
      const t = this.barrageTarget(b, B.target);
      if (!t) { B.fired = B.of; break; }
      B.target = t.id;
      const k = B.fired++, off = B.of > 1 ? (k / (B.of - 1) - 0.5) * spread : 0;
      this.fire(b, t, (D.power ?? 0.65) * intFaktor(this.def, this.values()).spezial * (B.boost ?? 1), off, 'barrage');
      this.host.emit({ e: 'special', kind: 'barrage', phase: 'shot', who: b.id, x: b.x, z: b.z, r: 0, dur: 0, n: B.fired });
    }
    if (B.fired >= B.of) { this.barrage = null; this.spezBoost = 1; this.overmind = 0; this.host.emit({ e: 'special', kind: 'barrage', phase: 'end', who: b.id, x: b.x, z: b.z, r: 0, dur: 0, n: B.of }); }
  }

  private leapStep(dt: number) {
    const L = this.leap;
    if (!L) return;
    const b = this.sim.blobs.find((v) => v.id === L.who && v.alive);
    if (!b) { this.leap = null; return; }
    L.t += dt;
    const k = clamp(L.t / L.dur), s = k * k * (3 - 2 * k);
    b.x = L.fx + (L.tx - L.fx) * s; b.z = L.fz + (L.tz - L.fz) * s;
    b.vx = b.vz = 0; b.kx = b.kz = 0; b.body = null; b.aim = null;
    if (L.t >= L.dur) this.land(b);
  }

  /** Body Slam schlägt auf: jeder Gegner (und Meteor) im Radius genau einmal, mit Rückstoß */
  land(b: Fighter) {
    const L = this.leap, D = this.def.special, S = this.sim;
    if (!L) return;
    this.leap = null;
    b.x = L.tx; b.z = L.tz;
    const r = D.radius ?? 3, hit: number[] = [];
    const boost = this.spezBoost, echo = this.overmind; this.spezBoost = 1; this.overmind = 0;
    for (const e of [...S.enemies]) {
      if (!e.alive || e.dummy || hit.includes(e.id) || Math.hypot(e.x - b.x, e.z - b.z) > r + e.r) continue;
      hit.push(e.id);
      const { dmg, crit } = this.strike(b, D.scale ?? 'str', (D.power ?? 2.2) * intFaktor(this.def, this.values()).spezial * boost, false);
      this.host.hurtEnemy(e, dmg, crit, 'slam', b.x, b.z, D.knock ?? 9);
    }
    // Overmind: jede dritte Spezialfähigkeit wird mit halber Stärke wiederholt (zweite Schockwelle)
    if (echo > 0) {
      this.host.emit({ e: 'burst', x: b.x, z: b.z, foe: false, r });
      for (const e of [...S.enemies]) {
        if (!e.alive || e.dummy || Math.hypot(e.x - b.x, e.z - b.z) > r + e.r) continue;
        const { dmg, crit } = this.strike(b, D.scale ?? 'str', (D.power ?? 2.2) * intFaktor(this.def, this.values()).spezial * boost * echo, false);
        this.host.hurtEnemy(e, dmg, crit, 'slam', b.x, b.z, 0);
      }
    }
    for (const m of S.meteors) if (!m.burst && Math.hypot(m.x - b.x, m.z - b.z) <= r + m.r) this.host.hitMeteor(m);
    this.host.emit({ e: 'special', kind: 'slam', phase: 'land', who: b.id, x: b.x, z: b.z, r, dur: 0, n: hit.length, hits: hit });
  }

  /** jeder Kampfschritt (nicht in der Vorführung): Mana, Abklingzeit, Schild, Sprung, Salve */
  step(dt: number) {
    const S = this.sim, max = this.manaMax;
    if (S.main?.alive && !S.over) { const v = this.values(); this.mana = Math.min(max, this.mana + v.manaRegen * intFaktor(this.def, v).mana * dt); }
    if (this.mana > max) this.mana = max;
    this.specialCd = Math.max(0, this.specialCd - dt);
    if (this.shieldT > 0) {
      this.shieldT = Math.max(0, this.shieldT - dt);
      if (this.shieldT <= 0 && this.shield > 0) {
        const left = this.shield;
        this.shield = 0;
        this.host.emit({ e: 'shield', state: 'aus', who: S.main.id, amount: left, left: 0, max: this.shieldMax });
        this.host.emit({ e: 'special', kind: 'fortress', phase: 'end', who: S.main.id, x: S.main.x, z: S.main.z, r: S.main.r, dur: 0 });
      }
    }
    this.leapStep(dt);
    this.barrageStep(dt);
    const ready = this.ready;
    if (ready !== this.wasReady) { this.wasReady = ready; if (ready) this.host.emit({ e: 'mana', mana: this.mana, max, ready: true }); }
  }

  /** vor der Vorführung nach dem Level-up: ein Sprung landet sofort, Ausholen und Zielen enden (die Salve wartet und geht danach weiter) */
  beforeEncore() {
    const L = this.leap;
    if (L) { const b = this.sim.blobs.find((v) => v.id === L.who && v.alive); if (b) this.land(b); else this.leap = null; }
    for (const b of this.sim.blobs) b.aim = null;
  }

  // ---------------------------------------------------------------- Zielwahl
  /** Kosten eines Ziels nach dem Befehl (kleiner = lieber): Stufe × 1000 + Maß. Nächster: Abstand; wenig LP: Rest-Leben; Fernkämpfer / Heiler
   * zuerst: diese (Abstand), sonst der Nächste. Geteilt: ein Ziel, das ein anderer kleiner Blob schon jagt, kostet mehr */
  private cost(b: Fighter, u: Target): number {
    const S = this.sim, d = Math.hypot(u.x - b.x, u.z - b.z);
    if (isMeteor(u)) return 1000 + d;
    const shared = S.splitLeft > 0 && S.blobs.some((o) => o !== b && o.alive && o.goalId === u.id) ? 3.5 : 0;
    const near = d < COMBAT.prioRange;
    switch (S.command) {
      case 'schwach': return near ? u.hp + shared : 1000 + d + shared;
      case 'fern': return near && u.def.ranged && !u.def.healer ? d + shared : 1000 + d + shared;
      case 'heiler': return near && u.def.healer ? d + shared : 1000 + d + shared;
      default: return d + shared;
    }
  }

  /** das Ziel dieses Blobs jetzt. Fokus (angetippt) gilt sofort; sonst wird nur gewechselt, wenn das neue um `retargetMargin` besser ist und
   * der letzte Wechsel `retargetMin` s her ist; während Ausholen / Zielen bleibt das Ziel. Setzt `goalId`, zählt echte Wechsel in `switches` */
  pickTarget(b: Fighter): Target | null {
    const S = this.sim;
    // Dormant guardians are optional. An explicit tap can still send the hero to one.
    const foes = S.enemies.filter((e) => e.alive && !e.dummy && (!e.poi || e.aggro || S.focus === e.id));
    const cur = this.targetById(b.goalId);
    const pick = (t: Target | null | undefined): Target | null => {
      const id = t?.id ?? 0;
      if (id !== b.goalId) {
        if (cur && id) b.switches++;
        if ((cur && isMeteor(cur)) || (t && isMeteor(t))) b.meteorT = S.time;
        b.goalId = id; b.switchT = S.time;
      }
      return t ?? null;
    };
    if (S.focus) { const f = foes.find((e) => e.id === S.focus); if (f) return pick(f); }
    // Runde 3: auch im Sturzflug (Flügel) bleibt das Ziel – er fliegt durch die Gegner, danach ist plötzlich ein anderer näher
    if (cur && ((b.body?.part === 'tackle' && !b.body.done) || b.body?.part === 'sprungfuesse' || b.aim)) return cur;
    let best: Target | null = null, bc = Infinity, nearest = Infinity;
    for (const e of foes) {
      const c = this.cost(b, e);
      if (c < bc) { bc = c; best = e; }
      nearest = Math.min(nearest, Math.hypot(e.x - b.x, e.z - b.z));
    }
    // a meteor close by is worth a blow when no enemy is near (a command with prey in its pool goes first)
    if (!best || bc >= 1000 || S.command === 'nah') {
      let m: Meteor | null = null, md: number = COMBAT.meteorSee;
      for (const q of S.meteors) { if (q.burst) continue; const d = Math.hypot(q.x - b.x, q.z - b.z); if (d < md) { md = d; m = q; } }
      // Runde 3/9: hysteresis on both sides between a rock and a foe – a rock in reach wins while no enemy is closer than
      // `meteorFoe` (+1 m when a foe was the target); once a rock is the target, only a clearly closer enemy (0.75 m inside) takes over.
      // Without the second margin a blob that hovers at the border would flick between rock and foe every `retargetMin` s.
      const hold = cur && !isMeteor(cur) ? 1 : cur && isMeteor(cur) ? -0.75 : 0;
      if (m && (!best || nearest > Math.max(COMBAT.meteorFoe, md) + hold)) { best = m; bc = -1; }
    }
    if (!best) return pick(null);
    if (!cur) return pick(best);
    if (best === cur) return cur;
    if (S.time - b.switchT < COMBAT.retargetMin) return cur;
    // after a rock was given up for a foe, do not run straight back to one: a rock is never worth ping-ponging between it and an
    // enemy that is still alive (the gap only becomes reachable again after `METEOR_RUHE` s, or when the foe is gone)
    if (isMeteor(best) && !isMeteor(cur) && S.time - (b.meteorT ?? -99) < METEOR_RUHE) return cur;
    // the meteor rule above decides by itself (with its own margin)
    if (bc < 0 || isMeteor(cur)) return pick(best);
    const cc = this.cost(b, cur);
    const higher = Math.floor(bc / 1000) < Math.floor(cc / 1000);
    // a target the blob can hit right now stays (reach of its primary + `stickReach`): a blow throws it back and the neighbour is suddenly
    // nearer – without this the blob would swing between the two. Only a higher tier of the command (or a tap) takes it away
    if (!higher && Math.hypot(cur.x - b.x, cur.z - b.z) - cur.r - b.r <= this.def.primary.range + COMBAT.stickReach) return cur;
    const better = higher || bc < cc * (1 - COMBAT.retargetMargin);
    return better ? pick(best) : cur;
  }

  // ---------------------------------------------------------------- Laufen
  /** ist der Weg in Richtung (dx, dz) über `look` m frei? Feldrand (mit `edge` m Abstand), Pflanzen / Steine, ganze Meteore, Wasser */
  private open(b: Fighter, dx: number, dz: number, look: number, edge: number): boolean {
    const S = this.sim, px = b.x + dx * look, pz = b.z + dz * look;
    if ((Math.abs(px) > HALF_X - edge && Math.sign(dx) === Math.sign(px) && Math.abs(dx) > 0.2) ||
      (Math.abs(pz) > HALF_Z - edge && Math.sign(dz) === Math.sign(pz) && Math.abs(dz) > 0.2)) return false;
    const low = S.flying;
    for (const o of OBSTACLES) { if (low && o.low) continue; if (Math.hypot(px - o.x, pz - o.z) < o.r + b.r + 0.15) return false; }
    for (const m of S.meteors) if (!m.burst && Math.hypot(px - m.x, pz - m.z) < m.r + b.r + 0.15) return false;
    if (GRID && !low) { const p = dryPoint(px, pz); if (Math.hypot(p.x - px, p.z - pz) > 0.05) return false; }
    return true;
  }

  /** wohin und wie schnell der Blob läuft: [Richtung x, Richtung z, Tempo]. Nahkampf: heran bis `meleeStop`. PIP: hält Abstand `keep.dist`
   * ± `band`; zu nah weicht er höchstens `maxBack` m am Stück gerade zurück, danach schräg im Bogen um den Verfolger (`KITE.spiral`), am Rand /
   * vor Hindernissen zur anderen Seite oder seitlich; im Wunschabstand ein leichtes Seitwärts beim Schießen. Geschossen wird dabei immer */
  walk(b: Fighter, t: Target | null, gap: number, dt: number, slowK: number): [number, number, number] {
    const S = this.sim, v = this.values(), K = this.def.keep;
    if (!t || b.body) { b.backed = Math.max(0, b.backed - KITE.backHeal * dt); return [0, 0, 0]; }
    const pace = v.speed * slowK * rageMove(S.blob, b.hp / b.max) * (S.skill ? S.skill.tempoLauf(b) : 1);
    const toward = (k: number): [number, number, number] => { const [mx, mz] = this.host.steer(b.x, b.z, b.r, t.x, t.z, b.side, S.flying); return [mx, mz, pace * k]; };
    if (this.def.primary.kind !== 'shot' || !K) {
      b.backed = 0;
      const stop = S.has('schere') ? COMBAT.meleeStopSchere : COMBAT.meleeStop;
      return gap > stop ? toward(gap < 1.4 ? 0.6 : 1) : [0, 0, 0];
    }
    // a shooter at a meteor: into range, then stand
    if (isMeteor(t)) { b.backed = Math.max(0, b.backed - KITE.backHeal * dt); return gap > this.def.primary.range * 0.85 ? toward(1) : [0, 0, 0]; }
    const d = Math.hypot(t.x - b.x, t.z - b.z) || 1, ax = (b.x - t.x) / d, az = (b.z - t.z) / d;
    // sideways round the target: this side if it is free, else the other, else none
    const side = (k: number): [number, number, number] => {
      for (const s of [b.side, -b.side]) {
        const sx = -az * s, sz = ax * s;
        if (this.open(b, sx, sz, KITE.look, 1)) { if (s !== b.side) { b.side = s; b.strafeT = 0; } return [sx, sz, pace * k]; }
      }
      return [0, 0, 0];
    };
    // round and away at once (`KITE.spiral` from straight away): holds the distance against a slower chaser while PIP circles it – never a
    // straight run. Blocked (stone, water, edge) → the next free way of `KITE.escape` (flatter, sideways, at last slanting past the chaser),
    // each first to this side, then to the other; all blocked → stand and shoot
    const spiral = (): [number, number, number] => {
      for (const th of [KITE.spiral, ...KITE.escape]) {
        const c = Math.cos(th), sn = Math.sin(th);
        for (const s of [b.side, -b.side]) {
          const dx = ax * c - az * s * sn, dz = az * c + ax * s * sn;
          if (this.open(b, dx, dz, KITE.look, th > 1.2 ? 1 : K.wall)) { if (s !== b.side) { b.side = s; b.strafeT = 0; } return [dx, dz, pace]; }
        }
      }
      return [0, 0, 0];
    };
    let out: [number, number, number];
    let backing = false;
    if (gap > K.dist + K.band || gap > this.def.primary.range) out = toward(1);
    else if (gap < K.dist - K.band) {
      // too close: first straight back (at most `maxBack` m in a row), then in a spiral round the chaser
      if (b.backed < K.maxBack && this.open(b, ax, az, KITE.look, K.wall)) { out = [ax, az, pace]; backing = true; }
      else out = spiral();
    } else {
      // in the wished distance: a light sideways step while shooting, now and then the other way
      b.strafeT += dt;
      if (b.strafeT > KITE.strafeFlip) { b.strafeT = 0; b.side = -b.side; }
      out = side(KITE.strafe);
    }
    if (backing) b.backed += pace * dt;
    else b.backed = Math.max(0, b.backed - KITE.backHeal * dt);
    return out;
  }
}
