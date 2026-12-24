/** Exportiert die tatsächlich im Spiel verwendeten Werte als vollständige JSON-Datei (Werksstände, keine Spielerstände).
 * Aufruf: node --experimental-strip-types tools/export-masterdata.mts
 * Schreibt UMA_Blob_Masterdata.json in den Projektordner. Ändert keine Spieldateien. */
import { writeFileSync } from 'node:fs';
import * as D from '../src/game/data.ts';
import * as H from '../src/game/helden.ts';
import * as HK from '../src/game/heldenkampf.ts';
import * as E from '../src/game/erfahrung.ts';
import * as S from '../src/game/stationen.ts';
import * as PP from '../src/game/planetprofile.ts';
import * as N from '../src/game/npcs.ts';
import * as OI from '../src/game/overnightInhalte.ts';
import * as SW from '../src/game/sternshopWerte.ts';
import * as ER from '../src/game/erfolge.ts';
import * as AS from '../src/game/alienSets.ts';
import * as AL from '../src/game/aliens.ts';
import * as GT from '../src/game/gegnertypen.ts';
import * as SD from '../src/game/skilltree/daten.ts';
import * as SKW from '../src/game/skilltree/werte.ts';
import * as B from '../src/game/boss.ts';
import * as DNA from '../src/game/dna.ts';
import * as GX from '../src/game/galaxien.ts';
import * as EW from '../src/game/erweiterungDaten.ts';
import * as MM from '../src/game/monsterMutations.ts';
import * as EV from '../src/game/evolution.ts';
import * as BP from '../src/game/blobprofile.ts';
import * as SIM from '../src/game/sim.ts';
import * as AUG from '../src/game/augment.ts';

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'function' ? undefined : x))) as T;
const levelText = (fn: ((lv: number) => string) | undefined): string[] | null => fn ? [fn(1), fn(2), fn(3)] : null;

const wertText = (w: Record<string, number> | undefined): string => {
  const info = SD.EVO_WERT_INFO as Record<string, { name: string; art: string }>;
  const out: string[] = [];
  for (const [k, v] of Object.entries(w ?? {})) {
    const i = info[k]; if (!i) { out.push(`${k} ${v}`); continue; }
    if (i.art === 'prozent') out.push(`${i.name} ${v >= 0 ? '+' : ''}${Math.round(v * 1000) / 10} %`);
    else if (i.art === 'pkt') out.push(`${i.name} ${v >= 0 ? '+' : ''}${Math.round(v * 1000) / 10} Pp`);
    else out.push(`${i.name} ${v >= 0 ? '+' : ''}${Math.round(v * 100) / 100}`);
  }
  return out.join(', ');
};

const skills = SD.EVO_KNOTEN.map((k) => ({
  id: k.id, pfad: k.pfad, pfadName: k.pfad === 'hybrid' ? 'Hybrid-Synergie' : SD.zweig(k.pfad).name,
  paar: k.paar ?? null, schwelle: k.schwelle ?? null, art: k.art, name: k.name, text: k.text, rang: k.rang,
  wirkung: k.wirkung, wirkungTextJeRang: wertText(k.wirkung as Record<string, number>), voraus: k.voraus,
  voraussetzung: k.art === 'hybrid' ? `${k.schwelle} Punkte in beiden Pfaden` : (k.voraus.length ? k.voraus.map((v) => `${v.id} Rang ${v.rang}`).join(' + ') : 'keine'),
  bedingung: k.bedingung, lage: k.lage, symbol: k.symbol, implementiert: k.implementiert, effekt: k.effekt ?? null,
}));
const skillVerbindungen = [
  ...SD.EVO_KNOTEN.flatMap((k) => k.voraus.map((v) => ({ von: v.id, nach: k.id, art: 'voraussetzung', mindestRang: v.rang }))),
  ...SD.EVO_KNOTEN.filter((k) => k.art === 'hybrid').map((k) => ({ von: k.paar, nach: k.id, art: 'hybrid-schwelle', schwelle: k.schwelle })),
];

const parts = Object.fromEntries(Object.entries(D.PARTS).map(([id, p]) => {
  const raw = p as D.PartDef & { wert?: (lv: number) => string };
  const fromSpecies = (Object.keys(D.BASE_SPECIES) as D.Species[]).filter((sp) => D.BASE_SPECIES[sp].gives === id)
    .concat(id === 'schere' ? ['nippel'] : []);
  return [id, {
    id, name: p.name, slot: p.slot ?? 'basis', slotName: p.slot ? D.MUTATION_SLOT_NAMES[p.slot] : 'Basis (Primärangriff)',
    cd: p.cd, range: p.range, power: p.power, element: p.element, colour: p.colour,
    intro: p.intro, up: p.up, extras: p.extras ?? [], ability: p.ability ?? null,
    wertTexte: levelText(raw.wert), synergie: p.synergie ?? null, synergieMit: p.synergieMit ?? null, synergieBonus: p.synergieBonus ?? null,
    art: p.art ?? null, passiv: p.passiv ?? null, fromSpecies, angriffArt: MM.ANGRIFF_ART[id] ?? null,
    seltenheit: AUG.MUT_GRAD_BASIS[id as AUG.MutationId] ?? 'gewoehnlich', grade: [1, 2, 3].map((lv) => AUG.gradFuer(id as AUG.MutationId, lv).name),
  }];
}));

const species = Object.fromEntries((Object.keys(D.BASE_SPECIES) as D.Species[]).map((sp) => {
  const s = D.BASE_SPECIES[sp];
  const typen = GT.GEGNER_TYP_IDS.filter((t) => GT.GEGNER_TYPEN[t].sp === sp);
  return [sp, { ...s, id: sp, mutation: s.gives, mutationName: D.PARTS[s.gives]?.name ?? s.gives, gegnerTypen: typen }];
}));

const gegnerTypen = Object.fromEntries(GT.GEGNER_TYP_IDS.map((id) => {
  const g = GT.GEGNER_TYPEN[id];
  return [id, { ...g, rolleName: GT.ROLLE_NAMEN[g.rolle], xpStandard: E.standardUmaXp(id), xpAktuell: E.umaXp(id), klasse: E.klasseVonTyp(id) }];
}));

const artefakte = Object.fromEntries(Object.entries(D.ARTEFACTS).map(([id, a]) => {
  const setting = PP.factoryPlanets().artefacts[id];
  const neu = (EW.NEUE_ARTEFAKTE as Record<string, unknown>)[id];
  const stationen = S.WERK_STATIONEN.filter((st) => st.werk.artefakte.includes(id as D.ArtefactId)).map((st) => ({ stationId: st.id, chance: st.werk.drop[id] ?? null }));
  return [id, {
    id, ...a, seltenheit: setting?.seltenheit ?? null, seltenheitName: setting ? PP.SELTENHEIT_NAMES[setting.seltenheit] : null,
    staerke: setting?.staerke ?? null, chanceProzent: setting?.chance ?? null, planeten: setting?.planeten ?? [],
    dropChanceFaktor: setting ? PP.rarityFactor[setting.seltenheit] : null,
    erweiterung: neu ?? null, overnight: (OI.OVERNIGHT_ARTEFAKT_IDS as readonly string[]).includes(id), stationen,
  }];
}));

const stationen = S.ALLE_PLANET_IDS.flatMap((pid) => S.stationenAlle(pid).map((st) => ({
  id: st.id, planet: st.planet, planetNr: st.planetNr, nr: st.nr, name: st.name, typ: st.typ, aktiv: st.aktiv ?? true,
  lat: st.lat ?? null, lon: st.lon ?? null, config: st.werk,
})));
const planeten = S.ALLE_PLANET_IDS.map((pid, idx) => ({
  id: pid, nr: idx + 1, name: S.STATION_PLANET_NAMES[pid] ?? pid, aktiv: S.planetAktiv(pid),
  stationIds: S.stationenVon(pid).map((s) => s.id), stationen: stationen.filter((s) => s.planet === pid).map((s) => s.id),
  profil: PP.factoryPlanets().planets[pid] ?? null,
}));

const erfolge = ER.ERFOLGE.map((e) => ({
  id: e.id, name: e.name, text: e.text, symbol: e.symbol, kategorie: e.kategorie, seltenheit: e.seltenheit, ziel: e.ziel,
  sterne: e.sterne, dna: e.dna ?? null, kristalle: e.kristalle ?? null, freischaltung: e.freischaltung ?? null, farbe: e.farbe ?? null,
}));

const heroStarts = Object.fromEntries(H.HERO_IDS.map((id) => {
  const h = H.HEROES[id];
  const v = HK.heroValues(h, { blob: BP.FACTORY_BLOB, perks: { ...BP.FACTORY_BLOB.perks } as Record<D.PerkId, number>, level: 1, parts: new Map(), flying: false });
  return [id, { ...h, startWerte: v, startSchadenPrimaer: H.heroDamage(h, h.primary.scale, h.primary.power), startSchadenSpezial: h.special.scale && h.special.power ? H.heroDamage(h, h.special.scale, h.special.power) : null }];
}));

const erfahrungCfg = E.werksErfahrung();
const kurve = E.kurvenTabelle(erfahrungCfg, 10, D.MAX_LEVEL);

const master = {
  meta: {
    name: 'UMA Blob Masterdaten',
    beschreibung: 'Vollständiger Export der aktuell implementierten Werks-Spieldaten (ohne Spielerstände, Zugangsdaten oder personenbezogene Daten). Werte stammen direkt aus den Datenmodulen des Projekts; Funktionen ohne JSON-Abbild sind als Text/Beschreibung ergänzt.',
    quelle: 'Werksstände / Standardkonfiguration der Module unter src/game',
    generiertAm: new Date().toISOString(),
  },
  hinweiseZurBerechnung: {
    schadenPrimaer: 'Primärangriff: Schaden = power × Skalierungswert (STR bei UMA/BORK, AGI bei PIP).',
    schadenSpezial: 'Spezialfähigkeit: Schaden = power × Skalierungswert; Intelligenz über dem Grundwert erhöht Spezialschaden um 4 % je Punkt und Manaregeneration um 3 % je Punkt (INT_WIRKUNG).',
    schadenMutation: 'Mutationen am Helden: Grundschaden = PART_HERO.share (6/11) × Mittel aus STR und AGI × power des Teils × (1 + 0.45 × (Stufe - 1)); Krit multipliziert den Schaden mit dem Krit-Faktor (Grundwert COMBAT.critMul = 1.8); Rüstung zieht je Punkt 0.7 Schaden ab (COMBAT.armourPerPoint).',
    heilung: 'Heilfähigkeit: heilt standardmäßig HEAL_AMOUNT (50) HP, Abklingzeit HEAL_CD (30 s), Skalierung über Blobprofil und Skilltree (Heilmenge/Heil-Abklingzeit).',
    shopReihenfolge: 'Berechnung der Heldenwerte: 1. Charakterbasiswerte, 2. permanente Sternenshop-Boni, 3. permanenter Skilltree (Evolution), 4. temporäre Run-Verbesserungen (Level, Karten, Mutationen, GM-Profil), 5. situationsabhängige Effekte (Skill-Lauf).',
    dropchancen: 'Artefakt-Dropchance je Planet = (chance/100) × Seltenheitsfaktor (gewoehnlich 1, selten 0.7, episch 0.45, legendaer 0.25); Stationen begrenzen zusätzlich über erlaubte Artefakte und drop-Prozente je Artefakt.',
    gegnerSchadenNachLevel: 'Gegner-Schlag = Arten-Schaden × DMG_BY_LEVEL[Level] (Index 0..10 für Level 1..11) × Schwierigkeits-/Stationsfaktoren.',
    niveauTempo: 'AGI-Wahlen geben +3 % Angriffstempo je Wahl, höchstens +15 %; Helden, deren Primärangriff mit AGI skaliert, erhalten davon die Hälfte (AGI_WIRKUNG, agiTempo).',
  },
  skilltree: {
    pfade: SD.ZWEIGE, arten: SD.SKILL_ART_INFO, werteDefinition: SD.EVO_WERT_INFO, grenzen: SD.EVO_GRENZEN,
    punkteRegeln: SKW.SKILL_PUNKTE, hybridSchwellen: SKW.HYBRID_SCHWELLEN, hybridPunkteStandard: SKW.HYBRID_PUNKTE,
    niveauKosten: { formel: 'punktKosten(gekauft) = start + schritt × gekauft', start: SKW.SKILL_PUNKTE.start, schritt: SKW.SKILL_PUNKTE.schritt, maximum: SKW.SKILL_PUNKTE.max },
    situativeWerte: SKW.SKILL_WERTE, knoten: skills, verbindungen: skillVerbindungen,
  },
  umas: {
    arten: species, gegnerTypen, rollen: GT.ROLLE_NAMEN, gegnerKI: GT.GEGNER_KI, werkstattAenderungen: AL.MODS,
    werkstattSlots: AL.SLOT_IDS, werkstattSlotNamen: AL.SLOT_NAMEN, fabrikSlots: AL.FACTORY_SLOTS,
    varianten: AL.VARIANTS, variantenIds: AL.VARIANT_IDS, farben: AL.FARBEN, gebietsFarben: AL.GEBIET_FARBE,
    veraenderungsZahlen: SIM.MOD_NUMBERS, variantenZahlen: SIM.VARIANT_NUMBERS, hypnoWerte: SIM.HYPNO,
    alienSets: AS.FACTORY_SETS, neueGegner: EW.NEUE_GEGNER, monsterMutationen: MM.MONSTER_MUTATIONEN, mutationsHerkunft: MM.MUTATION_HERKUNFT,
    neueArtenDefinitionen: EW.NEUE_ARTEN,
  },
  mutationen: {
    slots: D.MUTATION_SLOTS, slotNamen: D.MUTATION_SLOT_NAMES, maximaleStufe: 3, ausruestungsLimit: ER.MAX_TEILE,
    teile: parts, levelWerte: D.MUTATION_WERTE, angriffsArt: MM.ANGRIFF_ART, monsterMutationen: MM.MONSTER_MUTATIONEN,
    synergien: MM.SYNERGIEN, sets: MM.SETS, neueMutationenDefinitionen: EW.NEUE_MUTATIONEN_LISTE,
    stationenMitErlaubtenMutationen: stationen.map((s) => ({ stationId: s.id, mutationen: s.config.mutationen, drop: s.config.drop, artefakte: s.config.artefakte })),
    upgrades: Object.fromEntries(Object.entries(D.PARTS).map(([id, p]) => [id, { bisStufe3: p.up, wertTexte: levelText((p as D.PartDef & { wert?: (lv: number) => string }).wert) }])),
  },
  artefakte,
  setsUndSynergien: {
    synergien: MM.SYNERGIEN, teileSets: MM.SETS,
    overnightSets: OI.OVERNIGHT_SETS, overnightSetBoni: OI.OVERNIGHT_SET_BONI,
    overnightSetTeile: OI.OVERNIGHT_SET_PARTS.map((p) => ({ ...p, wertTexte: levelText(p.wert) })),
    overnightSetIds: OI.OVERNIGHT_SET_IDS,
  },
  planeten: {
    planeten, planetenProfile: PP.factoryPlanets(), stationsTypen: S.STATION_TYPEN, stationsTypNamen: S.STATION_TYP_NAMEN,
    stationen, erweiterungPlaneten: S.ERWEITERUNG_PLANETEN, stationenProPlanetStandard: S.STATIONEN_PRO_PLANET,
    grenzen: S.STATION_LIMITS, rollen: S.STATION_ROLLEN, rollenNamen: S.STATION_ROLLEN_NAMEN,
    neueBosse: EW.NEUE_BOSSE, bosseFabrik: B.FACTORY_BOSSE, bossFaehigkeiten: B.FAEHIGKEITEN, bossZeiten: B.BOSS_TIMES, bossGrenzen: B.BOSS_LIMITS,
  },
  npcs: {
    npcs: N.STANDARD_NPCS, begegnungen: N.STANDARD_BEGEGNUNGEN,
    overnightNpcs: OI.OVERNIGHT_NPCS, overnightBegegnungen: OI.OVERNIGHT_BEGEGNUNG_STANDARD, overnightBegegnungenDef: OI.OVERNIGHT_BEGEGNUNGEN,
    funktionen: N.NPC_FUNKTIONEN, funktionNamen: N.NPC_FUNKTION_NAMEN, waehrungen: N.NPC_WAEHRUNGEN, wareArten: N.NPC_WAREN_ART_NAMEN,
    zeitpunkte: N.NPC_ZEITPUNKTE, zeitpunktNamen: N.NPC_ZEITPUNKT_NAMEN, haeufigkeiten: N.NPC_HAEUFIGKEITEN, haeufigkeitNamen: N.NPC_HAEUFIGKEIT_NAMEN,
    voraussetzungen: N.NPC_VORAUSSETZUNGEN, grenzen: N.NPC_LIMITS,
  },
  charaktere: {
    helden: heroStarts, heldenIds: H.HERO_IDS, combat: H.COMBAT, intWirkung: H.INT_WIRKUNG, agiWirkung: H.AGI_WIRKUNG,
    levelWachstum: H.COMBAT.levelGrowth, perkHeldenWerte: H.PERK_HERO, mutationsHeldenWerte: H.PART_HERO, gmHeldenWerte: H.GM_HERO, kite: H.KITE,
    attribute: H.ATTR_UP, attributeIds: H.ATTR_IDS, attributWahl: H.ATTR_WAHL, zufallsPlus: H.ZUFALL_PLUS, perks: D.PERKS,
    fabrikBlob: BP.FACTORY_BLOB, blobMods: BP.BLOB_MODS, blobModWerte: BP.BLOB_MOD, blobLookFelder: BP.LOOK_FIELDS, blobStatFelder: BP.STAT_FIELDS,
    blobFaehigkeitenFelder: BP.ABILITY_FIELDS, blattGrenzen: { partMax: BP.PART_MAX, perkMax: BP.PERK_MAX },
    ablauf: clone(H.ABLAUF), expeditionBonus: { dna: 50, kristalle: 5 }, spielModi: { expedition: 'Expedition', einzelmission: 'Einzelmission' },
    dnaBelohnungen: DNA.DNA_BELOHNUNG, dnaQuellen: DNA.DNA_QUELLEN, sterneZeit: { proKampf: GX.ZEIT_PRO_KAMPF, bossZusatz: GX.ZEIT_BOSS_ZUSATZ },
  },
  erfahrung: {
    maxLevel: D.MAX_LEVEL, xpBasis: D.XP_BASIS, xpSteps: D.XP_STEPS, werksKonfiguration: erfahrungCfg, grenzen: E.ERFAHRUNG_LIMITS,
    gegnerKlassen: E.GEGNER_KLASSEN, klassenNamen: E.KLASSEN_NAMEN, klassenXpWerk: E.KLASSEN_XP_WERK, lebensFaktorNachLevel: E.HP_BY_LEVEL,
    schwierigkeitsGrade: E.GRAD_LISTE, gradNamen: E.GRAD_NAMEN, kurvenTabelle: kurve, formel: 'Bedarf Level L -> L+1 = basis + linear×(L-1) + quadratisch×(L-1)^2',
    gegnerSchadenNachLevel: [0.55, 0.55, 0.75, 0.9, 1.05, 1.2, 1.35, 1.5, 1.65, 1.8, 1.95],
  },
  sternshopUndErfolge: {
    shopMaxRang: SW.SHOP_MAX_RANG, shopWerteJeRang: SW.SHOP_WERTE, shopStandardKosten: SW.SHOP_STANDARD_KOSTEN, shopStats: SW.SHOP_STATS,
    erfolge, erfolgSeltenheiten: ER.SELTENHEITEN, erfolgKategorien: ER.KATEGORIEN, erfolgArtenZahl: ER.ARTEN_ZAHL, erfolgMaxTeile: ER.MAX_TEILE,
    galaxies: { standard: GX.GALAXIEN_STANDARD, plusZiele: GX.ZUSATZ_ZIELE, plusRegeln: GX.ZUSATZ_REGELN, grade: GX.GRAD_INFO, zielInfo: GX.ZIEL_INFO, zeitProKampf: GX.ZEIT_PRO_KAMPF, zeitBossZusatz: GX.ZEIT_BOSS_ZUSATZ },
  },
  balancing: {
    healCd: D.HEAL_CD, healAmount: D.HEAL_AMOUNT, splitCd: D.SPLIT_CD, splitTime: D.SPLIT_TIME,
    safety: SIM.SAFETY, ring: SIM.RING, bossMoves: SIM.BOSS_MOVES, encounter: SIM.ENCOUNTER, groundEffect: SIM.GROUND_EFFECT,
    stationsBoss: SIM.STATION_BOSS, poiWave: SIM.POI_WAVE, alphaGrenzen: D.STATION_LIMITS,
    heldenKampf: HK.heroValues(H.HEROES.uma, { blob: BP.FACTORY_BLOB, perks: { ...BP.FACTORY_BLOB.perks } as Record<D.PerkId, number>, level: 1, parts: new Map(), flying: false }),
  },
};

const out = 'UMA_Blob_Masterdata.json';
writeFileSync('public/UMA_Blob_Masterdata.json', JSON.stringify(master, null, 2) + '\n', 'utf8');
writeFileSync(out, JSON.stringify(master, null, 2) + '\n', 'utf8');
console.log(`geschrieben: ${out}`);
console.log('Skilltree:', skills.length, 'UMAs:', Object.keys(species).length, 'Mutationen:', Object.keys(parts).length, 'Artefakte:', Object.keys(artefakte).length, 'Stationen:', stationen.length, 'Erfolge:', erfolge.length);
