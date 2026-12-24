/** Runde 4 (Gespräch 10): das Charakterinventar als reine Daten – kein DOM, kein three.
 *
 * Alles, was das Inventar im laufenden Spiel zeigt, wird hier aus der echten Sim gerechnet (Werte aus `sim.held.values()`/`sim.stats()`,
 * Mutationen aus `sim.parts`, Lauf-Historie aus `sim.partWahl`/`sim.bonus`/`sim.bilanz`). Die Oberfläche (src/ui/inventar.ts) liest nur.
 *
 * - Sechs Körperbereiche des bestehenden Mutationssystems: links Kopf, Hand, Füße – rechts Körper, Rücken, Spezial.
 *   (Chimera kann zwei Angriffsteile in einen Bereich legen: `SlotDetail.parts` hält deshalb alle Teile eines Bereichs.)
 * - Runde 5: Gradient der Augmentierung je Mutation (src/game/augment.ts) – sechs Grade mit festen Farben, die mit jeder
 *   Augmentierungsstufe (1–3) steigen; Mythisch (rot, sehr selten) nur über Platzkapsel 3/3. Reine Anzeige, keine Kampfänderung.
 * - Attribut-Beiträge werden in der Reihenfolge der echten Formel (heldenkampf.ts `heroValues`) zerlegt: Basiswert, Sternenshop,
 *   Evolution (`EvoBoni`), Stufenaufstieg (10 % je Level), Charakterprofil (GM-Charaktereditor), Verstärkungen (PERKS), Level-ups
 *   (ATTR_UP-Wahlen/Zufallsgaben), Mutationen, Artefakte. Gemeinsame Prozentboni teilen dieselbe Rechenbasis. */
import {
  ARTEFACTS, BASE_SPECIES, ELEMENTS, MUTATION_SLOT_NAMES, MUTATION_WERTE, PARTS, PERKS, SOURCE_NAMES,
  type ArtefactId, type MutationSlot, type PartId, type PerkId, type Source,
} from './data.ts';
import { ATTR_UP, attrPlus, COMBAT, GM_HERO, PART_HERO, PERK_HERO, attrFaktor, agiTempo, type AttrId } from './helden.ts';
import { lifeFactor, moveFactor, dmgFactor, rageMove, regenPerSecond } from './blobprofile.ts';
import { SHOP_WERTE, type ShopRanks } from './sternshopWerte.ts';
import { stufeText } from './stufen.ts';
import { SKILL_WERTE } from './skilltree/werte.ts';
import { EVO_KNOTEN } from './skilltree/daten.ts';
import {
  GRAD_INFO, GRAD_REIHE, MUT_GRAD_BASIS, gradFuer, gradIndex, gradNaechster,
  type GradDef, type GradId,
} from './augment.ts';
import { MOD_NUMBERS, type Sim } from './sim.ts';
import { FANGPFLANZE } from './karte.ts';
import { GRID } from './layout.ts';
import { bodenHier } from './kartenspiel.ts';
import { NEUE_ARTEFAKTE } from './erweiterungDaten.ts';
import { OVERNIGHT_SETS, OVERNIGHT_SET_BONI } from './overnightInhalte.ts';
import { ovAngriffTempoFaktor, ovBewegungFaktor, ovSchadenFaktor, ovSchutzFaktor } from './overnightBegegnungen.ts';
import { intFaktor } from './heldenkampf.ts';
import type { EvoBoni } from './evolution.ts';

export type MutationId = Exclude<PartId, 'tackle'>;
/** Runde 5: Grad der Augmentierung (sechs Grade, siehe src/game/augment.ts); alte Namen bleiben als Aliase erhalten */
export type Seltenheit = GradId;
export const SELTENHEIT_NAME: Record<GradId, string> = Object.fromEntries(GRAD_REIHE.map((g) => [g, GRAD_INFO[g].name])) as Record<GradId, string>;
export const SELTENHEIT_FARBE: Record<GradId, string> = Object.fromEntries(GRAD_REIHE.map((g) => [g, GRAD_INFO[g].farbe])) as Record<GradId, string>;
export const MUT_RARITAET: Readonly<Record<MutationId, GradId>> = MUT_GRAD_BASIS;
export { GRAD_INFO, GRAD_REIHE, MUT_GRAD_BASIS, gradFuer, gradIndex, gradNaechster };
export type { GradDef, GradId };
export const MUTATIONS_IDS: readonly MutationId[] = (Object.keys(PARTS) as PartId[]).filter((p): p is MutationId => p !== 'tackle');
export const MAX_MUT_STUFE = 3;

/** die sechs körperlichen Bereiche, symmetrisch um den Blob verteilt (links 3, rechts 3) */
export const SLOT_LINKS: readonly MutationSlot[] = ['kopf', 'hand', 'fuesse'];
export const SLOT_RECHTS: readonly MutationSlot[] = ['koerper', 'ruecken', 'spezial'];
export const SLOT_REIHE: readonly MutationSlot[] = [...SLOT_LINKS, ...SLOT_RECHTS];

/** die Namen der sechs Bereiche (wie im Mutationssystem) */
export const slotName = (slot: MutationSlot) => MUTATION_SLOT_NAMES[slot];
/** welche Mutationen es für einen Bereich gibt (Namen, in Tabellenreihenfolge) */
export const slotMoeglich = (slot: MutationSlot): string[] => MUTATIONS_IDS.filter((p) => PARTS[p].slot === slot).map((p) => PARTS[p].name);
/** dieselbe Liste mit dem Grundgrad (Stufe 1) – für den Tooltip eines leeren Slots */
export const slotMoeglichGrade = (slot: MutationSlot): { part: MutationId; name: string; grad: GradDef }[] =>
  MUTATIONS_IDS.filter((p) => PARTS[p].slot === slot).map((p) => ({ part: p, name: PARTS[p].name, grad: gradFuer(p, 1) }));

// ---------------------------------------------------------------- Kopf / Rahmen
export interface CharKopf {
  name: string; role: string; level: number; xp: number; xpNeed: number; punkte: number;
  hp: number; hpMax: number; mana: number; manaMax: number;
  planet: string; stufe: string; stufeName: string;
  zeit: number; kills: number;
}
/** die Kopfzeile des Inventars (Leben/Mana wie im HUD über alle Blobs – beim Teilen zählt die Summe) */
export function charKopf(sim: Sim): CharKopf {
  const blobs = sim.blobs;
  const hp = blobs.reduce((s, b) => s + (b.alive ? Math.max(0, b.hp) : 0), 0);
  const hpMax = blobs.reduce((s, b) => s + b.max, 0);
  const stufeName = sim.stufen.abschnitte.find((a) => a.nr === sim.stufe)?.name ?? '';
  return {
    name: sim.hero.name, role: sim.hero.role, level: sim.level, xp: sim.xp, xpNeed: sim.xpNeed, punkte: sim.pending,
    hp, hpMax, mana: Math.max(0, sim.mana), manaMax: sim.manaMax,
    planet: sim.planet?.name ?? sim.mapDef?.id ?? '', stufe: stufeText(sim.stufe, sim.stufen.gesamt), stufeName,
    zeit: sim.time, kills: sim.kills,
  };
}

// ---------------------------------------------------------------- Mutationen in den Bereichen
export interface SlotPart {
  part: MutationId; level: number; name: string;
  /** Grad der Augmentierung jetzt (Grundgrad + Stufe − 1); `rarity*` sind dieselben Werte unter den alten Namen */
  grade: GradId; gradeName: string; gradeFarbe: string; gradeIndex: number;
  rarity: GradId; rarityName: string; rarityFarbe: string;
  farbe: string; elementName: string; elementFarbe: string;
}
export interface SlotDetail { slot: MutationSlot; name: string; parts: SlotPart[]; }

function slotPart(p: MutationId, level: number): SlotPart {
  const d = PARTS[p], el = ELEMENTS[d.element], g = gradFuer(p, level);
  return {
    part: p, level, name: d.name,
    grade: g.id, gradeName: g.name, gradeFarbe: g.farbe, gradeIndex: g.index,
    rarity: g.id, rarityName: g.name, rarityFarbe: g.farbe,
    farbe: d.colour, elementName: el.name, elementFarbe: el.colour,
  };
}
/** alle ausgerüsteten Teile eines Bereichs (für gewöhnlich keins oder eins; Chimera kann zwei Angriffsteile erlauben) */
export function slotDetail(sim: Sim, slot: MutationSlot): SlotDetail {
  const parts: SlotPart[] = [];
  for (const p of MUTATIONS_IDS) if (PARTS[p].slot === slot) {
    const lv = sim.parts.get(p) ?? 0;
    if (lv > 0) parts.push(slotPart(p, lv));
  }
  return { slot, name: slotName(slot), parts };
}
/** die Slots links und rechts neben dem Blob */
export function slotsOf(sim: Sim): { links: SlotDetail[]; rechts: SlotDetail[] } {
  return { links: SLOT_LINKS.map((s) => slotDetail(sim, s)), rechts: SLOT_RECHTS.map((s) => slotDetail(sim, s)) };
}
/** alle Mutationen, die der Blob gerade trägt (in Tabellenreihenfolge) */
export function getragene(sim: Sim): SlotPart[] {
  const out: SlotPart[] = [];
  for (const p of MUTATIONS_IDS) { const lv = sim.parts.get(p) ?? 0; if (lv > 0) out.push(slotPart(p, lv)); }
  return out;
}

// ---------------------------------------------------------------- Tooltip einer Mutation
export interface MutSynergie { name: string; text: string }
export interface MutWert { label: string; wert: string }
export interface MutDetail {
  part: MutationId; name: string; rarity: Seltenheit; rarityName: string; rarityFarbe: string; farbe: string;
  /** Runde 5: Grad der Augmentierung jetzt und der nächste Grad nach einer weiteren Stufe */
  grade: GradId; gradeName: string; gradeFarbe: string; gradeIndex: number; gradeText: string;
  basisGrade: GradId; basisGradeName: string; basisGradeFarbe: string;
  nextGradeName: string | null; nextGradeFarbe: string | null;
  slot: MutationSlot; slotName: string; level: number; maxLevel: number; origin: string;
  elementName: string; elementFarbe: string;
  ability: string; werte: MutWert[]; extras: string[];
  next: { text: string; delta: string } | null;
  synergies: MutSynergie[];
}

/** aktive Synergiepaare des Spiels (aus PARTS[...].synergie) */
export const SYNERGIE_PAARE: readonly (readonly [MutationId, MutationId])[] = [
  ['schere', 'stirnauge'], ['fluegel', 'sprungfuesse'], ['panzer', 'spiegelhaut'], ['dornenpanzer', 'spiegelhaut'], ['dornenpanzer', 'klettfuesse'],
];
/** welche Synergien jetzt wirken (beide Teile getragen) */
export function aktiveSynergien(sim: Sim): MutSynergie[] {
  const out: MutSynergie[] = [];
  for (const [a, b] of SYNERGIE_PAARE) {
    if (sim.has(a) && sim.has(b)) out.push({ name: `${PARTS[a].name} + ${PARTS[b].name}`, text: PARTS[a].synergie ?? PARTS[b].synergie ?? '' });
  }
  return out;
}
/** die zu `p` aktiven Synergien (Name nennt beide Teile) */
export function synergienVon(sim: Sim, p: MutationId): MutSynergie[] {
  return aktiveSynergien(sim).filter((s) => s.name.includes(PARTS[p].name));
}

const fmt = (n: number, d = 1) => n.toLocaleString('de-DE', { maximumFractionDigits: d });
const M = (n: number) => `${fmt(n, 2)} m`;

/** aktueller Grundschaden eines Angriffsteils (wie sim.ts/strikeDamage: Mutationsgrundschaden × power × (1 + 0,45 je Stufe) × Paarbons
 * × Dominantes-Gen-Faktor; vor Krit, ohne die zufällige Streuung 0,9–1,1 und ohne situative Skill-Faktoren) */
export function partSchaden(sim: Sim, p: PartId, lv = sim.lvl(p)): number | null {
  const d = PARTS[p];
  if (!d.power) return null;
  const base = sim.stats().schaden;
  const pair = p === 'sprungfuesse' && sim.has('fluegel') ? 1 + MUTATION_WERTE.sprungfuesse.fluegelBonus : 1;
  const mut = sim.skill ? sim.skill.mutWert(p) : 1;
  const syn = d.synergieMit && sim.has(d.synergieMit) ? 1 + (d.synergieBonus ?? 0.25) : 1;
  const split = sim.splitLeft > 0 ? COMBAT.splitShare : 1;
  const roh = base * d.power * (1 + PART_HERO.perLevel * (Math.max(1, lv) - 1)) * split * pair * syn * dmgFactor(sim.blob, sim.main.hp / sim.main.max);
  const hit = Math.max(1, Math.round(roh)) + Math.round(sim.artSumme('biss'));
  return Math.max(1, Math.round(hit * mut));
}

/** alle Werte eines getragenen Teils für den Tooltip (nur echte Daten aus PARTS/sim) */
export function mutDetail(sim: Sim, p: MutationId): MutDetail {
  const d = PARTS[p], lv = Math.max(1, sim.lvl(p));
  const g = gradFuer(p, lv), basis = gradFuer(p, 1), nextG = gradNaechster(p, lv), el = ELEMENTS[d.element];
  const origin = d.from ? BASE_SPECIES[d.from].name : 'Unbekannt';
  const werte: MutWert[] = [];
  const dmg = partSchaden(sim, p, lv);
  if (dmg !== null) werte.push({ label: 'Schaden', wert: String(dmg) });
  if (d.cd > 0) {
    const cd = sim.cooldownOf(p) / (sim.main.slow > 0 ? MOD_NUMBERS.slowCd : 1);
    werte.push({ label: 'Abklingzeit', wert: `${fmt(cd, 2)} s` });
    if (cd > 0) werte.push({ label: 'Angriffe/s', wert: `${fmt(1 / cd, 2)}/s` });
  }
  if (d.range > 0) werte.push({ label: 'Reichweite', wert: M(d.range) });
  if (d.wert) werte.push({ label: 'Wirkung', wert: d.wert(lv) });
  let next: { text: string; delta: string } | null = null;
  if (lv < MAX_MUT_STUFE) {
    const text = d.up[Math.min(1, lv - 1)] ?? '';
    const dmgNext = partSchaden(sim, p, lv + 1);
    let delta = '';
    if (dmg !== null && dmgNext !== null) delta = `Schaden ${dmg} → ${dmgNext}`;
    else if (d.wert) delta = `Wirkung ${d.wert(lv)} → ${d.wert(lv + 1)}`;
    next = { text, delta };
  }
  return {
    part: p, name: d.name, rarity: g.id, rarityName: g.name, rarityFarbe: g.farbe, farbe: d.colour,
    grade: g.id, gradeName: g.name, gradeFarbe: g.farbe, gradeIndex: g.index, gradeText: g.text,
    basisGrade: basis.id, basisGradeName: basis.name, basisGradeFarbe: basis.farbe,
    nextGradeName: nextG?.name ?? null, nextGradeFarbe: nextG?.farbe ?? null,
    slot: d.slot ?? 'spezial', slotName: d.slot ? MUTATION_SLOT_NAMES[d.slot] : 'Primärangriff', level: lv, maxLevel: MAX_MUT_STUFE, origin,
    elementName: el.name, elementFarbe: el.colour,
    ability: d.ability ?? d.intro, werte, extras: [...(d.extras ?? [])], next, synergies: synergienVon(sim, p),
  };
}

// ---------------------------------------------------------------- Attribute
export type AttrKey = 'str' | 'int' | 'agi' | 'hp' | 'mana' | 'speed' | 'crit' | 'damage' | 'armour';
export type AttrArt = 'zahl' | 'mps' | 'prozent' | 'prozentpunkte';
export interface AttrPosten { label: string; wert: number; quelle?: string; prozent?: number }
export interface AttrInfo {
  key: AttrKey; label: string; lang: string; art: AttrArt; digits: number;
  value: number; base: number; diff: number;
  details?: { titel: string; posten: AttrPosten[]; gesamt: string }[]; posten: AttrPosten[]; invest: number; zufall: number; investId: AttrId | null;
  erklaerung: string; extra?: string;
}
export const ATTR_LABEL: Record<AttrKey, string> = {
  str: 'STR', int: 'INT', agi: 'AGI', hp: 'Max. HP', mana: 'Mana', speed: 'Lauftempo', crit: 'Krit', damage: 'Schaden', armour: 'Rüstung',
};
export const ATTR_LANG: Record<AttrKey, string> = {
  str: 'Stärke', int: 'Intelligenz', agi: 'Beweglichkeit', hp: 'Maximale HP', mana: 'Mana', speed: 'Lauftempo', crit: 'Krit-Chance',
  damage: 'Schaden', armour: 'Rüstung',
};
/** Die Beiträge bleiben ungerundet. Ein gemeinsamer Prozentblock (z. B. Lichtkern
 * und Sonnensiegel) bezieht sich für beide Quellen auf denselben Zwischenwert. */
class Rechnung {
  posten: AttrPosten[] = [];
  summe = 0;
  constructor(base: number) { this.plus('Basiswert', base); }
  plus(label: string, wert: number, quelle?: string, prozent?: number) {
    if (label !== 'Basiswert' && Math.abs(wert) < 1e-10) return;
    this.posten.push({ label, wert, quelle, prozent });
    this.summe += wert;
  }
  mal(label: string, faktor: number, quelle?: string) {
    this.plus(label, this.summe * (faktor - 1), quelle, (faktor - 1) * 100);
  }
}

function artefaktNamen(sim: Sim, art: string) {
  return [...sim.artefacts].filter(a => NEUE_ARTEFAKTE[a]?.effekt === art && sim.artPower(a) > 0)
    .map(a => ARTEFACTS[a].name).join(' + ');
}

function passiv(sim: Sim, r: Rechnung, art: string, faktor = 1, prozent = false) {
  const mut = sim.passivSumme(art), arte = sim.artSumme(art);
  const basis = prozent ? r.summe : faktor;
  if (mut) {
    const namen = [...sim.parts.keys()].filter(p => PARTS[p].passiv?.art === art).map(p => PARTS[p].name);
    let leihe = 0;
    for (const [p, lv] of sim.ovLeih) {
      const ps = PARTS[p].passiv;
      if (sim.has(p) || ps?.art !== art) continue;
      const anteil = ps.werte[Math.min(2, Math.max(0, Math.round(lv) - 1))];
      leihe += anteil;
      r.plus('Temporär', basis * anteil, PARTS[p].name + ' · Leihgabe', prozent ? anteil * 100 : undefined);
    }
    for (const set of OVERNIGHT_SETS) {
      if (OVERNIGHT_SET_BONI[set.planet]?.art === art && set.mutationen.every(p => sim.lvl(p.id as PartId) > 0))
        namen.push('Set ' + set.name);
    }
    r.plus('Mutationen', basis * (mut - leihe), namen.join(' + '), prozent ? (mut - leihe) * 100 : undefined);
  }
  if (arte) {
    const namen = artefaktNamen(sim, art);
    r.plus('Artefakte', basis * arte, namen, prozent ? arte * 100 : undefined);
  }
}

/** Tempo des Hauptblobs vor Richtungswahl und Beschleunigung (HeroFight.walk und Sim). */
export function laufJetzt(sim: Sim, tempo: number, r?: Rechnung) {
  const b = sim.main;
  const faktor = (name: string, f: number) => {
    tempo *= f;
    r?.mal('Temporär', f, name);
  };
  if (b.slow > 0) faktor('Klebrig', MOD_NUMBERS.slowWalk);
  if (b.daze > 0) faktor('Benommen', MOD_NUMBERS.hypWalk);
  faktor('Molli', ovBewegungFaktor(sim.ov));
  faktor('Wut', rageMove(sim.blob, b.hp / b.max));
  if (sim.skill) faktor('Skilltree', sim.skill.tempoLauf(b));
  if (!sim.flying && GRID) faktor('Boden', bodenHier(b.x, b.z)?.tempo ?? 1);
  if ((b.snaredUntil ?? 0) > sim.time) faktor('Fangpflanze', FANGPFLANZE.tempo);
  return tempo;
}

export function angriffeJetzt(sim: Sim) {
  return (sim.main.slow > 0 ? MOD_NUMBERS.slowCd : 1) / sim.held.interval();
}

function attrAus(key: AttrKey, art: AttrArt, roh: Rechnung, total: number, invest: number, zufall: number, investId: AttrId | null, erklaerung: string, extra?: string): AttrInfo {
  const posten = roh.posten, base = posten[0].wert;
  return { key, label: ATTR_LABEL[key], lang: ATTR_LANG[key], art, digits: key === 'speed' ? 3 : 2,
    value: total, base, diff: total - base, posten, invest, zufall, investId, erklaerung, extra };
}

export function attribute(sim: Sim): AttrInfo[] {
  const h = sim.hero, s = h.stats, v = sim.held.values(), blob = sim.blob, g = blob.stats;
  const pick = (id: AttrId) => sim.gewaehlt[id] ?? 0;
  const zuf = (id: AttrId) => sim.zufaelle.filter(z => z === id).length;
  const shop = (id: keyof ShopRanks) => (sim.shop?.[id] ?? 0) * SHOP_WERTE[id];
  const ev = (id: keyof EvoBoni) => sim.evo?.[id] ?? 0;
  const k = (id: AttrId) => attrFaktor(id, sim.boni[id]);
  const grow = 1 + COMBAT.levelGrowth * Math.max(0, sim.level - 1);
  const stufe = (p: PartId) => Math.min(2, Math.max(0, Math.round(sim.lvl(p)) - 1));

  function perk(r: Rechnung, id: PerkId, wert: number) {
    const start = sim.blob.perks[id];
    r.plus('Charakterprofil', start * wert, PERKS[id].name);
    r.plus('Verstärkungen', (sim.perks[id] - start) * wert, PERKS[id].name);
  }

  function grund(id: 'str' | 'agi' | 'int') {
    const r = new Rechnung(s[id]);
    r.plus('Sternenshop', id === 'int' ? shop('intelligenz') : shop('schaden') + (id === 'agi' ? shop('beweglichkeit') : 0));
    r.mal('Evolution', 1 + ev(id));
    r.mal('Stufenaufstieg', grow);
    if (id !== 'int') {
      perk(r, 'kraft', PERK_HERO.kraft);
      r.plus('Charakterprofil', g.dmg);
    }
    r.mal('Level-ups', k(id));
    if (id !== 'int') {
      if (r.summe < 1) r.plus('Mindestwert', 1 - r.summe);
      passiv(sim, r, 'schaden', 1, true);
    }
    return r;
  }
  const strRoh = grund('str'), agiRoh = grund('agi'), intRoh = grund('int');

  const hpTotal = sim.blobs.reduce((a, x) => a + x.max, 0);
  const hpRoh = new Rechnung(s.hp);
  hpRoh.plus('Sternenshop', shop('maxHp'));
  hpRoh.mal('Evolution', 1 + ev('leben'));
  hpRoh.mal('Charakterprofil', g.hp / GM_HERO.hpBase * lifeFactor(blob));
  hpRoh.mal('Level-ups', k('hp'));
  const haut = sim.perks.leben * PERK_HERO.leben;
  hpRoh.plus('Rundung', v.hp - haut - hpRoh.summe);
  perk(hpRoh, 'leben', PERK_HERO.leben);
  // Beim Teilen werden die einzelnen Maxima gerundet. Spätere HP-Wahlen wirken pro Teil.
  if (sim.splitLeft > 0) hpRoh.plus('Temporär', hpTotal - v.hp, 'Teilung · ' + sim.blobs.map(b => b.max).join(' + '));
  else if (hpTotal !== v.hp) hpRoh.plus('HP im Lauf', hpTotal - v.hp, 'Gespeichertes Maximum');

  const manaRoh = new Rechnung(s.mana);
  manaRoh.plus('Sternenshop', shop('mana'));
  manaRoh.mal('Evolution', 1 + ev('mana'));
  manaRoh.mal('Level-ups', k('mana'));

  const spRoh = new Rechnung(COMBAT.speedBase * (s.speed / 100));
  spRoh.plus('Sternenshop', COMBAT.speedBase * shop('tempo') / 100);
  spRoh.mal('Evolution', 1 + ev('lauf'));
  spRoh.mal('Charakterprofil', moveFactor(blob));
  for (const p of ['fluegel', 'schimmerfluegel'] as const) {
    if (sim.lvl(p) > 0) spRoh.mal('Mutationen', 1 + MUTATION_WERTE[p].tempo[stufe(p)], PARTS[p].name);
  }
  spRoh.mal('Level-ups', k('speed'));
  const speed = laufJetzt(sim, v.speed, spRoh);

  const auge = sim.lvl('stirnauge');
  const critRoh = new Rechnung(s.crit * 100);
  critRoh.plus('Sternenshop', shop('krit') * 100);
  critRoh.plus('Evolution', ev('krit') * 100);
  critRoh.plus('Charakterprofil', g.krit * 100);
  perk(critRoh, 'krit', PERK_HERO.krit * 100);
  if (sim.has('schere')) critRoh.plus('Mutationen', PART_HERO.schereKrit * 100, PARTS.schere.name);
  if (auge > 0) critRoh.plus('Mutationen', MUTATION_WERTE.stirnauge.krit[stufe('stirnauge')] * 100, PARTS.stirnauge.name);
  critRoh.plus('Level-ups', k('crit') * 100);
  passiv(sim, critRoh, 'krit', 100);

  // Primärwert vor Krit und Trefferrundung. Zielabhängige Skills werden erst am Gegner ausgewertet.
  const P = h.primary, scaleId = P.scale, sk = scaleId === 'str' ? strRoh : agiRoh;
  const dmgRoh = new Rechnung(s[scaleId] * P.power);
  for (const p of sk.posten.slice(1)) dmgRoh.plus(p.label, p.wert * P.power, p.quelle, p.prozent);
  const tackleF = 1 + PART_HERO.perLevel * (Math.max(1, sim.lvl('tackle')) - 1);
  dmgRoh.mal('Mutationen', tackleF, P.name);
  const split = sim.splitLeft > 0 ? COMBAT.splitShare : 1;
  dmgRoh.mal('Temporär', split, 'Teilung');
  const statisch = dmgFactor(blob, 1), aktuell = dmgFactor(blob, sim.main.hp / sim.main.max);
  dmgRoh.mal('Charakterprofil', statisch);
  dmgRoh.mal('Temporär', aktuell / statisch, 'Wut');
  const damage = v[scaleId] * P.power * tackleF * split * aktuell;

  const armRoh = new Rechnung(0), panzer = sim.lvl('panzer');
  armRoh.plus('Sternenshop', shop('ruestung'));
  armRoh.plus('Evolution', ev('panzer'));
  armRoh.plus('Charakterprofil', g.def);
  if (panzer > 0) armRoh.plus('Mutationen', 4 + (panzer - 1), PARTS.panzer.name);
  passiv(sim, armRoh, 'vert');

  const out: AttrInfo[] = [];
  out.push(attrAus('str', 'zahl', strRoh, v.str, pick('str'), zuf('str'), 'str',
    'Erhöht den Schaden von Nahkampf-Primärangriffen (z. B. Tank × STR) und den Grundschaden aller Mutationen (× Mittel aus STR und AGI).'));
  out.push(attrAus('int', 'zahl', intRoh, v.int, pick('int'), zuf('int'), 'int',
    'Jeder Punkt über dem Grundwert stärkt die Spezialfähigkeit (+4 %) und lädt Mana schneller (+3 % je Sekunde).'));
  out.push(attrAus('agi', 'zahl', agiRoh, v.agi, pick('agi'), zuf('agi'), 'agi',
    'Erhöht Fernkampf-Primärschaden (Bio Shot × AGI), den Grundschaden aller Mutationen und das Angriffstempo (bei PIP halb, gedeckelt).'));
  out.push(attrAus('hp', 'zahl', hpRoh, hpTotal, pick('hp'), zuf('hp'), 'hp',
    'Dein maximales Leben. Fällt es auf 0, endet der Lauf. HP-Wahlen und Dicke Haut erhöhen das Maximum.',
    `Dicke Haut: +${PERK_HERO.leben} Leben je Stufe.`));
  out.push(attrAus('mana', 'zahl', manaRoh, v.mana, pick('mana'), zuf('mana'), 'mana',
    'Vorrat für die Spezialfähigkeit. Lädt mit der Zeit nach (Grundtempo 4 pro Sekunde, durch INT schneller).'));
  out.push(attrAus('speed', 'mps', spRoh, speed, pick('speed'), zuf('speed'), 'speed',
    'Lauftempo in Metern pro Sekunde, mit dem dein Blob über den Boden hüpft. Bei Teilung gilt das Tempo des Hauptblobs.'));
  out.push(attrAus('crit', 'prozentpunkte', critRoh, v.crit * 100, pick('crit'), zuf('crit'), 'crit',
    'Ein Krit multipliziert den Schaden mit dem Krit-Faktor. Pp. steht für Prozentpunkte.',
    `Krit-Faktor: ×${fmt(v.critMul, 2)}${auge > 0 ? ' (durch Stirnauge)' : ''}.`));
  out.push(attrAus('damage', 'zahl', dmgRoh, damage, pick(scaleId), zuf(scaleId), scaleId,
    `„${P.name}“ nutzt ${scaleId.toUpperCase()} × ${fmt(P.power, 2)}. Grundschaden vor Krit, Rundung und Effekten beim Treffer.`,
    `Krit ×${fmt(v.critMul, 2)} · ${fmt(angriffeJetzt(sim), 2)} Angriffe/s.`));
  out.push(attrAus('armour', 'zahl', armRoh, v.armour, 0, 0, null,
    `Jeder Punkt Rüstung nimmt jedem Treffer ${fmt(COMBAT.armourPerPoint, 1)} Schaden ab (vor BORKs 10 % Schadensminderung${sim.skill ? ' und Skills' : ''}).`,
    sim.has('panzer') ? 'Panzer: +4 Rüstung auf Stufe 1, je weitere Stufe +1.' : 'Rüstung kommt vor allem vom Panzer (Körper).'));
  // Weitere Werte sind keine Zuschläge zur Hauptzahl (z. B. Schild ≠ Rüstung).
  function detail(key: AttrKey, titel: string, r: Rechnung, gesamt: string) {
    const a = out.find(x => x.key === key)!;
    (a.details ??= []).push({ titel, posten: r.posten, gesamt });
  }
  const km = new Rechnung(COMBAT.critMul);
  if (auge > 0) km.plus('Mutationen', MUTATION_WERTE.stirnauge.kritMul[stufe('stirnauge')] - COMBAT.critMul, PARTS.stirnauge.name);
  km.plus('Sternenshop', shop('kritSchaden'));
  passiv(sim, km, 'kritmul');
  detail('crit', 'Krit-Faktor', km, '×' + fmt(v.critMul, 3));

  const manaRate = new Rechnung(COMBAT.manaRegen);
  manaRate.plus('Sternenshop', shop('manaRegen'));
  manaRate.mal('INT', intFaktor(h, v).mana);
  detail('mana', 'Manaregeneration', manaRate, fmt(v.manaRegen * intFaktor(h, v).mana, 3) + '/s');

  const atk = new Rechnung(1 / P.interval);
  atk.mal('Verstärkungen', 1 + sim.perks.tempo * PERK_HERO.tempo, PERKS.tempo.name);
  atk.mal('Charakterprofil', g.atk);
  atk.mal('Level-ups', agiTempo(h, sim.boni.agi), 'AGI');
  atk.mal('Evolution', 1 + ev('tempo'));
  passiv(sim, atk, 'tempo', 1, true);
  atk.mal('Temporär', ovAngriffTempoFaktor(sim.ov, sim.time), 'Begegnung');
  atk.mal('Skilltree', sim.skill?.tempoFaktor(sim.main) ?? 1);
  atk.mal('Artefakte', 1 / sim.zeitK, ARTEFACTS.zeit.name);
  if (sim.encore) atk.mal('Temporär', 1 / 0.45, 'Vorführung');
  if (sim.main.slow > 0) atk.mal('Temporär', MOD_NUMBERS.slowCd, 'Klebrig');
  detail('damage', 'Angriffstempo', atk, fmt(angriffeJetzt(sim), 3) + '/s');
  const biss = Math.round(sim.artSumme('biss'));
  const schatten = ovSchadenFaktor(sim.ov, sim.main.hp / sim.main.max);
  if (biss || schatten !== 1) {
    const hit = new Rechnung(Math.max(1, Math.round(damage)));
    hit.plus('Artefakte', biss, artefaktNamen(sim, 'biss'));
    hit.mal('Temporär', schatten, 'Schattenhändler');
    const endwert = Math.round(hit.summe);
    hit.plus('Rundung', endwert - hit.summe);
    detail('damage', 'Treffer vor Ziel- und Skill-Effekten', hit, String(endwert));
  }
  const schild = new Rechnung(0);
  schild.plus('Temporär', sim.shield, schildName(sim));
  schild.plus('Temporär', sim.skill?.schildVon(sim.main.id) ?? 0, 'Biomasseschild');
  if (schild.summe > 0) detail('hp', 'Schild am Hauptblob', schild, fmt(schild.summe, 2));
  const reg = regeneration(sim);
  detail('hp', 'Selbstheilung bei fehlendem Leben', reg, fmt(reg.summe, 3) + '/s');
  return out;
}

function regeneration(sim: Sim) {
  const v = sim.held.values();
  const reg = new Rechnung(COMBAT.lifeRegen);
  reg.mal('Evolution', 1 + (sim.evo?.heilung ?? 0));
  const main = sim.main;
  if (sim.skill?.regenFuer && main.alive && main.hp > 0 && main.hp < main.max && main.poison <= 0 && main.bleed <= 0)
    reg.plus('Skilltree', sim.skill.regenFuer(main, 1) - v.regen);
  passiv(sim, reg, 'regen');
  if (main.poison > 0 || main.bleed > 0) reg.mal('Temporär', 0, main.poison > 0 ? 'Gift' : 'Blutung');
  if (main.poison <= 0) reg.plus('Charakterprofil', regenPerSecond(sim.blob) * main.max, 'Leuchtkörper');
  return reg;
}

/** Anzeige eines Attributwerts (ohne Einheit) */
export function attrZahl(info: AttrInfo, wert: number): string {
  const v = Number.isFinite(wert) ? wert : 0;
  const s = Math.abs(v).toLocaleString('de-DE', { maximumFractionDigits: info.digits });
  return v < 0 ? `-${s}` : s;
}
/** Hauptwert mit Einheit: „14,3“, „3,5 m/s“, „15 %“ */
export function attrWertText(info: AttrInfo): string {
  if (info.art === 'mps') return `${attrZahl(info, info.value)} m/s`;
  if (info.art === 'prozentpunkte') return `${attrZahl(info, info.value)} %`;
  return attrZahl(info, info.value);
}
/** Differenztext: „(+1,3)“, “(-8)”, “(+10 Pp.)”; leer, wenn unverändert */
export function attrDiffText(info: AttrInfo): string {
  const f = 10 ** info.digits;
  const d = Math.round(info.diff * f) / f;
  if (Math.abs(d) < 0.5 / f) return '';
  const sign = d > 0 ? '+' : '-';
  const s = attrZahl(info, Math.abs(d));
  return info.art === 'prozentpunkte' ? `(${sign}${s} Pp.)` : `(${sign}${s})`;
}
export function attrDiffKlasse(info: AttrInfo): '' | 'plus' | 'minus' {
  const f = 10 ** info.digits;
  const d = Math.round(info.diff * f) / f;
  return Math.abs(d) < 0.5 / f ? '' : d > 0 ? 'plus' : 'minus';
}

// ---------------------------------------------------------------- Reiter: Upgrades
export interface UpgradeZeile { titel: string; text: string; anzahl: number; farbe?: string; part?: PartId; artefakt?: ArtefactId; attrId?: AttrId; }
export interface UpgradeDaten {
  levelAufstiege: number;
  attr: UpgradeZeile[]; parts: UpgradeZeile[]; perks: UpgradeZeile[]; artefakte: UpgradeZeile[];
}
/** alle während dieses Laufs erhaltenen Verbesserungen mit Häufigkeit (Reiter „Upgrades“) */
export function upgrades(sim: Sim): UpgradeDaten {
  const attr: UpgradeZeile[] = [];
  for (const id of ['str', 'int', 'agi', 'hp', 'mana', 'speed', 'crit'] as AttrId[]) {
    const wahl = sim.gewaehlt[id] ?? 0, zuf = sim.zufaelle.filter((z) => z === id).length;
    if (!wahl && !zuf) continue;
    const teile: string[] = [];
    if (wahl) teile.push(`${wahl}× gewählt`);
    if (zuf) teile.push(`${zuf}× Zufallsgabe`);
    attr.push({ titel: `${ATTR_UP[id].name} (${attrPlus(id)})`, text: teile.join(' · '), anzahl: wahl + zuf, farbe: ATTR_UP[id].colour, attrId: id });
  }
  const partMap = new Map<string, UpgradeZeile>();
  for (const e of sim.partWahl) {
    const key = `${e.part}|${e.art}|${e.to}`, d = PARTS[e.part];
    const g = e.part !== 'tackle' ? gradFuer(e.part, e.to) : null;
    const gradText = g ? ` · Grad ${g.name}` : '';
    const vorhanden = partMap.get(key);
    if (vorhanden) vorhanden.anzahl++;
    else partMap.set(key, {
      titel: e.art === 'neu' ? `${d.name} neu` : `${d.name} Stufe ${e.to}`,
      text: (e.art === 'neu' ? `Körperbereich ${d.slot ? MUTATION_SLOT_NAMES[d.slot] : 'Angriff'}` : (d.up[Math.min(1, e.to - 2)] ?? '')) + gradText,
      anzahl: 1, farbe: d.colour, part: e.part,
    });
  }
  const perks: UpgradeZeile[] = [];
  for (const id of Object.keys(PERKS) as PerkId[]) {
    const n = (sim.perks[id] ?? 0) - (sim.blob.perks[id] ?? 0);
    if (n > 0) perks.push({ titel: PERKS[id].name, text: PERKS[id].text, anzahl: n, farbe: PERKS[id].colour });
  }
  const artefakte: UpgradeZeile[] = [...sim.artefacts].map((a) => ({ titel: ARTEFACTS[a].name, text: ARTEFACTS[a].text, anzahl: 1, farbe: ARTEFACTS[a].colour, artefakt: a }));
  return { levelAufstiege: Math.max(0, sim.level - 1), attr, parts: [...partMap.values()], perks, artefakte };
}

// ---------------------------------------------------------------- Reiter: Effekte
export interface EffektZeile { name: string; text: string; art: 'buff' | 'debuff' | 'synergie' | 'passiv'; farbe?: string; rest?: number; dauerhaft?: boolean; icon?: string; }
export interface EffektDaten { zustaende: EffektZeile[]; synergien: EffektZeile[]; passiv: EffektZeile[]; }
const EVO_TEXT: Record<string, { name: string; art: 'prozent' | 'pkt' | 'punkte' }> = {
  leben: { name: 'Leben', art: 'prozent' }, panzer: { name: 'Panzer', art: 'punkte' }, heilung: { name: 'Selbstheilung', art: 'prozent' },
  heilmenge: { name: 'Heilmenge', art: 'prozent' }, heilcd: { name: 'Heil-Abklingzeit', art: 'prozent' }, str: { name: 'Stärke', art: 'prozent' },
  agi: { name: 'Beweglichkeit', art: 'prozent' }, int: { name: 'Intelligenz', art: 'prozent' }, mana: { name: 'Mana', art: 'prozent' },
  abkling: { name: 'Spezial-Abklingzeit', art: 'prozent' }, tempo: { name: 'Angriffstempo', art: 'prozent' }, lauf: { name: 'Lauftempo', art: 'prozent' },
  krit: { name: 'Krit-Chance', art: 'pkt' }, ep: { name: 'Erfahrung', art: 'prozent' }, mutation: { name: 'Mutationsschaden', art: 'prozent' },
};
function evoWertText(w: string, v: number): string {
  const info = EVO_TEXT[w] ?? { name: w, art: 'prozent' as const };
  if (info.art === 'punkte') return `${v > 0 ? '+' : ''}${fmt(v, 2)} Punkte`;
  if (info.art === 'pkt') return `${v > 0 ? '+' : ''}${fmt(v * 100, 1)} Pp.`;
  const vorzeichen = w === 'abkling' || w === 'heilcd' ? '−' : v > 0 ? '+' : '';
  return `${vorzeichen}${fmt(v * 100, 1)} %`;
}

function schildName(sim: Sim) {
  return sim.ov.russbert === 'schild' ? 'Aktiver Schild' : 'Zellfestung';
}

/** aktive Buffs/Debuffs, Synergien und passive Fähigkeiten (Reiter „Effekte“) */
export function effekte(sim: Sim): EffektDaten {
  const zustaende: EffektZeile[] = [];
  const jetzt = sim.time;
  for (const [p, level] of sim.ovLeih) if (!sim.has(p)) {
    zustaende.push({ name: PARTS[p].name, text: 'Leihgabe · Rang ' + level + ' · für diesen Kampf', icon: p, art: 'buff' });
  }
  const schutz = ovSchutzFaktor(sim.ov, jetzt, sim.main.hp / sim.main.max);
  if (schutz !== 1) zustaende.push({ name: 'Schutz durch Begegnung', text: fmt((1 - schutz) * 100) + ' % weniger eingehender Schaden', art: 'buff' });
  const lauf = ovBewegungFaktor(sim.ov);
  if (lauf !== 1) zustaende.push({ name: 'Molli', text: fmt((lauf - 1) * 100) + ' % Lauftempo', art: 'debuff' });
  const tempo = ovAngriffTempoFaktor(sim.ov, jetzt);
  if (tempo !== 1) zustaende.push({ name: 'Begegnung', text: fmt((tempo - 1) * 100, 2) + ' % Angriffstempo', art: tempo > 1 ? 'buff' : 'debuff' });
  // Schilde: BORKs Zellfestung und Biomasseschild (Skill)
  if (sim.shield > 0) zustaende.push({ name: schildName(sim), text: `Schild ${Math.round(sim.shield)} von ${Math.round(sim.shieldMax)} Punkten`, art: 'buff', farbe: '#8fd8ff', rest: Math.max(0, sim.shieldLeft), icon: 'schild' });
  if (sim.skill) for (const b of sim.blobs) {
    if (!b.alive) continue;
    const s = sim.skill.schildVon(b.id);
    if (s > 0) zustaende.push({ name: 'Biomasseschild', text: `${Math.round(s)} Punkte${sim.blobs.length > 1 ? ' an einem Teil' : ''}`, art: 'buff', farbe: '#7affd8', dauerhaft: true, icon: 'schild' });
  }
  if (sim.splitLeft > 0) zustaende.push({ name: 'Teilung', text: 'Drei kleine Blobs kämpfen getrennt', art: 'buff', farbe: '#ff9ac0', rest: sim.splitLeft, icon: 'teilen' });
  // Debuffs auf den Blobs (Summe/Maximum über alle lebenden)
  const aktiv = sim.blobs.filter((b) => b.alive);
  const maxRest = (f: (b: (typeof aktiv)[number]) => number) => aktiv.reduce((m, b) => Math.max(m, f(b)), 0);
  const gift = maxRest((b) => b.poison);
  if (gift > 0) {
    const dps = maxRest((b) => (b.poison > 0 ? b.poisonDps : 0));
    zustaende.push({ name: 'Gift', text: `${fmt(dps, 1)} Schaden/s · stoppt Selbstheilung`, art: 'debuff', farbe: '#b8f03a', rest: gift });
  }
  const blut = maxRest((b) => b.bleed);
  if (blut > 0) {
    const wunden = maxRest((b) => (b.bleed > 0 ? b.bleedN : 0));
    const dps = maxRest((b) => (b.bleed > 0 ? b.bleedDps * b.bleedN : 0));
    zustaende.push({ name: 'Blutung', text: `${wunden} ${wunden === 1 ? 'Wunde' : 'Wunden'} · ${fmt(dps, 1)} Schaden/s`, art: 'debuff', farbe: '#ff6a78', rest: blut });
  }
  const kleb = maxRest((b) => b.slow);
  if (kleb > 0) zustaende.push({ name: 'Klebrig', text: 'Langsamer und Angriffe laden träger', art: 'debuff', farbe: '#ffb04a', rest: kleb });
  const gefangen = maxRest(b => (b.snaredUntil ?? 0) - jetzt);
  if (gefangen > 0) zustaende.push({ name: 'Fangpflanze', text: 'Lauftempo verringert', art: 'debuff', rest: gefangen });
  const benommen = maxRest((b) => b.daze);
  if (benommen > 0) zustaende.push({ name: 'Benommen', text: 'Keine neuen Angriffe, halbes Tempo', art: 'debuff', farbe: '#ffe04a', rest: benommen });
  // Wut (GM-Charaktereditor): unter 30 % Leben schneller und härter
  if ((sim.blob.mods ?? []).includes('wut')) {
    const main = sim.main;
    if (main && main.alive && main.hp / main.max < 0.3) zustaende.push({ name: 'Wut', text: '+35 % Tempo, +50 % Schaden (unter 30 % Leben)', art: 'buff', farbe: '#ff7a6a' });
  }
  // Kampfrausch-Stapel des Skillbaums
  const kstapel = sim.skill?.kampfrauschStapel ?? 0;
  if (kstapel > 0) zustaende.push({ name: 'Kampfrausch', text: `${kstapel} Stapel · +${fmt(kstapel * SKILL_WERTE.kampfrausch.proStapel * 100)} % beim Treffer`, art: 'buff', farbe: '#ffb02e' });

  const synergien: EffektZeile[] = aktiveSynergien(sim).map((s) => ({ name: s.name, text: s.text, art: 'synergie' as const, farbe: '#ffd76a', dauerhaft: true }));

  const passiv: EffektZeile[] = [];
  // Held-Passiva
  if (sim.hero.reduction > 0) passiv.push({ name: `${sim.hero.name}-Panzerhaut`, text: `${Math.round(sim.hero.reduction * 100)} % weniger eingehender Schaden`, art: 'passiv', farbe: sim.hero.look.skin, dauerhaft: true });
  passiv.push({ name: 'Selbstheilung', text: `${fmt(regeneration(sim).summe, 3)} Leben/s bei fehlendem Leben · Hauptblob`, art: 'passiv', farbe: '#6aff9a', dauerhaft: true });
  passiv.push({ name: sim.hero.special.name, text: sim.hero.special.text, art: 'passiv', farbe: sim.hero.look.skin, dauerhaft: true });
  // getragene Mutationen (mit aktuellem Grad der Augmentierung)
  for (const p of getragene(sim)) {
    const d = PARTS[p.part], g = gradFuer(p.part, p.level);
    passiv.push({ name: `${d.name} · Stufe ${p.level} · ${g.name}`, text: d.ability ?? d.intro, art: 'passiv', farbe: g.farbe, dauerhaft: true, icon: p.part });
  }
  // Verstärkungen (PERKS) – auch Startwerte aus dem Charakterprofil
  for (const id of Object.keys(PERKS) as PerkId[]) {
    const n = sim.perks[id] ?? 0;
    if (n > 0) passiv.push({ name: `${PERKS[id].name}${n > 1 ? ` ×${n}` : ''}`, text: PERKS[id].text, art: 'passiv', farbe: PERKS[id].colour, dauerhaft: true });
  }
  // Artefakte
  for (const a of sim.artefacts) passiv.push({ name: ARTEFACTS[a].name, text: ARTEFACTS[a].text, art: 'passiv', farbe: ARTEFACTS[a].colour, dauerhaft: true, icon: a });
  // Evolution (Werte-Boni)
  if (sim.evo) for (const [w, wert] of Object.entries(sim.evo)) {
    if (!wert) continue;
    const info = EVO_TEXT[w] ?? { name: w, art: 'prozent' as const };
    passiv.push({ name: `Evolution · ${info.name}`, text: evoWertText(w, wert as number), art: 'passiv', farbe: '#9aff6a', dauerhaft: true });
  }
  // Situative Fähigkeiten aus dem Skillbaum (nur Spieler-Läufe mit Profil)
  if (sim.skills) for (const k of EVO_KNOTEN) {
    if (!k.effekt) continue;
    const r = sim.skills[k.effekt] ?? 0;
    if (r > 0) passiv.push({ name: k.name, text: `${k.text}${k.rang > 1 ? ` (Rang ${r}/${k.rang})` : ''}`, art: 'passiv', farbe: '#ffd76a', dauerhaft: true });
  }
  return { zustaende, synergien, passiv };
}

// ---------------------------------------------------------------- Reiter: Statistik
export interface StatZeile { key: string; label: string; wert: number; anteil: number; farbe: string; bild: 'held' | 'part' | 'artefakt'; part?: PartId; artefakt?: ArtefactId; }
export interface StatDaten {
  gesamt: number; erlitten: number; schild: number; heilung: number; kills: number; zeit: number;
  topHit: { dmg: number; label: string; crit: boolean } | null;
  zeilen: StatZeile[];
}
/** Statistik des Laufs und Schadensanteile je Mutation/Angriff (aus sim.damage, sim.heroDamage, sim.bilanz) */
export function statistik(sim: Sim): StatDaten {
  const dmg = sim.damage, hd = sim.heroDamage;
  const tackle = dmg.tackle ?? 0;
  const slam = hd.slam ?? 0, barrage = hd.barrage ?? 0;
  const primary = Math.max(0, tackle - slam - barrage);
  const roh: Omit<StatZeile, 'anteil'>[] = [];
  const H = sim.hero;
  if (primary > 0) roh.push({ key: 'primary', label: H.primary.name, wert: primary, farbe: H.look.skin, bild: 'held' });
  if (slam > 0 || barrage > 0) {
    const s = slam >= barrage ? slam : barrage;
    roh.push({ key: 'special', label: H.special.name, wert: s, farbe: '#ffc062', bild: 'held' });
  }
  for (const [src, value] of Object.entries(dmg) as [string, number][]) {
    if (src === 'tackle' || !(value > 0)) continue;
    if (src === 'sterne' || src === 'glut') {
      const a = src as ArtefactId;
      roh.push({ key: src, label: ARTEFACTS[a].name, wert: value, farbe: ARTEFACTS[a].colour, bild: 'artefakt', artefakt: a });
    } else if (src in PARTS) {
      const p = src as PartId;
      roh.push({ key: src, label: PARTS[p].name, wert: value, farbe: PARTS[p].colour, bild: 'part', part: p });
    } else {
      roh.push({ key: src, label: SOURCE_NAMES[src as Source] ?? src, wert: value, farbe: '#ffd0e8', bild: 'part' });
    }
  }
  // ausgerüstete Angriffsmutationen ohne Schaden bisher (0 %) auch zeigen – passive Teile nicht
  for (const p of getragene(sim)) {
    if (PARTS[p.part].power <= 0) continue;
    if (!roh.some((r) => r.key === p.part)) roh.push({ key: p.part, label: PARTS[p.part].name, wert: 0, farbe: PARTS[p.part].colour, bild: 'part', part: p.part });
  }
  const gesamt = roh.reduce((a, r) => a + r.wert, 0);
  const zeilen: StatZeile[] = roh
    .map((r) => ({ ...r, anteil: gesamt > 0 ? r.wert / gesamt : 0 }))
    .sort((a, b) => b.wert - a.wert || a.label.localeCompare(b.label, 'de'));
  const th = sim.topHit;
  let topHit: StatDaten['topHit'] = null;
  if (th) {
    const label = th.source === 'tackle' ? (th.hero ? H.special.name : H.primary.name) : (SOURCE_NAMES[th.source] ?? th.source);
    topHit = { dmg: th.dmg, label, crit: th.crit };
  }
  return {
    gesamt, erlitten: sim.bilanz.erlitten, schild: sim.bilanz.schild, heilung: sim.bilanz.geheilt, kills: sim.kills, zeit: sim.time, topHit, zeilen,
  };
}
