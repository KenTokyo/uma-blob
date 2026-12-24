/** Runde 4 (Gespräch 10): das Charakterinventar – ohne Browser auf tools/minidom.mts.
 *  - reine Werte (src/game/charakter.ts) gegen die echten Formeln aller drei Helden: leere/belegte Slots, Chimera (zwei Teile in
 *    einem Bereich), Wert-Level-ups, Verstärkungen, Evolution, GM-Profil, negative Differenz (roter Wert); Beiträge summieren sich
 *    exakt auf den Endwert; Tooltip-Daten (Schaden, Abklingzeit, nächstes Upgrade, Synergien, Herkunft), Upgrades, Effekte, Statistik.
 *  - Lauf-Zähler in der Sim: erlittener Schaden, Heilung, Schild, Mutations-Log.
 *  - Oberfläche: echtes HUD-Gerüst mit Porträt unten links; Öffnen/Schließen, volle Pause und Wiederherstellung von Tempo/Pause,
 *    Übersicht zuerst, sechs Slots (3 links, 3 rechts), Attribute zweispaltig mit Farben, Tooltips per Klick/Hover/Esc, Reiter.
 *  - CSS-Regeln: 64 px, 16 px + Safe Area, ~85–90 % Fläche, X oben rechts, Klammer kleiner, grün/rot. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});
let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });

const { Hud, hudHtml } = await import('../src/ui/hud.ts');
const { mountInventar } = await import('../src/ui/inventar.ts');
const { Sim } = await import('../src/game/sim.ts');
const { HEROES, HERO_IDS, ATTR_UP } = await import('../src/game/helden.ts');
const { factoryBlob, helpBlob } = await import('../src/game/blobprofile.ts');
const { PARTS, PERKS, ARTEFACTS, SPECIES, MUTATION_SLOT_NAMES, MUTATION_WERTE } = await import('../src/game/data.ts');
const { keineEvo } = await import('../src/game/evolution.ts');
const C = await import('../src/game/charakter.ts');
type SimT = InstanceType<typeof Sim>;
type HeroId = 'uma' | 'pip' | 'bork';

const near = (a: number, b: number, eps = 0.06) => Math.abs(a - b) <= eps;
const roundTo = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

function makeSim(hero: HeroId, opts: Record<string, unknown> = {}) {
  return new Sim(11, { hero, ablauf: true, ...opts } as never) as SimT;
}
/** bringt die Blob-Maxima auf den Stand der Formel (wie es attrPlus/choose im echten Spiel tun) */
function syncMax(sim: SimT) {
  const v = sim.held.values();
  sim.blobs[0].max = v.hp;
  if (sim.blobs[0].hp > v.hp) sim.blobs[0].hp = v.hp;
}

// ================================================================ reine Werte: Kopf & Slots
console.log('— Kopf, Slots und Tooltips');
for (const id of HERO_IDS) {
  const sim = makeSim(id as HeroId);
  const k = C.charKopf(sim);
  ok(k.name === HEROES[id as HeroId].name && k.level === 1 && k.xp === 0 && k.xpNeed === 18 && k.hp === HEROES[id as HeroId].stats.hp && k.hpMax === k.hp
    && k.manaMax === HEROES[id as HeroId].stats.mana && k.planet === sim.planet.name && k.stufe === 'Stufe 1/2' && !!k.stufeName,
    `${k.name}: Kopf zeigt Name, Level 1, EP 0/18, Leben ${k.hpMax}, Mana ${k.manaMax}, Planet „${k.planet}“, Station „${k.stufe} · ${k.stufeName}“`);
  const sl = C.slotsOf(sim);
  ok(sl.links.map((x) => MUTATION_SLOT_NAMES[x.slot]).join() === 'Kopf,Hand,Füße' && sl.rechts.map((x) => MUTATION_SLOT_NAMES[x.slot]).join() === 'Körper,Rücken,Spezial'
    && sl.links.every((x) => x.parts.length === 0) && sl.rechts.every((x) => x.parts.length === 0),
    `${k.name}: sechs Slots, links Kopf/Hand/Füße, rechts Körper/Rücken/Spezial, alle leer`);
  ok(sl.links.every((x) => C.slotMoeglich(x.slot).length >= 2), 'leere Slots kennen ihre möglichen Mutationen (mindestens zwei je Bereich)');
}
{
  const sim = makeSim('uma');
  sim.parts.set('schere', 2); sim.parts.set('panzer', 1); sim.parts.set('stirnauge', 3); sim.parts.set('sporen', 1); sim.parts.set('klettfuesse', 2);
  const sl = C.slotsOf(sim);
  const kopf = sl.links[0], hand = sl.links[1], fuesse = sl.links[2], koerper = sl.rechts[0], spezial = sl.rechts[2];
  ok(kopf.parts.length === 1 && kopf.parts[0].part === 'stirnauge' && kopf.parts[0].level === 3 && hand.parts[0]?.part === 'schere'
    && fuesse.parts[0]?.part === 'klettfuesse' && koerper.parts[0].part === 'panzer' && spezial.parts[0].part === 'sporen' && sl.rechts[1].parts.length === 0,
    'belegte und leere Slots gemischt: Kopf Stirnauge 3, Hand Schere 2, Füße Klettfüße 2, Körper Panzer 1, Rücken frei, Spezial Sporendrüse 1');
  ok(kopf.parts[0].grade === 'episch' && kopf.parts[0].rarity === 'episch' && C.SELTENHEIT_FARBE.selten === '#3f9bff' && C.MUT_RARITAET.platzkapsel === 'episch',
    'Grad der Augmentierung färbt den Rahmen (Stirnauge 3/3: episch/lila; Basis Platzkapsel: episch)');
  // Chimera: zwei Angriffsteile im selben Bereich
  sim.parts.set('platzkapsel', 2);
  const sp = C.slotDetail(sim, 'spezial');
  ok(sp.parts.length === 2 && sp.parts.map((p) => p.part).join() === 'sporen,platzkapsel', 'zwei Teile in einem Bereich (Chimera) bleiben beide im Slot erhalten');
  // Mutationen-Tooltip: Schere Stufe 2, Herkunft Kebo, Schaden, nächstes Upgrade, Synergie
  const m = C.mutDetail(sim, 'schere');
  const dmg2 = Math.round(sim.stats().schaden * PARTS.schere.power * (1 + 0.45) * (sim.skill ? sim.skill.mutWert('schere') : 1));
  const dmg3 = Math.round(sim.stats().schaden * PARTS.schere.power * (1 + 0.45 * 2) * (sim.skill ? sim.skill.mutWert('schere') : 1));
  ok(m.name === 'Schere' && m.gradeName === 'Ungewöhnlich' && m.rarityName === 'Ungewöhnlich' && m.basisGradeName === 'Gewöhnlich' && m.nextGradeName === 'Selten'
    && m.slotName === 'Hand' && m.level === 2 && m.maxLevel === 3 && m.origin === SPECIES.zwick.name
    && m.ability === PARTS.schere.intro && m.werte.some((w) => w.label === 'Schaden' && w.wert === String(dmg2))
    && m.werte.some((w) => w.label === 'Abklingzeit' && w.wert.includes('s'))
    && m.next?.delta === `Schaden ${dmg2} → ${dmg3}` && m.next?.text === PARTS.schere.up[1]
    && m.synergies.some((s) => s.name.includes('Stirnauge')),
    `Schere 2/3: Herkunft ${m.origin}, Schaden ${dmg2}, nächstes Upgrade „${m.next?.delta}“, aktive Synergie mit Stirnauge`);
  const max = C.mutDetail(sim, 'stirnauge');
  ok(max.level === 3 && max.next === null && max.gradeName === 'Episch' && max.nextGradeName === null && max.werte.some((w) => w.label === 'Wirkung') && max.werte.every((w) => w.label !== 'Schaden'),
    'Stirnauge 3/3: Maximalstufe (kein nächstes Upgrade, Grad Episch), Wirkung statt Schaden');
  const kl = C.mutDetail(sim, 'klettfuesse');
  ok(kl.werte.some((w) => w.label === 'Wirkung' && w.wert.includes('Schutz')) && kl.next?.delta.startsWith('Wirkung ') && kl.origin === SPECIES.spucker.name,
    `Klettfüße 2/3: passive Wirkung „${kl.werte.find((w) => w.label === 'Wirkung')?.wert}“, Herkunft ${kl.origin}`);
  // Rüstung durch Panzer Stufe 1, Krit durch Stirnauge Stufe 3, Lauftempo ohne Flügel
  const at = Object.fromEntries(C.attribute(sim).map((a) => [a.key, a]));
  ok(at.armour.value === 4 && near(at.crit.value, 5 + 40 + 10) && near(at.damage.value, sim.held.values().str * sim.hero.primary.power),
    `Werte fließen ein: Rüstung ${at.armour.value} (Panzer 1), Krit ${at.crit.value} % (5 + 40 Stirnauge + 10 Schere), Schaden ${at.damage.value}`);
}

// ================================================================ Attribute: Zerlegung = echtes Ergebnis
console.log('\n— Attribute: Beiträge summieren sich zum Endwert (alle drei Helden, alle Quellen)');
const evo = { ...keineEvo(), str: 0.12, agi: 0.08, int: 0.1, leben: 0.15, mana: 0.2, lauf: 0.1, tempo: 0.15, krit: 0.04, panzer: 3, mutation: 0.1, heilung: 0.5, heilung2: undefined } as never;
Object.assign(evo as object, { heilung: 0.5, heilmenge: 0, heilcd: 0, ep: 0, abkling: 0 });
for (const id of HERO_IDS) {
  const h = HEROES[id as HeroId], s = h.stats;
  const blob = factoryBlob();
  blob.stats.hp = 187; blob.stats.dmg = 3; blob.stats.atk = 1.1; blob.stats.move = 1.05; blob.stats.krit = 0.02; blob.stats.def = 2;
  const sim = makeSim(id as HeroId, { blob, evo, skills: null });
  sim.shop = { maxHp: 2, schaden: 3, intelligenz: 2, beweglichkeit: 4, tempo: 5, mana: 4, krit: 6, kritSchaden: 2, ruestung: 4, manaRegen: 1 };
  sim.level = 4;
  sim.boni = { str: 2, int: 1, hp: 2, agi: 1, mana: 1, speed: 2, crit: 2 };
  sim.gewaehlt = { str: 1, int: 0, hp: 1, agi: 1, mana: 0, speed: 1, crit: 1 };
  sim.zufaelle.push('str', 'hp', 'speed', 'crit');
  sim.perks = { leben: 1, kraft: 1, krit: 1, tempo: 1 };
  sim.parts.set('schere', 2); sim.parts.set('panzer', 2); sim.parts.set('fluegel', 2); sim.parts.set('stirnauge', 1); sim.parts.set('tackle', 2);
  syncMax(sim);
  const v = sim.held.values();
  const at = C.attribute(sim);
  const by = Object.fromEntries(at.map((a) => [a.key, a]));
  const grow = 1 + 0.1 * (sim.level - 1);
  const k = (x: keyof typeof sim.boni) => (x === 'crit' ? 0.02 * sim.boni.crit : 1 + ATTR_UP[x].wert * sim.boni[x]);
  const sh = sim.shop!;
  const basisStr = s.str + sh.schaden * 0.5;
  const post = (a: C.AttrInfo, l: string) => a.posten.find((p) => p.label === l)?.wert ?? 0;
  const sumOk = (a: C.AttrInfo) => { const sum = a.posten.reduce((q, p) => q + p.wert, 0); return near(sum, roundTo(a.value, a.digits), 0.051); };
  ok(at.map((a) => a.key).join() === 'str,int,agi,hp,mana,speed,crit,damage,armour' && at.every(sumOk),
    `${h.name}: neun Attribute in fester Reihenfolge, Summe der Beiträge = Endwert`);
  ok(near(by.str.value, v.str, 0.001) && near(by.int.value, v.int, 0.001) && near(by.agi.value, v.agi, 0.001) && near(by.hp.value, sim.blobs[0].max, 0.001)
    && near(by.mana.value, v.mana, 0.001) && near(by.speed.value, v.speed, 0.001) && near(by.crit.value, v.crit * 100, 0.001) && near(by.armour.value, v.armour, 0.001),
    `${h.name}: STR ${C.attrZahl(by.str, v.str)}, INT, AGI, HP ${by.hp.value}, Mana, Lauftempo, Krit, Rüstung = echte Kampfwerte`);
  ok(by.str.base === s.str && by.agi.base === s.agi && by.int.base === s.int && by.hp.base === s.hp && by.mana.base === s.mana && near(by.speed.base, 3.5 * s.speed / 100, 1e-9)
    && near(by.crit.base, s.crit * 100) && by.armour.base === 0 && by.damage.base === roundTo(s[h.primary.scale] * h.primary.power, 4),
    `${h.name}: Basiswerte sind die Ursprungswerte des Helden (STR ${s.str}, HP ${s.hp}, Mana ${s.mana}, Lauftempo ${(3.5 * s.speed / 100).toFixed(2)} m/s, Krit ${Math.round(s.crit * 100)} %, Schaden ${roundTo(s[h.primary.scale] * h.primary.power, 1)})`);
  // Beiträge einzeln gegen die Formel
  const strNachEvo = basisStr * (1 + evo.str);
  ok(near(post(by.str, 'Basiswert'), s.str) && near(post(by.str, 'Sternenshop'), sh.schaden * 0.5, 0.05) && near(post(by.str, 'Evolution'), basisStr * evo.str, 0.15)
    && near(post(by.str, 'Stufenaufstieg'), strNachEvo * (grow - 1), 0.15) && near(post(by.str, 'Charakterprofil'), 3, 0.15)
    && near(post(by.str, 'Verstärkungen'), 2) && near(post(by.str, 'Level-ups'), (strNachEvo * grow + 2 + 3) * (k('str') - 1), 0.15)
    && near(post(by.str, 'Mutationen'), 0) && by.str.posten.some((p) => p.label === 'Sternenshop'),
    `${h.name}: STR-Beiträge mit Sternenshop (Basis ${post(by.str, 'Basiswert')}, Shop +${post(by.str, 'Sternenshop')}, Evo +${post(by.str, 'Evolution')}, Stufe +${post(by.str, 'Stufenaufstieg')}, Profil +${post(by.str, 'Charakterprofil')}, Verstärkung +${post(by.str, 'Verstärkungen')}, Level-ups +${post(by.str, 'Level-ups')})`);
  ok(near(by.hp.posten.find((p) => p.label === 'Verstärkungen')!.wert, 35, 1) && post(by.hp, 'Sternenshop') > 0, `${h.name}: Dicke Haut +35 Leben und Sternenshop im HP-Beitrag`);
  ok(by.hp.invest === 1 && by.hp.zufall === 1 && by.str.invest === 1 && by.str.zufall === 1 && by.speed.invest === 1 && by.speed.zufall === 1
    && by.crit.invest === 1 && by.crit.zufall === 1 && by.armour.invest === 0,
    `${h.name}: Level-up-Investitionen und Zufallsgaben je Wert gezählt (STR 1+1, HP 1+1, Tempo 1+1, Krit 1+1)`);
  ok(by.damage.posten.some((p) => p.label === 'Mutationen' && p.wert > 0) && by.damage.posten.some((p) => p.label === 'Sternenshop' && p.wert > 0)
    && by.armour.posten.some((p) => p.label === 'Mutationen' && p.wert === 5) && near(by.armour.posten.find((p) => p.label === 'Sternenshop')!.wert, sh.ruestung * 0.5, 0.05),
    `${h.name}: Schaden enthält Tackle-Stufe und Sternenshop, Rüstung Panzer Stufe 2 = +5 plus Shop-Rüstung +${sh.ruestung * 0.5}`);
  ok(C.attrDiffKlasse(by.str) === 'plus' && C.attrDiffText(by.str).startsWith('(+') && C.attrWertText(by.crit).endsWith(' %') && C.attrDiffText(by.crit).endsWith('Pp.)')
    && C.attrWertText(by.speed).endsWith(' m/s'), `${h.name}: Anzeige (${C.attrWertText(by.str)}, ${C.attrDiffText(by.str)}; ${C.attrWertText(by.crit)}, ${C.attrDiffText(by.crit)}; ${C.attrWertText(by.speed)})`);
  // Schaden = Primärangriff × Skalenwert × Tackle-Stufe (Stufe 2 = +45 %)
  const tackleF = 1 + 0.45 * (sim.lvl('tackle') - 1);
  ok(near(by.damage.value, v[h.primary.scale] * h.primary.power * tackleF, 0.01), `${h.name}: Schaden = ${h.primary.name} × ${h.primary.scale.toUpperCase()} × Tackle-Stufe ${sim.lvl('tackle')} = ${roundTo(by.damage.value, 1)}`);
  ok(by.str.diff > 0 && by.str.value !== by.str.base, `${h.name}: veränderter Wert zeigt Differenz ${C.attrDiffText(by.str)}`);
}
{
  // unveränderter Wert ohne Klammer; negative Veränderung rot (GM-Schaden-Bonus −4)
  const sim = makeSim('uma');
  const at = C.attribute(sim);
  ok(at.every((a) => C.attrDiffText(a) === '' && C.attrDiffKlasse(a) === ''), 'frischer Lauf ohne Verbesserungen: kein Klammerzusatz an irgendeinem Wert');
  const blob = factoryBlob(); blob.stats.dmg = -4;
  const sim2 = makeSim('uma', { blob });
  const str = C.attribute(sim2).find((a) => a.key === 'str')!;
  ok(str.base === 13 && str.value === 9 && C.attrDiffText(str) === '(-4)' && C.attrDiffKlasse(str) === 'minus' && str.posten.find((p) => p.label === 'Charakterprofil')!.wert === -4,
    'negative Veränderung (GM-Schaden-Bonus −4): STR 9 (-4), Klasse minus (rot), Charakterprofil −4');
}
{
  // Wert-Level-up ändert auch das echte Held-Leben und erscheint im Upgrades-Reiter
  const sim = makeSim('pip');
  sim.pending = 3;
  sim.choose({ kind: 'attr', attr: 'str' } as never);
  sim.choose({ kind: 'attr', attr: 'hp' } as never);
  sim.choose({ kind: 'neu', part: 'schere' } as never);
  sim.choose({ kind: 'stufe', part: 'schere', to: 2 } as never);
  sim.pending = 1;
  sim.choose({ kind: 'neu', part: 'rammfaust' } as never); // Hand belegt → ersetzt Schere (Log behält beide)
  const u = C.upgrades(sim);
  const strZeile = u.attr.find((x) => x.attrId === 'str')!;
  const hpZeile = u.attr.find((x) => x.attrId === 'hp')!;
  ok(!!strZeile && strZeile.titel.startsWith('Stärke') && strZeile.text.includes('1× gewählt') && strZeile.anzahl >= 1 && !!hpZeile,
    `Upgrades: Wert-Wahlen mit Häufigkeit („${strZeile?.titel}“ – ${strZeile?.text}, ${hpZeile?.text})`);
  ok(u.parts.some((x) => x.titel === 'Schere neu' && x.anzahl === 1) && u.parts.some((x) => x.titel === 'Schere Stufe 2') && u.parts.some((x) => x.titel === 'Rammfaust neu')
    && u.levelAufstiege === 0, 'Upgrades: Mutationen neu/verbessert geloggt (Schere neu, Schere Stufe 2, Rammfaust neu – auch wenn Rammfaust Schere ersetzt)');
  sim.perks.krit += 1; sim.artefacts.add('sterne'); sim.level = 3;
  const u2 = C.upgrades(sim);
  ok(u2.perks.some((x) => x.titel === 'Scharfe Sinne' && x.anzahl === 1) && u2.artefakte.some((x) => x.titel === 'Sternenkranz') && u2.levelAufstiege === 2,
    'Upgrades: Verstärkung, Artefakt und Levelaufstiege werden gezeigt');
  const boost = C.attribute(sim).find((a) => a.key === 'str')!;
  ok(boost.posten.find((p) => p.label === 'Level-ups')!.wert > 0 && sim.parts.has('rammfaust') && !sim.parts.has('schere'), 'STR-Level-up zählt im Attribut; Rammfaust hat Schere im selben Slot ersetzt');
}

// ================================================================ Effekte & Statistik
console.log('\n— Effekte, Restdauern, Statistik');
{
  const sim = makeSim('bork');
  const b = sim.blobs[0];
  b.poison = 2.5; b.poisonDps = 3; b.bleed = 1.25; b.bleedN = 2; b.bleedDps = 2; b.slow = 1.8; b.daze = 0.6;
  sim.held.shield = 24; sim.held.shieldMax = 24; sim.held.shieldT = 3.4;
  sim.parts.set('panzer', 1); sim.parts.set('spiegelhaut', 2); sim.parts.set('fluegel', 1); sim.parts.set('sprungfuesse', 1);
  sim.perks.krit = 1; sim.artefacts.add('zeit'); sim.evo = evo;
  const e = C.effekte(sim);
  const find = (name: string) => e.zustaende.find((x) => x.name === name);
  ok(!!find('Zellfestung') && near(find('Zellfestung')!.rest!, 3.4) && find('Zellfestung')!.text.includes('24') && find('Zellfestung')!.art === 'buff',
    `Schild-Buff mit Restdauer: ${find('Zellfestung')?.text}, noch ${find('Zellfestung')?.rest} s`);
  ok(find('Gift')?.art === 'debuff' && near(find('Gift')!.rest!, 2.5) && find('Gift')!.text.includes('3') && find('Blutung')!.text.includes('2 Wunden')
    && near(find('Klebrig')!.rest!, 1.8) && near(find('Benommen')!.rest!, 0.6), 'Debuffs Gift, Blutung (2 Wunden), Klebrig, Benommen mit Restdauer und Text');
  ok(e.synergien.some((s) => s.name === 'Panzer + Spiegelhaut') && e.synergien.some((s) => s.name === 'Flügel + Sprungfüße') && !e.synergien.some((s) => s.name.includes('Schere')),
    `Synergien aktiv: ${e.synergien.map((s) => s.name).join(', ')}`);
  ok(e.passiv.some((p) => p.name.includes('Panzerhaut') && p.text.includes('10 %')) && e.passiv.some((p) => p.name.startsWith('Panzer · Stufe 1'))
    && e.passiv.some((p) => p.name === 'Scharfe Sinne') && e.passiv.some((p) => p.name === 'Zeitperle')
    && e.passiv.some((p) => p.name.startsWith('Evolution · Stärke') && p.text === '+12 %') && e.passiv.every((p) => p.dauerhaft),
    'Passiva: BORK-Panzerhaut, getragene Mutationen, Verstärkungen, Artefakte, Evolution – alle dauerhaft');
  sim.skill = { tempoFaktor: () => 1, mutWert: () => 1, kampfrauschStapel: 2, schildVon: () => 12 } as never;
  const e2 = C.effekte(sim);
  ok(e2.zustaende.some((x) => x.name === 'Kampfrausch' && x.text.includes('2')) && e2.zustaende.some((x) => x.name === 'Biomasseschild' && x.dauerhaft),
    'Skill-Effekte: Biomasseschild und Kampfrausch-Stapel erscheinen als aktive Zustände');
  // Statistik: UMA (tackle = primär + slam), dann PIP (bioshot + barrage)
  const uma = makeSim('uma');
  uma.damage = { tackle: 100, schere: 40, sterne: 10 }; uma.heroDamage = { slam: 25 }; uma.bilanz.erlitten = 37; uma.bilanz.geheilt = 12; uma.bilanz.schild = 8; uma.kills = 3;
  uma.topHit = { dmg: 44, source: 'schere', crit: true };
  const st = C.statistik(uma);
  ok(st.zeilen.map((z) => z.label).join() === 'Tackle,Schere,Body Slam,Sternenkranz' && st.zeilen[0].wert === 75 && st.gesamt === 150
    && near(st.zeilen.reduce((q, z) => q + z.anteil, 0), 1, 1e-6) && near(st.zeilen[1].anteil, 40 / 150, 1e-6)
    && st.erlitten === 37 && st.heilung === 12 && st.schild === 8 && st.kills === 3 && st.topHit?.label === 'Schere' && st.topHit?.crit === true,
    `UMA-Statistik: Primär 75 + Body Slam 25 + Schere 40 + Sterne 10 = 150; Anteile summieren 1; erlitten 37, Heilung 12, Kills 3`);
  const pip = makeSim('pip');
  pip.parts.set('sporen', 1);
  pip.damage = { tackle: 100, sporen: 30 }; pip.heroDamage = { bioshot: 65, barrage: 35 };
  const sp = C.statistik(pip);
  ok(sp.zeilen.map((z) => `${z.label}:${z.wert}`).join() === 'Bio Shot:65,Organic Barrage:35,Sporendrüse:30' && sp.gesamt === 130,
    `PIP-Statistik trennt Bio Shot 65, Organic Barrage 35 und Sporendrüse 30`);
  const bork = makeSim('bork');
  const bs = C.statistik(bork);
  ok(bs.zeilen.length === 0 && bs.gesamt === 0, 'leere Statistik zeigt noch keine Schadenszeilen (Gesamt 0)');
}

// ================================================================ Sim-Zähler (Lauf)
console.log('\n— Sim zählt Lauf-Werte');
{
  const sim = new Sim(21, { hero: 'uma' } as never) as SimT;
  // Heilung: Schaden nehmen, dann heilen
  const b = sim.blobs[0];
  b.hp = Math.max(1, b.max - 60);
  const vor = b.hp;
  ok(sim.heal() === true && near(sim.bilanz.geheilt, b.hp - vor, 0.001) && sim.bilanz.geheilt > 0, `Heilung: ${roundTo(sim.bilanz.geheilt, 1)} Leben wirklich zurückgegeben mitgezählt`);
  const hpVoll = b.hp; sim.healCd = 0; b.hp = b.max - 5; sim.bilanz.geheilt = 0;
  sim.heal();
  ok(sim.bilanz.geheilt <= 5.001 && near(b.hp, b.max), 'Überheilung zählt nur das wirklich aufgefüllte Leben (max. 5)');
  // Geschenk
  b.hp = Math.max(1, b.max - 20); sim.bilanz.geheilt = 0;
  const got = sim.gift(7);
  ok(got === 7 && sim.bilanz.geheilt === 7, 'Geschenk: geheilte Leben zählen mit');
  // erlittener Schaden + Schild über die echten Wege
  const held = sim.held; held.shield = 15; held.shieldMax = 15; held.shieldT = 5;
  const vorHp = b.hp;
  const res = held.takeDamage(b, 25);
  ok(res.shielded === 15 && res.lost === 10 && near(sim.bilanz.schild, 15) && sim.bilanz.erlitten === 0, 'Schild fängt 15 ab und wird gezählt; übrig bleibt Schaden, der noch nicht als erlitten zählt');
  (sim as unknown as { emit(ev: unknown): void }).emit({ e: 'hurt', who: b.id, amount: res.lost, x: b.x, z: b.z, dx: 0, dz: 0 });
  const schildVor = sim.bilanz.schild;
  (sim as unknown as { emit(ev: unknown): void }).emit({ e: 'shield', state: 'aus', who: b.id, amount: 99, left: 0, max: 99 });
  ok(sim.bilanz.schild === schildVor, 'ablaufender Schild (aus) zählt nicht als aufgefangener Schaden');
  void vorHp;
  // echter Kampf einige Sekunden: erlittener Schaden = Summe der Schadensereignisse
  const sim2 = new Sim(22, { hero: 'bork' } as never) as SimT;
  for (const e of sim2.enemies) { if (e.alive) { e.x = sim2.main.x + 1.2; e.z = sim2.main.z; e.aggro = true; } }
  let sum = 0;
  for (let i = 0; i < 60 * 12; i++) {
    sim2.step(1 / 60);
    for (const ev of sim2.events.splice(0)) {
      if (ev.e === 'hurt' || ev.e === 'poison' || ev.e === 'bleed' || ev.e === 'radiate') sum += Math.max(0, ev.amount);
    }
    if (!sim2.main?.alive) break;
  }
  ok(sim2.bilanz.erlitten > 0 && near(sim2.bilanz.erlitten, sum, 0.001), `echter Kampf: erlittener Schaden ${roundTo(sim2.bilanz.erlitten, 1)} = Summe der Schadensereignisse ${roundTo(sum, 1)}`);
  ok(sim2.bilanz.geheilt > 0, `Selbstheilung/Hielt zählt mit (${roundTo(sim2.bilanz.geheilt, 1)} Leben)`);
  // Kampf mit Gift/Blutung: Ereignisse zählen ebenfalls
  const sim3 = new Sim(23, { hero: 'uma' } as never) as SimT;
  for (const b2 of sim3.blobs) { b2.poison = 3; b2.poisonDps = 4; b2.bleed = 3; b2.bleedN = 1; b2.bleedDps = 2; }
  const before = sim3.bilanz.erlitten;
  for (let i = 0; i < 60 * 4; i++) sim3.step(1 / 60);
  ok(sim3.bilanz.erlitten > before + 20, `Gift und Blutung erhöhen erlittenen Schaden (${roundTo(sim3.bilanz.erlitten, 1)})`);
}

// ================================================================ Oberfläche (minidom)
console.log('\n— Oberfläche: HUD-Porträt, Inventar, Tooltips, Reiter, Pause/Tempo');
const played: string[] = [];
const audio = { play(name: string) { played.push(name); } };
const fx = new Proxy({}, { get: (_t, k) => () => 0 });
const partImg = new Proxy({}, { get: (_t, k) => `part-${String(k)}.png` });
let lookCalls = 0;
const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: () => 'sp.png',
  heroLook: (hero: string, parts: Map<string, number>) => { lookCalls++; return `held-${hero}-${[...parts.keys()].sort().join('_')}.png`; },
  part: partImg,
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
};
const herald = { clear() {}, say() {}, box: () => null, step() {} };
const host = new (dom.doc.createElement('div').constructor as never)('div') as unknown as import('./minidom.mts').FakeEl;
// host über installDom anlegen
const body = dom.body;
const hostEl = dom.doc.createElement('div') as unknown as import('./minidom.mts').FakeEl; void host; void hostEl;
const hostNode = body; // body als Host reicht: hudHtml kommt direkt hinein (wie bei kampf-hud-check)
hostNode.innerHTML = hudHtml(art as never);
const root = hostNode.querySelector('#hud')!;
const refs: Record<string, import('./minidom.mts').FakeEl> = {};
for (const e of root.querySelectorAll('[data-r]')) refs[e.dataset.r!] = e;
let sim = makeSim('uma');
let pausedFlag = false, speedNow = 1;
const pauseCalls: boolean[] = [];
const handlers = {
  start() {}, heal() {}, split() {}, command() {}, pause(on: boolean) { pauseCalls.push(on); pausedFlag = on; }, speed(v: number) { speedNow = v; },
  restart() {}, quality() {}, lobby() {}, special: () => false, zeitlupe() {},
  paused: () => pausedFlag, gmMode: () => false,
};
const hud = Object.create(Hud.prototype) as InstanceType<typeof Hud>;
const priv = hud as unknown as Record<string, unknown>;
Object.assign(priv, {
  root, fx, audio, art, h: handlers, overlay: null, unmount: null, sim: null, refs, cache: new Map(), labels: new Map(), labelPool: [], tags: [],
  damageRows: new Map(), buildKey: '', portraitKey: '', overlayPaused: false, lastHp: 1, spReady: null, zielT: 0, herald,
  nums: { clear() {}, add() {}, step() {} }, toasts: refs.toasts,
});
(priv.wireFight as () => void).call(hud);
const frame = () => hud.update(sim, 1 / 60);
const bind = (s: SimT) => { sim = s; hud.bind(s); frame(); };
const q = (sel: string) => root.querySelector(sel);
const inv = () => [...hostNode.querySelectorAll('.overlay.inventar')].find((e) => !e.classList.contains('leave')) ?? null;
const tickClose = () => dom.clock.tick(320);

ok(!!q('[data-a="inventar"]') && q('[data-a="inventar"]')!.classList.contains('char-knopf') && !!refs.portraitImg && !!refs.portraitLvl,
  'HUD-Gerüst: anklickbares Blob-Porträt (data-a="inventar") mit Bild und Level-Abzeichen');
bind(makeSim('pip', { startArtefakte: ['sonnensiegel'] }));
root.classList.remove('away');
frame();
ok(refs.portraitImg.getAttribute('src') === 'held-pip-tackle.png' && refs.portraitLvl.textContent === '1' && refs.portrait.style.getPropertyValue('--c') === HEROES.pip.look.skin,
  'Porträt zeigt den gewählten Helden mit aktuellem Aussehen (PIP), Farbe und Level 1');
sim.parts.set('fluegel', 2); sim.level = 3; frame();
ok(refs.portraitImg.getAttribute('src') === 'held-pip-fluegel_tackle.png' && refs.portraitLvl.textContent === '3'
  && refs.portrait.getAttribute('aria-label')!.includes('Level 3'), 'Mutation und Level ändern Bild und Abzeichen des Porträts');
const callsBefore = lookCalls;
frame(); frame();
ok(lookCalls >= callsBefore && lookCalls - callsBefore <= 1, 'Porträt wird nur neu gezeichnet, wenn sich Held/Mutationen ändern (nicht jedes Bild)');
// Klick öffnet das Inventar und pausiert
refs.portrait.click();
const ov = inv();
ok(!!ov && ov!.classList.contains('overlay') && pausedFlag === true && pauseCalls.at(-1) === true && !!priv.overlay,
  'Porträt anklicken öffnet das Inventar (Overlay) und pausiert das Spiel');
ok(!!ov!.querySelector('.inv-fenster[role="dialog"]') && !!ov!.querySelector('[data-inv="close"]') && !!ov!.querySelector('[data-inv="close"] span'),
  'Fenster mit role=dialog und X-Knopf oben rechts');
ok(ov!.querySelectorAll('[data-inv="tab"]').length === 4 && ov!.querySelector('[data-inv="tab"][data-tab="uebersicht"]')!.getAttribute('aria-selected') === 'true'
  && !ov!.querySelector('[data-pane="uebersicht"]')!.hasAttribute('hidden') && ov!.querySelector('[data-pane="upgrades"]')!.hasAttribute('hidden')
  && ov!.querySelector('[data-pane="effekte"]')!.hasAttribute('hidden') && ov!.querySelector('[data-pane="statistik"]')!.hasAttribute('hidden'),
  'vier Reiter, beim Öffnen immer zuerst die Übersicht');
// Übersicht: Kopf
const ueb = ov!.querySelector('[data-pane="uebersicht"]')!;
const utext = ueb.textContent;
ok(utext.includes('PIP') && utext.includes('Level 3') && utext.includes(`0 / ${sim.xpNeed} EP`) && utext.includes(`${sim.blobs[0].max} / ${sim.blobs[0].max}`)
  && utext.includes('Mana') && utext.includes(sim.planet.name) && utext.includes('Stufe 1/2') && utext.includes('Landung')
  && utext.includes('Grad der Augmentierung') && utext.includes('Mythisch') && utext.includes('sehr selten'),
  'Übersicht oben: Name, Level, XP, HP, Mana, Planet, Station; unten die Legende der sechs Grade');
ok(ueb.querySelectorAll('[data-inv="slot"]').length === 6 && ueb.querySelector('.inv-slots.links')!.querySelectorAll('[data-inv="slot"]').length === 3
  && ueb.querySelector('.inv-slots.rechts')!.querySelectorAll('[data-inv="slot"]').length === 3
  && [...ueb.querySelectorAll('[data-inv="slot"]')].map((s) => s.dataset.slot).join() === 'kopf,hand,fuesse,koerper,ruecken,spezial',
  'sechs Mutationsslots: links Kopf, Hand, Füße – rechts Körper, Rücken, Spezial');
const fluegelSlot = ueb.querySelector('[data-slot="ruecken"]')!;
ok(fluegelSlot.classList.contains('belegt') && !!fluegelSlot.querySelector('img') && fluegelSlot.querySelector('.inv-slot-lvl')!.textContent === '2'
  && fluegelSlot.textContent.includes('Flügel') && fluegelSlot.textContent.includes('Rücken') && fluegelSlot.textContent.includes('Ungewöhnlich')
  && fluegelSlot.dataset.grad === 'ungewoehnlich' && fluegelSlot.style.getPropertyValue('--rar') === C.SELTENHEIT_FARBE.ungewoehnlich,
  'belegter Slot: Bild, Stufe 2, Bereich Rücken, Name Flügel, Grad Ungewöhnlich (grüner Rahmen)');
const emptySlot = ueb.querySelector('[data-slot="kopf"]')!;
ok(emptySlot.classList.contains('leer') && !!emptySlot.querySelector('svg') && !emptySlot.querySelector('img') && emptySlot.textContent.includes('Kopf') && emptySlot.textContent.includes('frei'),
  'leerer Slot: abgedunkelt, Symbol, Bereichsname, „frei“');
const bigImg = ueb.querySelector('.inv-blob-bild')!;
ok(!!bigImg && bigImg.getAttribute('src') === 'held-pip-fluegel_tackle.png', 'großer Blob in der Mitte zeigt dasselbe aktuelle Aussehen mit Mutationen');
ok(ueb.querySelectorAll('[data-inv="attr"]').length === 9 && [...ueb.querySelectorAll('[data-inv="attr"]')].map((a) => a.dataset.attr).join() === 'str,int,agi,hp,mana,speed,crit,damage,armour',
  'neun Attribute: STR, INT, AGI, Max. HP, Mana, Lauftempo, Krit, Schaden, Rüstung');
ok(!!ueb.querySelector('[data-attr="str"] .inv-attr-diff') && ueb.querySelector('[data-attr="str"] .inv-attr-diff')!.textContent.startsWith('(+'),
  'Attribut zeigt Hauptwert und kleinere Klammer-Differenz');
// Tooltip Mutation (Klick)
fluegelSlot.click();
const tip = () => ov!.querySelector('[data-inv="tip"]')!;
ok(!tip().hasAttribute('hidden') && tip().textContent.includes('Flügel') && tip().textContent.includes('Grad der Augmentierung: Ungewöhnlich') && tip().textContent.includes('Körperbereich: Rücken')
  && tip().textContent.includes('Mutationslevel: 2/3') && tip().textContent.includes('Herkunft:') && tip().textContent.includes('Fähigkeit:')
  && tip().textContent.includes('Wirkung') && tip().textContent.includes('Nächstes Upgrade:') && tip().textContent.includes('Aktive Synergien:')
  && tip().textContent.includes('Keine') && tip().style.getPropertyValue('left') !== '' && fluegelSlot.getAttribute('aria-expanded') === 'true',
  'Klick auf Mutation öffnet Tooltip mit Grad der Augmentierung, Bereich, Level 2/3, Herkunft, Fähigkeit, Wirkung, nächstem Upgrade, Synergien');
emptySlot.click();
ok(tip().textContent.includes('Kopf – frei') && tip().textContent.includes('Mögliche Mutationen:') && tip().textContent.includes('Leuchtfühler') && tip().textContent.includes('Stirnauge')
  && emptySlot.getAttribute('aria-expanded') === 'true' && fluegelSlot.getAttribute('aria-expanded') === 'false',
  'Klick auf leeren Slot: Tooltip sagt, was dort ausgerüstet werden kann (Leuchtfühler, Stirnauge)');
emptySlot.click();
ok(tip().hasAttribute('hidden') && emptySlot.getAttribute('aria-expanded') === 'false', 'noch einmal klicken schließt den Tooltip');
// Hover
fluegelSlot.dispatchEvent(new FakeEvent('mouseover', { relatedTarget: null }));
ok(!tip().hasAttribute('hidden') && tip().textContent.includes('Flügel'), 'Maus-Hover über einen Slot öffnet den Tooltip');
fluegelSlot.dispatchEvent(new FakeEvent('mouseout', { relatedTarget: null }));
ok(tip().hasAttribute('hidden'), 'Maus verlässt den Slot → Tooltip zu');
// Attribut-Tooltip
const strBtn = ueb.querySelector('[data-attr="str"]')!;
strBtn.click();
ok(!tip().hasAttribute('hidden') && tip().textContent.includes('STÄRKE') && tip().textContent.includes('Basiswert') && tip().textContent.includes('Gesamtwert')
  && tip().textContent.includes('Level-up-Investitionen: 0') && tip().textContent.includes('Nahkampf-Primärangriffen') && tip().textContent.includes('Artefakte') && tip().textContent.includes('Sonnensiegel'),
  'Klick auf Attribut öffnet Tooltip: Basiswert, Beitragsarten, Gesamtwert, Level-up-Investitionen, Erklärung');
// Tabs
const tab = (id: string) => ov!.querySelector(`[data-inv="tab"][data-tab="${id}"]`)!;
tab('upgrades').click();
ok(!ov!.querySelector('[data-pane="upgrades"]')!.hasAttribute('hidden') && ov!.querySelector('[data-pane="uebersicht"]')!.hasAttribute('hidden')
  && tab('upgrades').getAttribute('aria-selected') === 'true' && tab('uebersicht').getAttribute('aria-selected') === 'false' && tip().hasAttribute('hidden'),
  'Reiter Upgrades öffnet die Upgrades und schließt den Tooltip (Übersicht versteckt)');
ok(ov!.querySelector('[data-pane="upgrades"]')!.textContent.includes('Noch keine Verbesserungen') || ov!.querySelector('[data-pane="upgrades"]')!.textContent.includes('Levelaufstiege'),
  'Upgrades-Reiter zeigt leeren Zustand/Levelaufstiege');
tab('effekte').click();
const eff = ov!.querySelector('[data-pane="effekte"]')!.textContent;
ok(!ov!.querySelector('[data-pane="effekte"]')!.hasAttribute('hidden') && eff.includes('Synergien') && eff.includes('Passive Fähigkeiten') && eff.includes('Flügel · Stufe 2')
  && eff.includes('Keine aktiven') && eff.includes('dauerhaft'), 'Effekte-Reiter: Zustände, Synergien (keine), Passiva mit Flügel Stufe 2');
tab('statistik').click();
const stat = ov!.querySelector('[data-pane="statistik"]')!.textContent;
ok(stat.includes('Verursachter Schaden') && stat.includes('Erlittener Schaden') && stat.includes('Heilung') && stat.includes('Besiegte Gegner')
  && stat.includes('Schadensanteile') && stat.includes('Noch kein Schaden'), 'Statistik-Reiter: Kacheln und leerer Schadensanteil');
ok(!sim.parts.has('fluegel') || sim.lvl('fluegel') === 2, 'Inventar ändert die Mutationen des Blobs nicht');
// ESC schließt das Fenster; Pause wird aufgehoben, Tempo bleibt
speedNow = 2; pausedFlag = true;
const pausedBefore = pauseCalls.length;
dom.press('Escape'); tickClose();
ok(inv() === null && (priv.overlay as unknown) === null && pauseCalls.length === pausedBefore + 1 && pauseCalls.at(-1) === false && speedNow === 2,
  'Esc schließt das Inventar, hebt die Pause auf und lässt das Tempo (2×) unverändert');
// X-Knopf; Tastatur C öffnet; bereits pausiert → schließt ohne pausieren zu lassen
root.classList.remove('away');
pausedFlag = true; // war schon pausiert (z. B. GM-Pause)
dom.press('c');
ok(!!inv() && pausedFlag, 'Taste C öffnet das Charakterinventar');
const callsBeforeClose = pauseCalls.length;
inv()!.querySelector('[data-inv="close"]')!.click(); tickClose();
ok(inv() === null && pausedFlag === true && pauseCalls.length === callsBeforeClose, 'X schließt; war das Spiel vorher schon pausiert, bleibt es pausiert (kein pause(false))');
// Tipp auf den dunklen Rand schließt
pausedFlag = false;
dom.press('c'); const o2 = inv()!;
o2.click(); tickClose();
ok(inv() === null && pausedFlag === false, 'Tipp auf den Hintergrund schließt das Inventar und spielt weiter');
// HUD weg (Lobby/Landung): Porträt öffnet nicht
pausedFlag = false; root.classList.add('away');
refs.portrait.click();
ok(inv() === null, 'HUD weg (Lobby, Landung): Porträt öffnet nichts');
root.classList.remove('away');
// Attribut-Tooltips mit echten Werten: mehrere Verbesserungen, negative Differenz
const blob2 = factoryBlob(); blob2.stats.dmg = -4;
const simN = makeSim('uma', { blob: blob2 });
simN.boni.str = 2; simN.gewaehlt.str = 2; simN.zufaelle.push('str'); simN.perks.kraft = 1; simN.parts.set('schere', 1); syncMax(simN);
bind(simN);
refs.portrait.click();
const ovN = inv()!;
const strN = ovN.querySelector('[data-attr="str"]')!;
ok(!!strN.querySelector('.inv-attr-diff.minus'), 'negative Differenz bekommt Klasse minus (rot)');
strN.click();
const tipN = ovN.querySelector('[data-inv="tip"]')!.textContent;
ok(tipN.includes('Basiswert') && tipN.includes('Level-ups') && tipN.includes('Verstärkungen') && tipN.includes('Charakterprofil')
  && tipN.includes('Level-up-Investitionen: 2') && tipN.includes('Zufallsgaben'), 'Attribut-Tooltip: Investitionen 2, Zufallsgabe, Beiträge');
ovN.querySelector('[data-inv="close"]')!.click(); tickClose();
// mountInventar direkt: leerer Lauf, andere Helden
for (const id of HERO_IDS) {
  const s2 = makeSim(id as HeroId);
  s2.parts.set('panzer', 1); s2.parts.set('schere', 2);
  s2.blobs[0].hp = 10; s2.held.shield = 12; s2.held.shieldMax = 12; s2.held.shieldT = 2;
  const ovEl = new (dom.doc.createElement('div').constructor as never)('div') as unknown as import('./minidom.mts').FakeEl;
  ovEl.className = 'overlay inventar';
  dom.body.appendChild(ovEl);
  let closed = 0;
  const stop = mountInventar(ovEl as unknown as HTMLElement, { sim: s2 as never, art: art as never, audio, close: () => { closed++; } });
  const txt = ovEl.textContent;
  ok(txt.includes(HEROES[id as HeroId].name) && txt.includes('Körper') && txt.includes('Panzer') && txt.includes('Hand') && txt.includes('Schere')
    && ovEl.querySelectorAll('[data-inv="slot"].belegt').length === 2 && !!ovEl.querySelector('[data-pane="effekte"]'),
    `${HEROES[id as HeroId].name}: Inventar mit belegten Slots (Panzer, Schere) und allen Reitern`);
  // Effekte mit Restdauer
  const s3 = makeSim('uma'); s3.blobs[0].poison = 2; s3.blobs[0].poisonDps = 1; s3.held.shield = 10; s3.held.shieldMax = 10; s3.held.shieldT = 1.5;
  const ovE = new (dom.doc.createElement('div').constructor as never)('div') as unknown as import('./minidom.mts').FakeEl;
  ovE.className = 'overlay inventar'; dom.body.appendChild(ovE);
  const stopE = mountInventar(ovE as unknown as HTMLElement, { sim: s3 as never, art: art as never, close: () => {} });
  const et = ovE.querySelector('[data-pane="effekte"]')!.textContent;
  ok(et.includes('noch 2 s') && et.includes('Zellfestung') && et.includes('Gift'), 'Effekte-Reiter zeigt Restdauern („noch 2 s“)');
  stop(); stopE(); ovEl.remove(); ovE.remove();
}
// Overnight 02/3: Sim und HUD im isolierten Profil. Ein nativer Touch-Tap auf einem
// <button> löst nach pointerdown/up ein click-Ereignis aus (minidom synthetisiert es nicht).
const { sanitizeEvo, vorausErfuellt, EVO_KNOTEN, evoBoni, punkteVerbraucht } = await import('../src/game/evolution.ts');
const { skillProfil } = await import('../src/game/skilltree/lauf.ts');
const { leereRaenge } = await import('../src/game/sternshopWerte.ts');
const stand = sanitizeEvo({ version: 2, punkte: 11, verbraucht: {
  faserbuendel: 2, wucht: 3, reflexbahn: 2, synapsen: 1, sinneszellen: 1, zuckfasern: 1, schnellkonter: 1,
} });
const skills = skillProfil(stand), baum = evoBoni(stand);
ok(punkteVerbraucht(stand) === 11 && skills.schnellkonter === 1 && baum.str === 0.024 && baum.krit === 0.006 &&
  EVO_KNOTEN.every(k => !stand.verbraucht[k.id] || vorausErfuellt(k, stand)), 'Legaler Baum mit 11 Punkten und Schnellkonter');
const de = (n: number, digits = 2) => n.toLocaleString('de-DE', { maximumFractionDigits: digits });
const snapshot = (s: SimT) => JSON.stringify([s.time, s.pending, s.wahl, s.xp, s.level, s.dna, s.boni, s.gewaehlt,
  s.zufaelle, s.blobs, s.mana, s.shield, s.shieldLeft, [...s.parts], [...s.artefacts], s.shop, s.evo, s.skills, s.events]);
const tap = (e: typeof root) => {
  (priv.aussenTipp as Function).call(hud, e);
  for (const type of ['pointerdown', 'pointerup', 'click']) e.dispatchEvent(new FakeEvent(type, { pointerType: 'touch', detail: 1 }));
};
const slider = (n: number) => { refs.speed.value = String(n); refs.speed.dispatchEvent(new FakeEvent('input')); };
for (const id of HERO_IDS) {
  const h = HEROES[id], name = h.name;
  bind(makeSim(id));
  refs.portrait.click();
  const fresh = inv()!;
  fresh.querySelector('[data-attr="str"]')!.click();
  ok(!fresh.querySelector('.inv-attr-diff') && fresh.querySelectorAll('.inv-tip-posten [data-quelle]').length === 1 &&
    !fresh.querySelector('[data-inv="tip"]')!.textContent.includes('Artefakte'), name + ' frisch, nur die Basis im STR-Tooltip');
  dom.press('Escape');
  ok(inv() === fresh && fresh.querySelector('[data-inv="tip"]')!.hasAttribute('hidden') && pausedFlag, 'Esc schließt zuerst den Tooltip');
  dom.press('Escape');

  const shop = { ...leereRaenge(), schaden: 2, beweglichkeit: 1, krit: 1, kritSchaden: 2, maxHp: 1, manaRegen: 3, ruestung: 1 };
  const kauf = makeSim(id, { shop });
  const kaufWerte = Object.fromEntries(C.attribute(kauf).map(a => [a.key, a]));
  ok(kaufWerte.hp.value === h.stats.hp + 5 && kaufWerte.str.diff === 1 && kaufWerte.agi.diff === 1.5
    && C.attrDiffText(kaufWerte.crit) === '(+0,5 Pp.)', name + ' nur Shop, halber Krit-Prozentpunkt bleibt sichtbar');

  const lauf = makeSim(id, { shop, evo: baum, skills, startArtefakte: ['sonnensiegel', 'glasscherbe', 'frostkristall', 'plasmaring', 'taktgeber', 'zeit', 'magnetbolzen'] });
  const passiv = C.MUTATIONS_IDS.find(p => PARTS[p].passiv?.art === 'schaden' && ['spezial', 'koerper'].includes(PARTS[p].slot!))!;
  const anteil = PARTS[passiv].passiv!.werte[1];
  lauf.choose({ kind: 'neu', part: passiv });
  lauf.choose({ kind: 'stufe', part: passiv, to: 2 });
  lauf.choose({ kind: 'neu', part: 'stirnauge' });
  lauf.choose({ kind: 'stufe', part: 'stirnauge', to: 2 });
  lauf.choose({ kind: 'neu', part: 'schimmerfluegel' });
  lauf.choose({ kind: 'stufe', part: 'schimmerfluegel', to: 2 });
  lauf.gmLevelUp(); lauf.gmLevelUp(); lauf.choose({ kind: 'attr', attr: 'str' });
  lauf.xp = 7;
  lauf.main.slow = 2; lauf.main.poison = 2.5; lauf.main.poisonDps = 3;
  lauf.skill!.beiTod({ dummy: false, mini: false } as never);
  const v = lauf.held.values();
  const basis = h.stats.str, vor = (basis + 1) * 1.024 * 1.2 * (1 + lauf.boni.str * 0.05);
  const tempo = v.speed * 0.5 * 1.04;
  const werte = C.attribute(lauf);
  ok(near(v.str, vor * (1 + anteil + 0.25), 1e-9) && werte.every(a => near(a.posten.reduce((n, p) => n + p.wert, 0), a.value, 1e-9)
    && a.posten.slice(1).every(p => p.wert !== 0)), name + ' alle Beiträge ungerundet, Passive Mutation und Sonnensiegel auf derselben Basis');
  bind(lauf);
  const pausiert = id === 'bork', speed = id === 'uma' ? 1 : id === 'pip' ? 2 : 0.75;
  slider(speed); pausedFlag = pausiert;
  refs.wertePfeil.click();
  const vorStand = snapshot(sim), keyCount = dom.windowListeners('keydown'), resizeCount = dom.windowListeners('resize');
  ok(hud.werteOffen && refs['a-str'].textContent === de(v.str) && refs['a-krit'].textContent === de(v.crit * 100) + ' %'
    && refs['a-lauf'].textContent === de(tempo) && refs['a-atk'].textContent === de(0.7 / sim.held.interval()) + '/s'
    && !/[()]/.test(q('.attr')!.textContent), name + ' Kampf-HUD nur Endwerte, einschließlich Klebrig und Schnellkonter');
  tap(refs.portraitImg);
  const sheet = inv()!;
  ok(!!sheet && pausedFlag && sheet.textContent.includes('Level 3') && sheet.textContent.includes('7 / 62 EP')
    && sheet.textContent.includes('Verfügbare Punkte 1') && sheet.textContent.includes('Belegte Slots 3/6') && sheet.textContent.includes('Höchster Mutationsrang 2/3') &&
    sheet.querySelector('[data-slot="kopf"] .inv-slot-lvl')!.textContent === '2', name + ' Touch pausiert, Punkte, Level, XP, Slots und Rang stimmen');
  const openStat = (key: string) => {
    tap(sheet.querySelector(`[data-attr="${key}"] .inv-attr-wert`)!);
    return sheet.querySelector('[data-inv="tip"]')!;
  };
  const str = openStat('str');
  const rows = str.querySelectorAll('[data-quelle]');
  ok(rows.map(x => x.dataset.quelle).join() === 'Basiswert,Sternenshop,Evolution,Stufenaufstieg,Level-ups,Mutationen,Artefakte'
    && rows.map(x => x.querySelector('dd')!.textContent).join('|') === [String(basis), '+1', ...[(basis + 1) * 0.024,
      (basis + 1) * 1.024 * 0.2, (basis + 1) * 1.024 * 1.2 * lauf.boni.str * 0.05, vor * anteil, vor * 0.25].map(n => '+' + de(n, 5))].join('|')
    && str.textContent.includes('Skilltree') && str.textContent.includes('Run-Upgrades') && str.textContent.includes(PARTS[passiv].name) &&
    str.textContent.includes('Sonnensiegel') && sheet.querySelector('[data-attr="str"] .inv-attr-diff')!.textContent === '(+' + de(v.str - basis) + ')',
    name + ' Tipp auf STR zeigt die echten Einzelbeiträge nach Shop, Baum, Lauf, Mutation und Artefakt');
  const krit = openStat('crit').textContent;
  ok(krit.includes('(+46,1 Pp.)') && krit.includes('+0,5 Pp.') && krit.includes('+0,6 Pp.') && krit.includes('+30 Pp.')
    && krit.includes('+15 Pp.') && krit.includes('Plasmaring') && krit.includes('×2,92'), name + ' Krit und Krit-Faktor getrennt mit Prozentpunkten');
  const speedTip = openStat('speed').textContent;
  ok(speedTip.includes('Schimmerflügel') && speedTip.includes('Temporär · Klebrig · -50 %') && speedTip.includes('Temporär · Skilltree · +4 %')
    && speedTip.includes(de(tempo, 3) + ' m/s') && !!sheet.querySelector('[data-attr="speed"] .minus'), name + ' Temporäres Tempo mit Malus');
  ok(openStat('armour').textContent.includes('Frostkristall+4') && openStat('damage').textContent.includes('Taktgeber')
    && openStat('mana').textContent.includes('Sternenshop+0,3') && openStat('hp').textContent.includes('Gift · -100 %'),
    name + ' Rüstung, Angriffsrate, Mana und unterbrochene Heilung');
  tap(sheet.querySelector(`[data-slot="${PARTS[passiv].slot}"]`)!);
  ok(sheet.querySelector('[data-inv="tip"]')!.textContent.includes('Mutationslevel: 2/3'), 'Rang des passiven Teils im Tooltip');
  dom.press('t'); dom.press('p');
  if (id === 'pip') slider(1.5); // z. B. ein externer Regler während der Pause
  if (id === 'uma') dom.press('x');
  else if (id === 'pip') { dom.press('Escape'); dom.press('Escape'); }
  else sheet.querySelector('[data-inv="close"]')!.click();
  ok(!inv() && pausedFlag === pausiert && speedNow === speed && hud.tempoWert === speed && hud.werteOffen &&
    snapshot(sim) === vorStand, name + ' Pause und ' + speed + '× samt Zeitlupe und Laufzustand unverändert');
  ok(dom.clock.pending === 0 && dom.windowListeners('keydown') === keyCount && dom.windowListeners('resize') === resizeCount &&
    ['click', 'mouseover', 'mouseout', 'focusin', 'focusout'].every(t => sheet.listenerCount(t) === 0), name + ' direkt nach Schließen keine Inventar-Timer oder Listener');
  refs.wertePfeil.click();
  pausedFlag = false;
}
{
  const leih = makeSim('uma');
  leih.ovLeih.set('set_spiegelhaut', 1);
  leih.ov.molliTempo = true; leih.ov.russbert = 'tempo';
  const a = Object.fromEntries(C.attribute(leih).map(x => [x.key, x]));
  ok(a.armour.value === 1.5 && a.armour.posten[1].label === 'Temporär' && C.slotDetail(leih, 'ruecken').parts.length === 0 &&
    near(a.speed.value, 3.5 * 0.92, 1e-9) && near(C.angriffeJetzt(leih), 1.1, 1e-9), 'Leihgabe ohne Slot, Begegnungstempo aus der Sim');
  const s = makeSim('bork', { blob: helpBlob() });
  ok(s.useSpecial() && s.shield > 0 && s.split(), 'BORK aktiviert Zellfestung und Teilung');
  const hp = C.attribute(s).find(a => a.key === 'hp')!;
  ok(hp.base === 155 && hp.value === 234 && hp.diff === 79 && hp.posten[0].wert === 155 &&
    hp.details?.some(d => d.titel.includes('Schild') && d.gesamt === de(s.shield)), 'Teilung lässt die HP-Basis unverändert, Schild wird getrennt aufgeschlüsselt');
}


// ================================================================ CSS-Regeln
console.log('\n— CSS: Porträt, Fläche, Tooltips, Farben');
const css = read('src/ui/inventar.css');
const has = (re: RegExp, text: string) => re.test(css);
ok(has(/\.char-knopf\s*\{[^}]*width:\s*64px[^}]*height:\s*64px/s, css) && has(/\.char-knopf\s*\{[^}]*left:\s*calc\(env\(safe-area-inset-left, 0px\) \+ 16px\)/s, css)
  && has(/\.char-knopf\s*\{[^}]*bottom:\s*calc\(var\(--safe-b\) \+ 16px\)/s, css) && has(/\.char-knopf\s*\{[^}]*border-radius:\s*52% 48% 55% 45%/s, css),
  'Porträt: 64 × 64 px, 16 px + Safe Area von links/unten, organischer runder Rahmen');
ok(has(/\.overlay\.inventar\s*\{[^}]*padding:[^}]*3dvh[^}]*3vw/s, css) && has(/\.inv-fenster\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%/s, css)
  && has(/\.inv-x\s*\{[^}]*position:\s*absolute;[^}]*top:\s*8px;[^}]*right:\s*10px/s, css),
  'Fenster ca. 85–90 % der Fläche (3 % Rand), X oben rechts');
ok(has(/\.inv-attrs?|\.inv-attr-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s, css)
  && has(/\.inv-attr-wert\s*\{[^}]*font-size:\s*14px/s, css) && has(/\.inv-attr-diff\s*\{[^}]*font-size:\s*10px/s, css)
  && has(/\.inv-attr-diff\.plus\s*\{[^}]*color:\s*#8affb0/s, css) && has(/\.inv-attr-diff\.minus\s*\{[^}]*color:\s*#ff8a9a/s, css),
  'Attribute zweispaltig, Klammer kleiner als Hauptwert, grün (plus) und rot (minus)');
ok(has(/\.inv-tip\s*\{[^}]*position:\s*fixed/s, css) && has(/\.inv-tip\[hidden\]\s*\{[^}]*display:\s*none/s, css)
  && has(/\.inv-slot\.belegt\s*\{[^}]*border-color:\s*color-mix\(in srgb, var\(--rar\)/s, css),
  'Tooltip fest positioniert und ausblendbar; belegte Slots mit Seltenheitsrahmen');
ok(has(/@media \(max-width: 420px\)/s, css) && has(/@media \(orientation: landscape\) and \(max-height: 560px\)/s, css)
  && has(/@media \(hover: hover\) and \(pointer: fine\)/s, css) && has(/\.inv-inhalt\{?[^}]*touch-action:\s*pan-y/s, css),
  'Handy hochkant, flaches Querformat, Maus-Hover und Touch-Scrollen berücksichtigt');
ok(!/animation:[^;]*\b(left|top|width|height|margin|padding)\b/.test(css) && !/transition:[^;]*\b(left|top|width|height|margin|padding)\b/.test(css),
  'in Schleifen/Übergängen nur transform/opacity (keine Layout-Eigenschaften animiert)');
ok(has(/#app \.gmt \.gmt-fab\s*\{[^}]*bottom:\s*calc\(var\(--safe-b\) \+ 96px\)/s, css) && has(/#hud \.knoepfe\.mit-hilfe\s*\{[^}]*left:\s*calc\(env\(safe-area-inset-left, 0px\) \+ 88px\)/s, css),
  'keine Überschneidung: GM-Testknopf rückt hoch, Knopfreihe weicht dem Porträt aus');

console.log(`\n${bad ? '✗' : '✓'} ${good} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
