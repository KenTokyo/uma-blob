/** Isolierter Speicher, echte Konfigurationswerte und Testkampf-Sim. */
import assert from 'node:assert/strict';
import { installDom } from './minidom.mts';
import type { SternVersuch } from '../src/game/fortschritt.ts';

const { store } = installDom({ storage: true });
for (const id of ['evolution','dna','erfolge','stationen','mutationstheorie','testkampf','planetenversuch'])
  store.set('ab.'+id+'.v1','{"probe":17}');
store.set('ab.sternshop.v1','{"version":1,"raenge":{"schaden":4}}');
store.set('ab.freischalt.v1','{"punkte":27,"galaxienOffen":{"extremis":true}}');
const vorher = new Map(store), writes: string[] = [];
for (const id of ['setItem','removeItem'] as const) {
  const alt = localStorage[id].bind(localStorage);
  localStorage[id] = (k: string,v: string) => { writes.push(k); alt(k,v); };
}
const F = await import('../src/game/fortschritt.ts');
const T = await import('../src/game/testkampf.ts');
const S = await import('../src/game/sternshopWerte.ts');
const E = await import('../src/game/evolution.ts');
const { SKILL_PUNKTE, punktKosten, punkteDna } = await import('../src/game/skilltree/werte.ts');
const { ERFOLGE } = await import('../src/game/erfolge.ts');
const { HERO_IDS, HEROES } = await import('../src/game/helden.ts');
const { Sim } = await import('../src/game/sim.ts');
const { currentBlob } = await import('../src/game/blobprofile.ts');
const { currentPlanets } = await import('../src/game/planetprofile.ts');
const { stationenGm } = await import('../src/game/stationen.ts');
const spiel = () => [currentBlob(), currentPlanets(), stationenGm(), S.SHOP_WERTE, HEROES, SKILL_PUNKTE];
const original = structuredClone(spiel());
const nah = (x: number,y: number) => assert.ok(Math.abs(x-y)<1e-6, x+' statt '+y);
const i = F.inventur();
assert.equal(i.shop.length,10);
for (const { id } of S.SHOP_STATS) {
  const s = i.shop.find(x => x.id === id)!;
  assert.equal(s.waehrung,'Sterne');
  assert.equal(s.raenge.length,S.SHOP_MAX_RANG);
  for (const r of s.raenge) {
    assert.equal(r.voraus,r.rang-1);
    assert.equal(r.preis,S.rangKosten(id,r.voraus));
    nah(r.bonus,S.SHOP_WERTE[id]*r.rang);
  }
}
assert.equal(i.dna.max,250);
assert.equal(i.dna.von,E.EVO_KNOTEN.reduce((n,k) => n+k.rang,0));
assert.equal(i.dna.punkte.length,SKILL_PUNKTE.max);
assert.equal(i.dna.kosten,punkteDna(250));
assert.equal(i.dna.kosten,316250);
assert.equal(i.dna.kostenB,581000);
for (const p of i.dna.punkte) {
  assert.equal(p.preis,punktKosten(p.rang-1));
  assert.equal(p.preisB === p.preis,p.rang <= 50);
}
assert.equal(i.knoten.length,E.EVO_KNOTEN.length);
for (const k of E.EVO_KNOTEN) {
  const z = i.knoten.find(x => x.id === k.id)!;
  assert.equal(z.max,k.rang);
  assert.equal(z.implementiert,k.implementiert);
  assert.equal(z.raenge.length,k.rang);
  assert.ok(z.raenge.every(r => r.preis === 1 && r.wirkung && r.voraus === r.rang-1));
  assert.deepEqual(z.voraus.map(v=>v.stufe),k.art === 'hybrid' ? [k.schwelle,k.schwelle] : k.voraus.map(v=>v.rang));
  assert.equal(!!k.effekt && Object.keys(k.wirkung).length>0,false,'Doppelte Wirkung prüfen '+k.id);
}
assert.equal(i.groessterVorteil.wert,'ruestung');
nah(i.groessterVorteil.faktor,2.5);
assert.ok(i.doppelwirkung.length>=4);
assert.deepEqual(i.blobs.map(b=>b.id),HERO_IDS);
for (const b of i.blobs) {
  assert.deepEqual(b.ersterPunktFrei,b.vorher);
  assert.ok(b.ersterKnoten.hp>b.vorher.hp);
  assert.equal(b.einzeln.length,10);
  const h = HEROES[b.id].stats;
  assert.equal(b.vorher.hp,h.hp);
  assert.equal(b.ersterRang.hp,h.hp+5);
  assert.equal(b.maximal.hp,Math.round((h.hp+50)*(1+i.dna.boni.leben)));
  nah(b.maximal.agi,(h.agi+10)*(1+i.dna.boni.agi));
  nah(b.maximal.str,(h.str+5)*(1+i.dna.boni.str));
  nah(b.maximal.int,(h.int+5)*(1+i.dna.boni.int));
  nah(b.maximal.armour,5+i.dna.boni.panzer);
  assert.equal(b.maximal.treffer,1);
  assert.equal(b.maximalB.treffer,2);
  assert.deepEqual([b.vorher.heal,b.maximal.heal,b.maximal.wirksam,b.maximal.rest],[50,66,10,56]);
  nah(b.maximal.biomasse,1.68);
}
const [,pip,bork] = i.blobs;
assert.deepEqual([pip.vorher.agi,pip.ersterRang.agi,pip.nurShop.agi,pip.maximal.agi],[16,17,26,31.018]);
nah(pip.kreuztermAgi,1.93);
nah(pip.nurShop.atk,pip.vorher.atk);
assert.deepEqual([bork.vorher.schild,bork.ersterRang.schild,bork.maximal.schild,bork.maximal.hp],[39,41,89,282]);
const k = { ...T.testkampfOptionen().standard, seed: 13, anzahlSeeds: 1, blob: 'uma', profil: 'D', schwierigkeit: 'normal' } as const;
const sim = new Sim(13,T.testkampfSimOptionen(k,'bork',T.testprofile()[3]));
sim.main.hp -= 10;
assert.ok(sim.heal());
nah(sim.bilanz.geheilt,10);
nah(sim.skill!.schildVon(sim.main.id),bork.maximal.biomasse);
assert.equal(sim.main.max,bork.maximal.hp);

const budget = F.sternbudget();
assert.equal(budget.planeten.length,15);
assert.equal(budget.proPlanet,9);
assert.equal(budget.planetensterne,135);
assert.equal(budget.erfolge.length,ERFOLGE.length);
assert.equal(budget.kosten,1100);
assert.equal(budget.erreichbar,135+budget.erfolgssterne);
assert.ok(budget.ungeprueft.some(e=>e.id==='splitwin'));
assert.ok(budget.ungeprueft.some(e=>e.id==='meisterAlle'));
assert.ok(budget.erfolge.some(e=>e.id==='sammler100' && e.erreichbar));
assert.equal(budget.erfolgssterne+budget.ungepruefteSterne,ERFOLGE.reduce((s,e)=>s+e.sterne,0));
assert.equal(budget.rest-budget.fehlbetrag,budget.erreichbar-budget.kosten);
assert.equal(budget.eigenbedarf.length+budget.ausschluesse.length,0);
const knapp = F.sternbudget({ ausschluesse: [['landung','stage1']], benoetigt: Object.fromEntries(ERFOLGE.filter(e=>e.id.startsWith('meister_')).map(e=>[e.id,e.id])) });
assert.equal(knapp.ausschluesse.length,2);
assert.ok(knapp.eigenbedarf.length>0 && knapp.fehlbetrag>0 && knapp.empfehlung.includes('Rangkosten'));
const lauf: SternVersuch = { planet:'moosmond', grad:'leicht', modus:'planet', abgeschlossen:true, kampfzeit:120, werte:{ bossHeilungen:1 } };
const spaet = { ...lauf, kampfzeit:1000, werte:{ bossHeilungen:0, heilungen:2 } };
const eins = F.sternziele(lauf), zwei = F.sternziele(spaet,JSON.parse(JSON.stringify(eins.erreicht)));
assert.deepEqual([eins.neueSterne,zwei.neueSterne,F.sternziele(lauf,zwei.erreicht).neueSterne],[2,1,0]);
assert.equal(F.sternziele({ ...lauf, modus:'einzelboss' }).neueSterne,0);
assert.equal(F.sternziele({ ...lauf, abgeschlossen:false }).neueSterne,0);
assert.equal(F.sternziele({ ...lauf, werte:{} }).neueSterne,2);
assert.equal(F.sternziele(lauf,[],{zeitlimit:30}).neueSterne,1);
const normal = F.sternziele({ ...lauf, grad:'normal' });
assert.equal(F.sternziele({ ...lauf, grad:'mittel' },normal.erreicht).neueSterne,0);
let erreicht: string[] = [];
for (const planet of budget.planeten) for (const grad of ['leicht','normal','schwer'] as const)
  erreicht = F.sternziele({ ...lauf, planet, grad },erreicht,{ zeitlimit:120, zusatz:()=>true }).erreicht;
assert.equal(erreicht.length,135);

const p = F.fortschrittProjektion();
assert.equal(p.kurven.length,4);
for (const c of p.kurven) {
  assert.deepEqual(c.projektion.map(x=>x.stunden),[1,10,25,50,100,150,200]);
  assert.ok(c.schnell<c.bisGrenze && c.bisGrenze<c.langsam);
  assert.ok(c.projektion.every(x=>x.punkte<=250 && x.shopraenge<=100 && x.guthaben+x.ausgegeben===x.sterne && x.planetensterne===0));
  assert.equal(c.projektion.at(-1)!.sterne,185);
}
assert.ok(p.kurven[1].bisGrenze<200 && p.kurven[3].bisGrenze>200);
const fix = F.fortschrittProjektion({
  proben:[{ siege:1,niederlagen:1,kampfsekunden:3600,wahlen:0,dna:100 }],
  sekundenJeStart:0, claims:['win','win','evo250','splitwin'].map(id=>({id,stunde:1})),
  versuche:[lauf,spaet,lauf,{...lauf,modus:'einzelboss' as const}].map(lauf=>({lauf,stunde:1})),
});
for (const c of fix.kurven) {
  const x = c.projektion[0];
  assert.equal(x.dna,100*c.tempo+30+100);
  assert.equal(x.planetensterne,3);
  assert.equal(x.sterne,6);
  assert.equal(x.shopraenge,6);
  assert.equal(x.guthaben,0);
  assert.equal(c.bisGrenze,Math.round((c.kosten-130)/c.dnaProStunde*10)/10);
}
assert.equal(F.fortschrittProjektion({proben:[]}).kurven[0].bisGrenze,'unbekannt');
assert.ok(F.overnight02Aenderungen().every(x=>x.alt>0 && x.neu>0 && x.grund));
assert.equal(F.overnight02Stand(true),'A');
assert.equal(F.setzeOvernight02('B'),false);
assert.equal(writes.length,0);
for (const kaputt of ['{','{"version":2,"variante":"B"}','{"version":1,"variante":true}']) {
  store.set(F.OVERNIGHT02_KEY,kaputt);
  assert.equal(F.overnight02Stand(true),'A');
}
for (const v of ['B','A'] as const) {
  assert.ok(F.setzeOvernight02(v,true));
  assert.equal(F.overnight02Stand(true),v);
  assert.equal(F.overnight02Stand(),'A');
  assert.deepEqual(F.fortschrittProjektion().kurven.map(x=>x.projektion),p.kurven.map(x=>x.projektion));
}
assert.ok(p.ersterKauf.dnaProStartversuch.every(d=>d>=p.ersterKauf.preisPunkt));
assert.ok(p.ersterKauf.sterneBeimStart>=p.ersterKauf.preisHp);
const ab = F.vergleicheAB(k)[0];
assert.equal(ab.A.seed,ab.B.seed);
assert.ok(ab.A.maxHp>ab.B.maxHp);
const job = new T.TestkampfLauf(k);
while (!job.schritt(50)) {}
const echt = job.ergebnis().laeufe.find(x=>!x.probelauf)!;
assert.equal(ab.A.status,echt.status);
nah(ab.A.kampfzeit,echt.kampfzeit);
assert.deepEqual(ab.A.schaden,echt.schadenJeQuelle);
const start = F.vergleicheAB({...k,profil:'A'})[0];
assert.equal(start.A.dna,22);
assert.deepEqual(start.B,{...start.A,variante:'B'});
assert.deepEqual(spiel(),original);
assert.ok(writes.every(x=>x===F.OVERNIGHT02_KEY));
store.delete(F.OVERNIGHT02_KEY);
assert.deepEqual(store,vorher);
console.log('Fortschritt grün',budget.erreichbar,'Sterne für',budget.kosten,'Kosten. Stunden A/B 1× und 2×',p.kurven.map(x=>x.bisGrenze),'Seed 13 UMA D',ab.A.kampfzeit,ab.B.kampfzeit);
