/** Overnight 02/2a – Rechenblatt für Balancing > Fortschritt.
 * Keine Konten laden, keine Käufe auslösen. Nur setzeOvernight02 schreibt,
 * ausschließlich die Auswahl der Testkurve. A/B sind Preis-/Wirkungsvarianten,
 * unabhängig von den Ausbauständen A–D des Testkampfs. */
import { FACTORY_BLOB } from './blobprofile.ts';
import { HERO_IDS, HEROES, COMBAT, type HeroId } from './helden.ts';
import { heroValues, intFaktor } from './heldenkampf.ts';
import { SHOP_STATS, SHOP_WERTE, SHOP_MAX_RANG, leereRaenge, rangKosten, type ShopRanks } from './sternshopWerte.ts';
import { EVO_KNOTEN, evoBoni, evoSumme, vorausStand, vorausErfuellt, wirkungText, ZWEIGE, type EvoStand } from './evolution.ts';
import { skillProfil } from './skilltree/lauf.ts';
import { SKILL_WERTE, SKILL_PUNKTE, punktKosten, punkteDna } from './skilltree/werte.ts';
import { ERFOLGE, laufWerte, MUTATION_IDS, sanitizeErfolge, leererLauf, meisterZiel } from './erfolge.ts';
import { DNA_BELOHNUNG } from './dna.ts';
import { PLANET_IDS } from './planetprofile.ts';
import { stationenVon, stationLaufById, planetAktiv } from './stationen.ts';
import { GRAD_IDS, ZIEL_IDS, ZIEL_INFO, galaxienListe, zusatzZielFuer, zeitlimitFuer,
  zusatzErfuellt, zusatzErsatzErfuellt, type ZusatzWerte, type ZielId } from './galaxien.ts';
import { SETS, MONSTER_MUTATIONEN } from './monsterMutations.ts';
import { PARTS, type PartId } from './data.ts';
import { GEGNER_TYPEN } from './gegnertypen.ts';
import { Sim } from './sim.ts';
import { naechsteWahl } from './ablauf.ts';
import { testkampfSimOptionen, testprofile, type TestkampfKonfig, type Testprofil } from './testkampf.ts';

export type Variante = 'A' | 'B';
export const OVERNIGHT02_KEY = 'ab.overnight02.v1';
type Speicher = Pick<Storage, 'getItem' | 'setItem'>;
function speicher() { try { return globalThis.localStorage ?? null; } catch { return null; } }

/** Außerhalb des Testmodus gilt immer A, auch bei gespeichertem B.
 * Ränge und Guthaben sind Eingaben der Rechnung und nie Teil des Schalters. */
export function overnight02Stand(testmodus = false, store: Speicher | null = speicher()): Variante {
  if (testmodus !== true) return 'A';
  try {
    const d = JSON.parse(store?.getItem(OVERNIGHT02_KEY) ?? 'null');
    return d?.version === 1 && d.variante === 'B' ? 'B' : 'A';
  } catch { return 'A'; }
}
export function setzeOvernight02(variante: Variante, testmodus = false, store: Speicher | null = speicher()) {
  if (testmodus !== true || !store || (variante !== 'A' && variante !== 'B')) return false;
  try {
    store.setItem(OVERNIGHT02_KEY, JSON.stringify({ version: 1, variante }));
    return overnight02Stand(true, store) === variante;
  } catch { return false; }
}

const summe = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const max = SKILL_PUNKTE.max;
const flachB = { maxHp: 3, schaden: 0.3, beweglichkeit: 0.3, ruestung: 0.3 };
/** Effektive Rangäquivalente nur für heroValues/Sim. Die bezahlten Ränge
 * bleiben ganzzahlig. Kein Ändern der globalen SHOP_WERTE nötig. */
function effektiv(shop: ShopRanks, variante: Variante) {
  const r = { ...shop };
  if (variante === 'B') for (const id of Object.keys(flachB) as (keyof typeof flachB)[])
    r[id] *= flachB[id] / SHOP_WERTE[id];
  return r;
}

/** Wie Testkampf.tick, mit zusätzlicher Erfassung der wiederholbaren DNA.
 * Ein frischer Sim je Seite. Keine Probeläufe oder gespeicherten Resultate
 * in der Wertung. Aufrufer können z.B. die Konfiguration eines Eintrags
 * inkl. Seed übergeben. Synchron, für längere Serien je Seed aufrufen. */
function messe(k: TestkampfKonfig, held: HeroId, p: Testprofil, seed: number, variante: Variante) {
  const optionen = testkampfSimOptionen(k, held, p);
  if (optionen.shop) optionen.shop = effektiv(optionen.shop, variante);
  const s = new Sim(seed, optionen);
  let wahlen = 0;
  kampf: for (let i = 0; i < 18600 && !s.over && s.time < 300 - 1e-9; i++) {
    const vor = s.time;
    s.step(1 / 60);
    if (s.over || s.time <= vor) break;
    if (!k.automatik) {
      if (s.wahl || s.pending) break;
    } else {
      while (s.wahl || s.pending > 0) {
        const art = naechsteWahl(s) === 'level' ? null : s.wahl, n = s.pending;
        const karte = (art ? s.wahlOffers() : s.offers())[0];
        if (karte) s.choose(karte);
        else if (art) s.skipWahl();
        else break kampf;
        wahlen++;
        if (art ? s.wahl : s.pending >= n) break kampf;
      }
      if (s.main.hp < 0.4 * s.main.max && s.healCd <= 0) s.heal();
      if (s.specialReady && s.enemies.some(e => e.alive && e.hp > 0 && !e.dummy && (!e.poi || e.aggro || s.focus === e.id))) s.useSpecial();
    }
    s.events.length = 0;
  }
  const w = laufWerte(s);
  return { variante, seed, held, profil: p.id, status: w.win ? 'sieg' : s.over ? 'niederlage' : s.time >= 300 - 1e-9 ? 'zeitlimit' : 'stillstand',
    kampfzeit: w.time, restHp: s.main.hp, maxHp: s.main.max, wahlen, dna: w.dna, kills: w.kills,
    level: w.level, spezial: w.special, heilungen: w.heals, knapp: w.healLows, teile: w.owned, schaden: w.damage };
}
export function vergleicheAB(k: TestkampfKonfig) {
  const profile = testprofile().filter(p => k.profil === 'alle' || p.id === k.profil);
  const seeds = Array.from({ length: Math.min(20, k.anzahlSeeds) }, (_, i) => k.seed + i);
  return HERO_IDS.filter(h => k.blob === 'alle' || k.blob === h).flatMap(held => profile.flatMap(p =>
    seeds.map(seed => ({ held, profil: p.id, seed, A: messe(k, held, p, seed, 'A'), B: messe(k, held, p, seed, 'B') }))));
}

// -------------------------------------------------- Preise und Wirkungen
const stufenB = [1, 1.3, 1.6, 1.9, 2.2];
function preis(i: number, variante: Variante) {
  const f = variante === 'B' ? stufenB[Math.min(stufenB.length - 1, Math.floor(i / 50))] : 1;
  return Math.round(punktKosten(i) * f);
}
export function overnight02Aenderungen() {
  const gruende = {
    maxHp: 'PIP erhält allein 50 auf 80 HP. Bei BORK wächst zusätzlich die Festung.',
    schaden: 'Erhöht STR und AGI vor den Talentprozenten. Zwei Shopwerte verstärken PIPs Schuss.',
    beweglichkeit: 'Zusammen mit Schaden 10 auf 16 AGI, auch für PIPs Salve. Ziel zusammen +6.',
    ruestung: '5 Rüstung mindern jeden normalen 5er-Treffer auf 2, mit Baum sogar auf 1.',
  };
  return [
    ...(Object.keys(flachB) as (keyof typeof flachB)[]).map(id => ({
      id, name: SHOP_STATS.find(s => s.id === id)!.name + ' je Rang', alt: SHOP_WERTE[id], neu: flachB[id], grund: gruende[id],
    })),
    ...stufenB.map((neu, i) => ({ id: 'dna' + i, name: 'DNA-Faktor für Punkt ' + (50*i+1) + '–' + Math.min(max, 50*i+50),
      alt: 1, neu, grund: i ? 'Je 50 Punkte +30 Prozentpunkte auf den A-Preis für mehr als 200 h im 2×-Modell.' : 'Einstieg schon nach dem ersten Stationssieg möglich.' })),
  ];
}
const reihe = (n: number) => Array.from({ length: n }, (_, i) => i);
function shopListe() {
  return SHOP_STATS.map(s => ({
    id: s.id, name: s.name, waehrung: 'Sterne', max: SHOP_MAX_RANG, wirkung: s.proRang, text: s.text,
    raenge: reihe(SHOP_MAX_RANG).map(i => ({ rang: i+1, voraus: i, preis: rangKosten(s.id, i)!,
      bonus: SHOP_WERTE[s.id] * (i+1), bonusB: (s.id in flachB ? flachB[s.id as keyof typeof flachB] : SHOP_WERTE[s.id]) * (i+1) })),
  }));
}
function stand(verbraucht: Record<string, number>, punkte = summe(Object.values(verbraucht))): EvoStand {
  return { version: 2, verbraucht, punkte };
}
/** Level 1, keine temporären Effekte. Festung ohne situativen Boost/Echo.
 * Modelltreffer vor BORKs separater Reduktion, keine Tick-/Gift-Schäden.
 * Heilprobe bei genau 10 fehlenden HP und leerem Biomasseschild. */
function werte(id: HeroId, shop: ShopRanks, s: EvoStand) {
  const h = HEROES[id], evo = evoBoni(s), skills = skillProfil(s);
  const v = heroValues(h, { blob: FACTORY_BLOB, perks: { ...FACTORY_BLOB.perks }, level: 1, flying: false, parts: new Map(), shop, evo });
  const int = intFaktor(h, v);
  const schild = Math.round((h.special.shieldShare ?? 0) * v.hp * int.spezial);
  const wirksam = Math.min(10, v.heal), rest = v.heal - wirksam;
  const deckel = skills.biomasse ? v.hp * SKILL_WERTE.biomasse.maxAnteil : 0;
  const biomasse = Math.min(deckel, rest * SKILL_WERTE.biomasse.anteil);
  const treffer = Math.max(1, Math.round(5 - v.armour * COMBAT.armourPerPoint));
  const primaer = v[h.primary.scale] * h.primary.power;
  return { ...v, schild, hpMitSchild: v.hp + schild, manaJeSekunde: v.manaRegen * int.mana, spezialFaktor: int.spezial,
    wirksam, rest, biomasse, deckel, treffer, primaer,
    primaerJeSekunde: primaer * v.atk / h.primary.interval * (1 + v.crit * (v.critMul - 1)) };
}

export function inventur() {
  const leer = stand({}), voll = stand({ ...testprofile().find(p => p.id === 'B')!.raenge });
  const erster = EVO_KNOTEN.find(k => k.implementiert && k.wirkung.leben && vorausErfuellt(k, leer))!;
  const eins = stand({ [erster.id]: 1 });
  const shop = shopListe(), alle = leereRaenge(), erste = leereRaenge();
  for (const { id } of shop) { alle[id] = SHOP_MAX_RANG; erste[id] = 1; }
  const blobs = HERO_IDS.map(id => {
    const vorher = werte(id, leereRaenge(), leer);
    const einzeln = shop.map(({ id: wert }) => ({ wert, erster: werte(id, { ...leereRaenge(), [wert]: 1 }, leer),
      maximal: werte(id, { ...leereRaenge(), [wert]: SHOP_MAX_RANG }, leer) }));
    const nurShop = werte(id, alle, leer), nurBaum = werte(id, leereRaenge(), voll), maximal = werte(id, alle, voll);
    return { id, name: HEROES[id].name, vorher, einzeln, ersterRang: werte(id, erste, leer),
      ersterPunktFrei: werte(id, leereRaenge(), stand({}, 1)), ersterKnoten: werte(id, leereRaenge(), eins),
      nurShop, nurBaum, maximal, maximalB: werte(id, effektiv(alle, 'B'), voll),
      kreuztermAgi: maximal.agi - nurBaum.agi - nurShop.agi + vorher.agi,
      zuwachsPrimaerProzent: (maximal.primaerJeSekunde / vorher.primaerJeSekunde - 1) * 100 };
  });
  const vorteile = blobs.flatMap(b => b.einzeln.flatMap(({ wert, maximal: v }) =>
    [{ wert, blob: b.name, kennzahl: 'Primärschaden/s', vorher: b.vorher.primaerJeSekunde, nachher: v.primaerJeSekunde },
     { wert, blob: b.name, kennzahl: 'HP inkl. Festung je 5er-Treffer vor Reduktion', vorher: b.vorher.hpMitSchild / b.vorher.treffer, nachher: v.hpMitSchild / v.treffer }]));
  const groessterVorteil = vorteile.map(x => ({ ...x, faktor: x.nachher / x.vorher })).sort((a,b) => b.faktor - a.faktor)[0];
  const punkte = reihe(max).map(i => ({ rang: i+1, voraus: i, preis: preis(i,'A'), preisB: preis(i,'B') }));
  const knoten = EVO_KNOTEN.map(k => ({
    id: k.id, name: k.name, pfad: k.pfad, max: k.rang, implementiert: k.implementiert, waehrung: 'Skillpunkt',
    voraus: vorausStand(k, leer).map(({ id, name, stufe }) => ({ id, name, stufe })),
    bedingung: k.bedingung, effekt: k.effekt ?? '', text: k.text, werte: { ...k.wirkung },
    raenge: reihe(k.rang).map(i => ({ rang: i+1, voraus: i, preis: 1, wirkung: wirkungText(k,i+1) || k.text })),
  }));
  return { shop, knoten, blobs, groessterVorteil, beispielKnoten: erster.name,
    dna: { max, von: evoSumme(voll).von, waehrung: 'DNA', wirkung: 'Ein freier Skillpunkt', punkte, kosten: punkteDna(max),
      kostenB: summe(punkte.map(p => p.preisB)), testbaum: voll.verbraucht, boni: evoBoni(voll), situativ: skillProfil(voll) },
    doppelwirkung: [
      'DNA kauft nur freie Punkte. Erst die Verteilung wirkt. evoBoni summiert Werte einmal, skillProfil liefert situative Effekte.',
      'PIP bekommt AGI aus Schaden und Beweglichkeit vor dem AGI-Prozentbonus. Schuss und Salve profitieren, das AGI-Tempo hängt nur von Laufwahlen ab.',
      'BORK nutzt HP für Leben und Festung. INT verstärkt die Festung zusätzlich. Rüstung greift vor der separaten Reduktion.',
      'Nur der Heilüberschuss speist Biomasse. Wirksame HP und Schild getrennt zählen. Der Schild ist gedeckelt.',
      'Alle Shopränge zusammen sind ein technischer Belastungstest. NPC-Verbrauchsgüter, Tausch und Laufwahlen sind keine permanenten Werte-Käufe.',
    ] };
}

// -------------------------------------------------- Sternziele
export interface SternVersuch {
  planet: string;
  grad: TestkampfKonfig['schwierigkeit'] | 'mittel';
  modus: 'planet' | 'einzelboss';
  /** Sieg über den Boss nach allen Pflichtstationen. */
  abgeschlossen: boolean;
  kampfzeit: number;
  werte: ZusatzWerte;
}
export interface SternRegel {
  zeitlimit?: number;
  zusatz?: (werte: ZusatzWerte) => boolean;
  text?: string;
}
/** Anders als bei impliziten Nullzählern im Spiel wird ein unbekannter
 * Messwert in der Prognose nie als erfülltes Ziel gewertet. */
function zusatz(planet: string, w: ZusatzWerte) {
  const felder: Record<ReturnType<typeof zusatzZielFuer>['art'], (keyof ZusatzWerte)[]> = {
    bossOhneHeilung: ['bossHeilungen'], gesamtOhneHeilung: ['heilungen'], bossZeit: ['bossKampfzeit'],
    bossRestHp: ['bossHpPct'], bossOhneWiederbelebungRestHp: ['bossHpPct'], ohneWiederbelebungRestHp: ['bossHpPct'],
    bossOhneArtefakt: ['artefakteBoss'], bossMaxArtefakte: ['artefakteBoss'], bossMaxMutationen: ['mutationenBoss'],
    alleKaempfeRestHp: ['minStationHpPct','bossHpPct'], eliteTagNacht: ['eliteTag','eliteNacht'],
    markierteKills: ['markierteKills'], impulszyklen: ['impulszyklen'], wetterphase: ['bossPhase'],
  };
  const bekannt = (k: keyof ZusatzWerte) => Number.isFinite(w[k]) && w[k]! >= 0 && (!k.endsWith('Pct') || w[k]! <= 100);
  return (felder[zusatzZielFuer(planet).art].every(bekannt) && zusatzErfuellt(planet,w))
    || (bekannt('bossHpPct') && zusatzErsatzErfuellt(planet,w));
}
export function sternziele(v: SternVersuch, bisher: readonly string[] = [], regel: SternRegel = {}) {
  const grad = v.grad === 'normal' ? 'mittel' : v.grad;
  const erlaubt = v.modus === 'planet' && GRAD_IDS.includes(grad) && PLANET_IDS.includes(v.planet) && planetAktiv(v.planet);
  const limit = erlaubt ? regel.zeitlimit ?? zeitlimitFuer(v.planet) : 0;
  const sieg = erlaubt && v.abgeschlossen === true;
  const ok: Record<ZielId, boolean> = { sieg, zeit: sieg && v.kampfzeit > 0 && v.kampfzeit <= limit,
    zusatz: sieg && (regel.zusatz ? regel.zusatz(v.werte) : zusatz(v.planet,v.werte)) };
  const ziele = ZIEL_IDS.map(id => {
    const key = [v.planet,grad,id].join(':');
    const status = !erlaubt ? 'In diesem Modus nicht verfügbar' : bisher.includes(key) ? 'Bereits erreicht'
      : ok[id] ? 'Neu verdient' : 'Verfehlt';
    return { id, key, status, text: id === 'zusatz' ? regel.text ?? zusatzZielFuer(v.planet).text : ZIEL_INFO[id].text };
  });
  const neu = ziele.filter(z => z.status === 'Neu verdient').map(z => z.key);
  return { ziele, limit, kampfzeit: v.kampfzeit, neueSterne: neu.length, erreicht: [...new Set([...bisher, ...neu])] };
}

/** Erreichbarkeit aus der aktiven Stationsfolge und den Galaxieschwellen,
 * ohne GM-Öffnungen einzelner Profile. Nur vollständige Planeten zählen. */
function welt() {
  const galaxien = galaxienListe().filter(g => g.aktiv);
  const offen = new Map<string,string[]>();
  for (let i=0; i<galaxien.length; i++) for (const g of galaxien) {
    if (offen.has(g.id) || summe(g.beitragende.map(id => (offen.get(id)?.length ?? 0)*9)) < g.schwelle) continue;
    const liste: string[] = [];
    for (const id of g.planeten) {
      if (!PLANET_IDS.includes(id) || !planetAktiv(id) || !stationenVon(id).some(s => s.typ === 'boss')) break;
      liste.push(id);
    }
    offen.set(g.id,liste);
  }
  const planeten = [...new Set([...offen.values()].flat())];
  const fundorte = new Map<PartId,string>();
  // Wie Sim.wellenArten + wahlOffers: nur Monster der Station und erlaubte Teile.
  for (const id of planeten) for (const d of stationenVon(id)) {
    const s = stationLaufById(d.id);
    if (!s || s.typ === 'npc') continue;
    for (const g of [...s.gegner,...(s.wellenInhalte ?? []).flatMap(w => w.gegner)]) {
      for (const p of MONSTER_MUTATIONEN[GEGNER_TYPEN[g.typ].sp] ?? [])
        if (s.mutationen.includes(p) && !fundorte.has(p)) fundorte.set(p,d.id);
    }
  }
  return { planeten, fundorte, galaxien };
}

/** Zusätzliche dauerhafte Sperren für GM-Szenarien. Gegensätze innerhalb
 * eines Laufs (Heilen/ohne Heilung) sind über mehrere Läufe vereinbar. */
export interface ErfolgsRegeln {
  ausschluesse?: readonly (readonly [string,string])[];
  /** Erforderliche Freischaltung bzw. Kauf, der nur aus der eigenen Prämie finanzierbar wäre. */
  benoetigt?: Record<string,string>;
}
function erfolgsPruefung({ planeten, fundorte }: ReturnType<typeof welt>, regeln: ErfolgsRegeln) {
  // Konstruktiver Nachweis für kumulative Ziele durch wiederholte Einzelmissionen.
  // Bestwerte aus den Moosmond-Proben, keine ausgedachten Level-/Schadensrekorde.
  const c = sanitizeErfolge({});
  const start = planeten.includes('moosmond') && stationenVon('moosmond').some(d => d.id === 'moosmond-1' && d.typ === 'kampf');
  if (start) Object.assign(c, {
    runs: 300, wins: 200, missionWins: 200, bestStages: 1, bestKills: 12, bestSpecial: 1,
    totalSpecial: 25, totalKills: 2400, totalDna: 4400, healedLow: true, healLowCount: 100,
    fastestWin: 19, winsNoHeal: 1, heroRuns: { uma: 100, pip: 100, bork: 100 },
    heroWins: { uma: 70, pip: 70, bork: 60 },
  });
  for (const p of planeten) c.planetsWon[p] = 1;
  for (const [p] of fundorte) {
    // Positive Treffer unter eigener Quellen-ID oder Ausrüstung in 50 Läufen.
    if (PARTS[p].power > 0) c.mutDamage[p] = meisterZiel(p,3);
    else c.mutRuns[p] = meisterZiel(p,3);
  }
  // Separate legale Verteilungen sind dank kostenloser Neuverteilung vereinbar.
  const baum = testprofile()[1];
  const pfade = ZWEIGE.map(z => EVO_KNOTEN.filter(k => k.pfad === z.id && k.implementiert));
  const volle = pfade.filter(ks => {
    const s = stand(Object.fromEntries(ks.map(k => [k.id,k.rang])));
    return s.punkte === 70 && ks.every(k => vorausErfuellt(k,s));
  });
  const hybride = EVO_KNOTEN.filter(k => k.art === 'hybrid' && baum.raenge[k.id]).length;
  const evo: Record<string,number> = { evo1: baum.punkte, evo25: baum.punkte, evo100: baum.punkte, evo250: max,
    pfadVoll: Math.min(volle.length, Math.floor(max/70)), dreiPfade: Math.min(volle.length, Math.floor(max/70)),
    ersterHybrid: hybride, alleHybride: hybride };
  const liste = ERFOLGE.map(e => {
    const braucht = regeln.benoetigt?.[e.id] ?? (e.id.startsWith('planet_') ? e.id.slice(7) : '');
    const eigen = !!braucht && (braucht === e.freischaltung?.id || braucht === e.id);
    const paar = regeln.ausschluesse?.find(p => p.includes(e.id));
    const teil = MUTATION_IDS.find(p => e.id.startsWith('meister_'+p+'_'));
    let grund = 'Kein gesicherter Nachweis', erreichbar = false;
    if (eigen) grund = 'Eigene Belohnung vorausgesetzt';
    else if (paar) grund = 'Dauerhafter Ausschluss: ' + paar.join(' / ');
    else if (e.id === 'splitwin' || e.id === 'split5') grund = 'Teilung im Werkblob deaktiviert';
    else if (teil && !fundorte.has(teil)) grund = 'Kein belegtes Stationsangebot';
    else if (e.kategorie === 'evolution') {
      erreichbar = start && (evo[e.id] ?? 0) >= e.ziel;
      grund = 'Legaler Baum oder kostenlose Neuverteilung';
    } else if (!e.id.startsWith('sammler') && e.wert(leererLauf(),c) >= e.ziel) {
      erreichbar = true;
      grund = teil ? 'Kumulativ über ' + fundorte.get(teil) : 'Stationsziel oder wiederholbarer Zähler, Prämie einmalig';
    }
    return { id: e.id, name: e.name, voraus: e.text, sterne: e.sterne, dna: e.dna ?? 0, ziel: e.ziel, erreichbar, grund, eigen, konflikt: !!paar };
  });
  // Sammler müssen ohne ihren eigenen Claim erreichbar sein.
  let n = liste.filter(e => e.erreichbar).length;
  for (const e of liste.filter(e => e.id.startsWith('sammler')).sort((a,b) => a.ziel-b.ziel)) {
    if (e.eigen || e.konflikt) continue;
    if (n >= e.ziel) { e.erreichbar = true; e.grund = 'Genügend andere Claims'; n++; }
    else e.grund = 'Zu wenige andere Claims';
  }
  return liste;
}

export function sternbudget(regeln: ErfolgsRegeln = {}) {
  const daten = welt(), erfolge = erfolgsPruefung(daten,regeln);
  const proPlanet = GRAD_IDS.length * ZIEL_IDS.length;
  const planetensterne = daten.planeten.length * proPlanet;
  const erfolgssterne = summe(erfolge.filter(e => e.erreichbar).map(e => e.sterne));
  const erreichbar = planetensterne + erfolgssterne;
  const kosten = summe(shopListe().flatMap(s => s.raenge.map(r => r.preis)));
  const ungeprueft = erfolge.filter(e => !e.erreichbar);
  return { planeten: daten.planeten, galaxien: daten.galaxien.map(g => ({ name: g.name, schwelle: g.schwelle, beitragende: [...g.beitragende], planeten: g.planeten.filter(p => daten.planeten.includes(p)) })), proPlanet, planetensterne, erfolgssterne, erreichbar, kosten,
    grade: GRAD_IDS.map(id => id === 'mittel' ? 'normal' : id), ziele: ZIEL_IDS.map(id => ZIEL_INFO[id].text),
    erfolge, ungeprueft, ungepruefteSterne: summe(ungeprueft.map(e => e.sterne)),
    weitereUngeprueft: SETS.map(s => ({ name: s.name, sterne: s.sterne, grund: 'Gleichzeitige Ausrüstung ungeprüft' })),
    ausschluesse: erfolge.filter(e => e.konflikt), eigenbedarf: erfolge.filter(e => e.eigen),
    hinweise: ['Teilung ist im Werkblob aus. Heilung und Sieg ohne Heilung sind in getrennten Läufen möglich.',
      'Kristallgarten ist auch über den Vorgänger zugänglich. Geheimnis 15 ist keine Pflicht.',
      'Alle Hybride verlangt laut Zähler nur zehn. DNA für evo250 erst nach dem Kauf anrechnen.',
      'Planetensterne bleiben dauerhaft. Nur Guthaben ist ausgebbar. NPC-Belohnungen sind nicht eingerechnet.'],
    rest: Math.max(0, erreichbar-kosten), fehlbetrag: Math.max(0,kosten-erreichbar),
    empfehlung: erreichbar < kosten ? 'Zuerst Rangkosten senken, keine wiederholbaren Sternprämien.' : 'Keine Kostensenkung für das Gesamtbudget erforderlich.' };
}

// -------------------------------------------------- Aktive Zeit
export interface Stichprobe {
  siege: number; niederlagen: number; kampfsekunden: number; wahlen: number;
  /** Summe wiederholbarer DNA inkl. Niederlagen, ohne Erstprämien. */
  dna: number;
}
export interface Annahmen {
  proben: Stichprobe[];
  /** Nur für den gemessenen Mix mit seinen konkreten Erfolgszählern. */
  serienClaims: boolean;
  sekundenJeWahl: number;
  sekundenJeStart: number;
  /** Relative Sensitivität der Stundenrate, kein Konfidenzintervall. */
  streuung: number;
  /** Konkrete, eingelöste IDs im Szenario, keine Sterne je Stunde. */
  claims: { stunde: number; id: string }[];
  versuche: { stunde: number; lauf: SternVersuch; regel?: SternRegel }[];
}
export const STUNDEN = [1,10,25,50,100,150,200] as const;
/** Moosmond normal, frischer Werkblob, alle drei Helden, Automatik.
 * Station 1 Seeds 13/14 und Station 7 Seed 13. Wiederholter Mix als
 * offene Annahme. Nur belegte Erfolge der ersten Serie als Standard. */
export const annahmen: Annahmen = {
  serienClaims: true,
  proben: [
    { siege: 6, niederlagen: 0, kampfsekunden: 127.87, wahlen: 25, dna: 157 },
    { siege: 0, niederlagen: 3, kampfsekunden: 145.2, wahlen: 13, dna: 19 },
  ],
  sekundenJeWahl: 3, sekundenJeStart: 5, streuung: 0.25,
  claims: ['landung','kills5','stage1','win','planet_moosmond','boss','ohneHeilung','schnell60','schnell40',
    'heallaw','alleHelden', ...HERO_IDS.map(h => 'char_'+h+'_run')].map(id => ({ stunde: 1, id })),
  versuche: [],
};
const positiv = (x: number) => Number.isFinite(x) && x >= 0 ? x : 0;

/** Günstigster nächster Rang zuerst, Gleichstand in SHOP_STATS-Reihenfolge. */
function einkauf(sterne: number) {
  const raenge = leereRaenge();
  let shopraenge = 0, guthaben = sterne;
  for (;;) {
    let kauf, kosten = Infinity;
    for (const { id } of SHOP_STATS) {
      const n = raenge[id], k = rangKosten(id,n);
      if (n < SHOP_MAX_RANG && k !== null && k <= guthaben && k < kosten) { kauf = id; kosten = k; }
    }
    if (!kauf) break;
    raenge[kauf]++; shopraenge++; guthaben -= kosten;
  }
  return { shopraenge, raenge, guthaben, ausgegeben: sterne-guthaben };
}

export function fortschrittProjektion(eingabe: Partial<Annahmen> = {}) {
  const a = { ...annahmen, ...eingabe }, budget = sternbudget();
  if (eingabe.proben && eingabe.serienClaims === undefined) a.serienClaims = false;
  const siege = summe(a.proben.map(p => positiv(p.siege))), niederlagen = summe(a.proben.map(p => positiv(p.niederlagen)));
  const basis = summe(a.proben.map(p => positiv(p.dna)));
  const kampf = summe(a.proben.map(p => positiv(p.kampfsekunden)));
  const bedienung = (siege+niederlagen)*positiv(a.sekundenJeStart) + summe(a.proben.map(p => positiv(p.wahlen)))*positiv(a.sekundenJeWahl);
  const streuung = Math.min(1,positiv(a.streuung));
  const ereignisse: { stunde: number; sterne: number; dna: number; planet: boolean; id: string; ab: number }[] = [];
  const gueltig = ({ stunde }: { stunde: number }) => Number.isFinite(stunde) && stunde >= 0;
  const sortiere = (x: { stunde: number }, y: { stunde: number }) => x.stunde-y.stunde;
  const claims = new Set<string>();
  for (const { stunde,id } of a.claims.filter(gueltig).sort(sortiere)) {
    const e = budget.erfolge.find(e => e.id === id && e.erreichbar);
    if (!e || claims.has(id) || (id.startsWith('sammler') && claims.size < e.ziel)) continue;
    claims.add(id);
    const ab = id.startsWith('evo') ? e.ziel : id === 'pfadVoll' ? 70 : id === 'dreiPfade' ? 210
      : id === 'ersterHybrid' || id === 'alleHybride' ? max : 0;
    ereignisse.push({ stunde, id, sterne: e.sterne, dna: e.dna, planet: false, ab });
  }
  let erreicht: string[] = [];
  const erste = new Set<string>();
  for (const { stunde,lauf,regel } of a.versuche.filter(gueltig).sort(sortiere)) {
    if (!budget.planeten.includes(lauf.planet)) continue;
    const z = sternziele(lauf,erreicht,regel);
    erreicht = z.erreicht;
    if (!z.neueSterne) continue;
    const dna = erste.has(lauf.planet) ? 0 : DNA_BELOHNUNG.planetensieg;
    erste.add(lauf.planet);
    ereignisse.push({ stunde, id: lauf.planet, sterne: z.neueSterne, dna, planet: true, ab: 0 });
  }

  // Zusätzliche einmalige Claims bei genau wiederholtem Neunerblock.
  // Nur tatsächlich beobachtete Zähler fortschreiben, keine Zielrate.
  function serienPraemien(aktivSekunden: number) {
    if (!a.serienClaims || aktivSekunden <= 0) return [];
    const zaehler: Record<string,number> = {
      laeufer10: 9, laeufer50: 9, laeufer150: 9, siege10: 6, siege50: 6, siege200: 6,
      missionen10: 6, missionen50: 6, killsGesamt100: 92, killsGesamt1000: 92,
      dnaGesamt500: 176, heal10: 3, heal50: 3, specialTotal25: 1,
    };
    for (const h of HERO_IDS) { zaehler['char_'+h+'_win10'] = 2; zaehler['char_'+h+'_win50'] = 2; }
    return budget.erfolge.filter(e => e.erreichbar && !claims.has(e.id) && zaehler[e.id] > 0).map(e => ({
      id: e.id, stunde: Math.ceil(e.ziel / zaehler[e.id])*aktivSekunden/3600,
      sterne: e.sterne, dna: e.dna, planet: false, ab: 0,
    }));
  }

  function kurve(variante: Variante, tempo: number) {
    const aktivSekunden = kampf/tempo + bedienung;
    const dnaProStunde = aktivSekunden > 0 ? basis*3600/aktivSekunden : 0;
    const praemien = [...ereignisse,...serienPraemien(aktivSekunden)];
    const kosten = [0];
    for (let i=0; i<max; i++) kosten.push(kosten[i]+preis(i,variante));
    // Auszahlungen erst nach erfüllter Punktegrenze. Keine Rückfinanzierung
    // von evo250 und keine Multiplikation der Einmalprämien mit der Spielzeit.
    function standNach(stunden: number, rate: number) {
      let dna = Math.floor(rate*stunden), punkte = 0, sterne = 0, planetensterne = 0;
      const offen = new Set(praemien.filter(e => e.stunde <= stunden));
      for (;;) {
        while (punkte < max && dna >= kosten[punkte+1]) punkte++;
        const vorher = offen.size;
        for (const e of offen) if (punkte >= e.ab) {
          dna += e.dna; sterne += e.sterne;
          if (e.planet) planetensterne += e.sterne;
          offen.delete(e);
        }
        if (vorher === offen.size) break;
      }
      return { punkte, dna, frei: dna-kosten[punkte], sterne, planetensterne };
    }
    function dauer(rate: number) {
      if (!(rate > 0)) return 'unbekannt' as const;
      let lo = 0, hi = kosten[max]/rate + 1;
      for (let i=0; i<40; i++) {
        const mitte = (lo+hi)/2;
        if (standNach(mitte,rate).punkte >= max) hi = mitte; else lo = mitte;
      }
      return Math.round(hi*10)/10;
    }
    const projektion = STUNDEN.map(stunden => {
      const s = standNach(stunden,dnaProStunde);
      return { stunden, ...s, ...einkauf(s.sterne) };
    });
    return { variante, tempo, praemien, aktivSekunden, dnaProStunde, kosten: kosten[max], projektion,
      bisGrenze: dauer(dnaProStunde), schnell: dauer(dnaProStunde*(1+streuung)), langsam: dauer(dnaProStunde*(1-streuung)) };
  }
  const landung = ERFOLGE.find(e => e.id === 'landung')!.sterne;
  return { annahmen: a, siege, niederlagen, ereignisse,
    ersterKauf: { sterneBeimStart: landung, preisHp: rangKosten('maxHp',0)!, hp: SHOP_WERTE.maxHp, hpB: flachB.maxHp,
      preisPunkt: punktKosten(0), dnaProStartversuch: [22,22,22,47,22,22], hinweis: 'Erste Landung einlösen. Ein Stationssieg reichte in allen sechs Startproben für Dicke Membran.' },
    kurven: [kurve('A',1), kurve('A',2), kurve('B',1), kurve('B',2)],
    hinweis: 'Bot-Stichprobe, keine Spielerdaten. Bedienzeit, Wiederholungen und Claims sind Szenarien. Shop und Baum laufen parallel. Spätere Sternziele ohne Nachweis bleiben offen.' };
}
