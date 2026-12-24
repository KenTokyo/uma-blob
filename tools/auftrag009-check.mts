/** Auftrag 009/010 Kernprüfung: Monster→Mutationen, Schimmer-Teile/Effekte, Sets/Synergien erst nach Nutzung,
 *  Angebote nur aus Wellen-Monstern, Herkunft, Mutationstheorie-Reiter (verdeckt/„1/3“/vollständig) und Angriffsart. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installDom } from './minidom.mts';
registerHooks({ load(url, ctx, next) { if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }; if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true }; return next(url, ctx); } });
let bad = 0, good = 0;
const ok = (c: boolean, m: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${m}`); };
const dom = installDom({ fine: true, storage: true });
const { PARTS, BASE_SPECIES } = await import('../src/game/data.ts');
type PartId = keyof typeof PARTS;
const T = await import('../src/game/monsterMutations.ts');
const { Sim } = await import('../src/game/sim.ts');
const { listeHtml, archivHtml } = await import('../src/ui/archiv.ts');
const { levelCardHtml, levelCard } = await import('../src/ui/hud.ts');
const D = await import('../src/game/data.ts');
ok(Object.keys(T.MONSTER_MUTATIONEN).length === 9 && T.MONSTER_MUTATIONEN.zwick.includes('schere') && T.MONSTER_MUTATIONEN.spucker.includes('sporen') && T.MONSTER_MUTATIONEN.schimmerfalter.includes('schimmerfluegel') && T.MONSTER_MUTATIONEN.schimmerlaeufer.includes('schimmerbeine') && T.MONSTER_MUTATIONEN.schimmerkriecher.includes('schimmerfuehler'),
  'Monster→Mutationen: bestehende Zuordnungen bleiben, drei Schimmer-Arten vergeben die Schimmer-Teile');
ok(['schimmerfluegel', 'schimmerbeine', 'schimmerfuehler'].every((p) => !!PARTS[p as PartId]) && !!BASE_SPECIES.schimmerfalter && !!BASE_SPECIES.schimmerlaeufer && !!BASE_SPECIES.schimmerkriecher,
  'Schimmer-Mutationen und -Monster stehen in den zentralen Daten');
T.ladeTheorie(dom.localStorage as never); T.theorieZurueck();
const sim = new Sim(7, { hero: 'uma' });
sim.parts.set('schimmerfluegel', 1); sim.parts.set('schimmerbeine', 1);
T.pruefeTheorie(sim);
const half = T.theorieStand(); ok(half.teile.includes('schimmerfluegel') && half.teile.includes('schimmerbeine') && !half.sets.includes('schimmer-set'), 'unvollständiges Set: Teile gemerkt, Set noch nicht abgeschlossen');
const halfHtml = listeHtml('theorie', undefined, null); ok(!halfHtml.includes('Schimmer-Set') && halfHtml.includes('2/3') && halfHtml.includes('Set in Arbeit') && !halfHtml.includes('Giftspur:'), 'Mutationstheorie zeigt bei 2/3 nur Fortschritt, keinen Spoiler');
const starsBefore = (() => { try { return JSON.parse(localStorage.getItem('ab.freischalt.v1') ?? '{}').punkte ?? 0; } catch { return 0; } })();
sim.parts.set('schimmerfuehler', 1); T.pruefeTheorie(sim);
const full = T.theorieStand(); const starsAfter = (() => { try { return JSON.parse(localStorage.getItem('ab.freischalt.v1') ?? '{}').punkte ?? 0; } catch { return 0; } })();
ok(full.sets.includes('schimmer-set') && full.erfolge.includes('Schimmer-Set') && starsAfter === starsBefore + 1, 'Schimmer-Set vollständig: Erfolg und genau 1 Stern');
T.pruefeTheorie(sim); ok((() => { try { return JSON.parse(localStorage.getItem('ab.freischalt.v1') ?? '{}').punkte ?? 0; } catch { return 0; } })() === starsAfter, 'Set-Erfolg belohnt kein zweites Mal');
const fullHtml = listeHtml('theorie', undefined, null); ok(fullHtml.includes('Schimmer-Set') && fullHtml.includes('Schimmerflügel') && fullHtml.includes('Schimmerbeine') && fullHtml.includes('Schimmerfühler'), 'vollständiges Set zeigt Name, Teile und Wirkung');
// Synergie erst nach Nutzung
const sy = new Sim(7, { hero: 'uma' }); sy.parts.set('schere', 1); sy.parts.set('stirnauge', 1); T.pruefeTheorie(sy);
ok(T.theorieStand().synergien.includes('schere+stirnauge') && listeHtml('theorie', undefined, null).includes('Schere + Stirnauge'), 'genutzte Synergie wird freigeschaltet und in der Mutationstheorie gezeigt');
// Herkunft & Minimaltext auf der Karte
const card = new Sim(7, { hero: 'uma' });
const html = levelCardHtml(levelCard({ kind: 'neu', part: 'schimmerbeine' }, card, (p) => `${p}.png`), 0, 'neu');
ok(html.includes('von Schimmerläufer') && html.includes('class="art-badge"') && !html.includes('class="ability"') && !html.includes('class="synergie"'), 'Auswahlkarte: Herkunft „von Schimmerläufer“, kurze Kennzeichnung, keine langen Erklärungen');
// Angebote nur aus Wellen-Monstern
const s = new Sim(7, { hero: 'uma', ablauf: true }); s.wahl = 'mutation'; s.parts.set('schere', 1); s.parts.set('panzer', 1); s.parts.set('fuehler', 1); s.parts.set('sporen', 1);
const allowed = s.allowedMutations();
ok(allowed.size > 0 && s.wahlOffers().every((o) => o.kind !== 'neu' || allowed.has(o.part)), 'Mutationsangebote nur aus Mutationen der Monster in den Wellen');
// Angriffsart
ok((Object.keys(PARTS) as PartId[]).every((p) => !!T.ANGRIFF_ART[p]) && T.ANGRIFF_ART.fluegel.schaden === 'nutzen' && T.ANGRIFF_ART.schere.schaden === 'physisch' && T.ANGRIFF_ART.sporen.schaden === 'psychisch' && T.ANGRIFF_ART.schere.angriff === 'nahkampf' && T.ANGRIFF_ART.sporen.angriff === 'fernkampf',
  'jede Mutation hat Schadensart und Angriffsart; Nutzen-Teile ohne Schaden');
const theorieHtml = archivHtml('theorie', undefined, null);
ok(theorieHtml.includes('data-tab="theorie"') && theorieHtml.includes('Mutationstheorie') && theorieHtml.includes('Lehre') && theorieHtml.includes('Physisch') && theorieHtml.includes('Nahkampfangriff'), 'Mutationstheorie-Reiter im UNA-Forschungsbuch mit Lehre und Angriffsart');
console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
