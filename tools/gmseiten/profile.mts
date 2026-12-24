/** Prüfung der GM-Seite „Testprofile & Seed“ (src/ui/gmprofile.ts), aufgerufen von tools/gmseiten-check.mts.
 *  - die reinen Funktionen: Liste bereinigen (Müll fällt weg, höchstens 20, doppelte Namen „(2)“), laden (kaputter Speicher wird bereinigt
 *    zurückgeschrieben), speichern; Beschriftung der Pfade in Alltagsdeutsch, Werte deutsch; jedes Wort der Daten steht in der Tabelle
 *  - Seed: fest (gleich eine Zahl), getippt, ungültig (abgelehnt, nichts geändert), Würfel, zufällig
 *  - Profile: speichern (Name, „(2)“, leerer Name), laden mit Rückfrage stellt die Werte wieder her (Planeten, Seed, Werkstatt), umbenennen
 *    (doppelt/leer abgelehnt, Esc klappt zu), löschen mit Rückfrage, 20 voll → abgelehnt
 *  - Text: ein Profil / alle; Übernehmen von Müll ändert nichts und sagt das, ein Profil und eine Liste kommen bereinigt dazu
 *  - Vergleich: deutsche Beschriftungen, beide Werte (A rosa, B mint), Farbfeld, nach Bereich, Zähler, „Keine Unterschiede“, höchstens 120
 *  - Esc ruft back; danach Ausgangszustand; gmprofile.css: Klammern, jede gq-Klasse gestaltet und benutzt */
import type { Ctx } from '../gmseiten-check.mts';

export async function pruefe(c: Ctx) {
  const P = await import('../../src/game/planetprofile.ts');
  const E = await import('../../src/game/encounters.ts');
  const A = await import('../../src/game/aliens.ts');
  const { BASE_SPECIES, ARTEFACTS } = await import('../../src/game/data.ts');
  const G = await import('../../src/ui/gmprofile.ts');
  const { ok, q, off } = c;
  const klangAb = c.audio.played.length;
  const KEY = G.PROFIL_KEY;
  P.resetPlanets(); P.setSeed(null); E.resetEncounters(); A.resetAll();
  c.store.delete(KEY);

  // ---------------------------------------------------------------- die reinen Funktionen
  ok(KEY === 'ab.testprofile.v1' && G.PROFIL_MAX === 20, 'Profile: Schlüssel ab.testprofile.v1, höchstens 20');
  ok(G.sanitizeProfilListe('kaputt{').length === 0 && G.sanitizeProfilListe(42).length === 0 && G.sanitizeProfilListe(null).length === 0 && G.sanitizeProfilListe({ foo: 1 }).length === 0,
    'Liste bereinigen: Müll (kaputter Text, Zahl, null, fremdes Objekt) → leere Liste');
  const roh = [1, 'x', null, {}, [], { name: 'Eins', planets: { seed: 7 } }, { name: 'Eins', encounters: {} }, { name: '<b>Eins</b>', aliens: { zwick: { hp: 40 } } }];
  const l1 = G.sanitizeProfilListe(roh);
  ok(l1.length === 3 && l1.map((p) => p.name).join('|') === 'Eins|Eins (2)|bEins/b' && l1[0].planets.seed === 7 && l1[2].aliens.zwick?.hp === 40,
    `Liste bereinigen: Unsinn fällt weg, doppelte Namen bekommen „(2)“, Zeichen bereinigt (${l1.map((p) => p.name).join(' | ')})`);
  ok(P.diffSnapshots(G.sanitizeProfilListe(l1), l1).length === 0, 'Liste bereinigen: eine saubere Liste bleibt, wie sie ist (gleiche Werte und Namen)');
  const viele = Array.from({ length: 25 }, (_, i) => ({ name: `P${i}`, planets: {} }));
  ok(G.sanitizeProfilListe(viele).length === 20, 'Liste bereinigen: mehr als 20 → die ersten 20');
  ok(G.sanitizeProfilListe({ name: 'Solo', planets: {} }).length === 1, 'Liste bereinigen: ein einzelnes Profil wird zur Liste mit einem');
  const lang = 'X'.repeat(40);
  const n2 = G.freierName(lang, [G.freierName(lang, [])]);
  ok(n2.endsWith(' (2)') && n2.length <= P.LIMITS.name && G.freierName('Glut (2)', ['Glut (2)']) === 'Glut (3)', `freier Name: passt in ${P.LIMITS.name} Zeichen („${n2}“), „Glut (2)“ → „Glut (3)“`);
  // laden: kaputter Speicher wird bereinigt zurückgeschrieben
  c.store.set(KEY, 'kaputt{');
  ok(G.ladeProfile(globalThis.localStorage as Storage).length === 0 && !c.store.has(KEY), 'laden: kaputter Text → leere Liste, der Eintrag ist weg');
  c.store.set(KEY, JSON.stringify([...roh, ...viele]));
  const geladen = G.ladeProfile(globalThis.localStorage as Storage);
  ok(geladen.length === 20 && geladen[0].name === 'Eins' && geladen[1].name === 'Eins (2)' && JSON.stringify(JSON.parse(c.store.get(KEY)!)) === JSON.stringify(geladen),
    `laden: Müll weg, > 20 gekürzt, doppelte Namen „(2)“, bereinigt zurückgeschrieben (${geladen.length})`);
  ok(G.speichereProfile([], globalThis.localStorage as Storage).length === 0 && !c.store.has(KEY), 'speichern: leere Liste → Eintrag weg');

  // Beschriftung
  const b = (p: string) => { const x = G.beschrifte(p); return `${x.bereich}: ${x.text}`; };
  ok(b('planets.planets.glutklumpen.welt.wind.staerke') === 'Planeten: Glutklumpen · Wind · Stärke', `beschriften: ${b('planets.planets.glutklumpen.welt.wind.staerke')}`);
  ok(b('planets.artefacts.glut.chance') === 'Artefakte: Glutkern · Dropchance' && b('planets.artefacts.glut.staerke') === 'Artefakte: Glutkern · Effektstärke', `beschriften: ${b('planets.artefacts.glut.chance')}, ${b('planets.artefacts.glut.staerke')}`);
  ok(b('planets.seed') === 'Seed: Seed' && b('aliens.zwick.hp') === 'Werkstatt: Kebo · Leben' && b('aliens.nippel.r') === 'Werkstatt: Gribber · Größe' && b('aliens.zwick.slots.kopf') === 'Werkstatt: Kebo · Plätze · Kopf',
    `beschriften: ${b('planets.seed')}, ${b('aliens.zwick.hp')}, ${b('aliens.nippel.r')}, ${b('aliens.zwick.slots.kopf')}`);
  const fac = P.snapshotAll('W');
  const bs = G.beschrifte('encounters.maps.moosmond.stages[0].groups[1].level', fac, fac).text, be = G.beschrifte('encounters.encounters[0].weight', fac, fac).text;
  ok(bs === `Moosmond · Stufe „${E.factorySet().maps.moosmond.stages[0].name}“ · Gruppe 2 · Level` && be === `Begegnung „${E.factorySet().encounters[0].name}“ · Gewicht`, `beschriften: Begegnungen mit Namen – ${bs}; ${be}`);
  ok(b('planets.planets.sturmriese.welt.strahlung.zonen[1].r') === 'Planeten: Sturmriese · Strahlung · Zone 2 · Radius' && b('planets.planets.moosmond.gegner.panzer.faktor') === 'Planeten: Moosmond · Gegner · Peckmo · Faktor',
    `beschriften: ${b('planets.planets.sturmriese.welt.strahlung.zonen[1].r')}; ${b('planets.planets.moosmond.gegner.panzer.faktor')}`);
  ok(b('foo.barBaz_qux') === 'Sonstiges: Foo · Bar baz qux', `beschriften: Unbekanntes lesbar statt roh (${b('foo.barBaz_qux')})`);
  // jedes Wort der Daten steht in der Tabelle (Ids bekommen ihren Namen aus den Daten)
  const ids = new Set<string>([...P.PLANET_IDS, ...Object.keys(BASE_SPECIES), ...Object.keys(ARTEFACTS), ...A.SLOT_IDS]);
  const schluessel = new Set<string>();
  const sammle = (v: unknown) => { if (Array.isArray(v)) v.forEach(sammle); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { schluessel.add(k); sammle(x); } };
  sammle(P.FACTORY_PLANETS); sammle(E.factorySet());
  for (const k of [...A.FIELD_IDS, ...A.FLAGS, 'slots', 'variant', 'farbe']) schluessel.add(k);
  const fehlt = [...schluessel].filter((k) => !ids.has(k) && !(k in G.WORT) && !(k in A.FIELDS));
  ok(fehlt.length === 0, `Wörter-Tabelle: alle ${schluessel.size} Schlüssel aus Planeten-Profil, Artefakt, Begegnungen und Werkstatt haben ein deutsches Wort` + (fehlt.length ? ` – fehlt: ${fehlt.join(', ')}` : ''));
  // Werte
  const w = G.wertText;
  ok(w(0.15) === '0,15' && w(true) === 'an' && w(false) === 'aus' && w(null, 'seed') === 'zufällig' && w(4711, 'seed') === '4711' && w(40, 'chance') === '40 %' && w(1.5, 'faktor') === '×1,5' && w(['moosmond', 'glutklumpen'], 'planeten') === 'Moosmond, Glutklumpen' && w('episch', 'seltenheit') === 'Episch' && w(undefined, 'zwick', 'Werkstatt') === 'wie Werk' && w(['a', 'b', 'c', 'd', 'e', 'f'], 'x') === '„a“, „b“, „c“, „d“ … (+2)',
    'Werte: Zahlen deutsch, an/aus, Seed, Prozent, Faktor, Namen statt Ids, Listen kurz');

  // ---------------------------------------------------------------- die Seite
  // kaputter Speicher beim Öffnen: bereinigt
  c.store.set(KEY, JSON.stringify([{ name: 'Alt', planets: {} }, 'Müll', { name: 'Alt', planets: {} }]));
  const m = c.mount('gm-profile', (root, back) => G.mountGmProfile(root, { audio: c.audio as never, fx: c.fx as never, art: c.art as never, back }));
  ok(m.built, 'Profile: die Seite baut sich ohne Fehler');
  const R = m.root;
  const text = (sel: string) => q(R, sel).textContent;
  const toast = () => q(R, '[data-toast]');
  const liste = () => (c.store.has(KEY) ? JSON.parse(c.store.get(KEY)!) as { name: string; at: string; planets: { seed: number | null } }[] : []);
  ok(text('h1') === 'Testprofile & Seed' && R.querySelectorAll('.gb-tab').length === 2 && R.querySelectorAll('[data-back]').length === 2, 'Profile: Kopf, zwei Reiter, zwei Wege zurück');
  ok(R.querySelectorAll('.gq-prof').length === 2 && liste().map((p) => p.name).join('|') === 'Alt|Alt (2)', `Profile: kaputter Speicher beim Öffnen bereinigt (${liste().map((p) => p.name).join(', ')})`);
  c.store.delete(KEY);
  m.stop();

  const m1 = c.mount('gm-profile', (root, back) => G.mountGmProfile(root, { audio: c.audio as never, fx: c.fx as never, art: c.art as never, back }));
  const R1 = m1.root;
  const t1 = (sel: string) => q(R1, sel).textContent;
  const toast1 = () => q(R1, '[data-toast]');
  ok(R1.querySelectorAll('.gq-prof').length === 0 && t1('.gq-list').includes('Noch kein Profil'), 'Profile: leere Liste sagt das');

  // ---- Seed
  ok(q(R1, '[data-act="seed-modus"][data-v="zufall"]').classList.contains('sel') && !R1.querySelector('[data-text="seed"]') && t1('.gq-seed').includes('Gleicher Seed + gleicher Planet + gleiche Einstellungen = gleicher Kampf'),
    'Seed: ab Werk „Zufällig“, kein Zahlenfeld, Erklärung steht da');
  m1.tap('[data-act="seed-modus"][data-v="fest"]');
  const s0 = P.seedNow();
  ok(typeof s0 === 'number' && s0 >= 1 && s0 <= 999999 && (q(R1, '[data-text="seed"]') as unknown as { getAttribute(k: string): string | null }).getAttribute('value') === String(s0) && q(R1, '[data-text="seed"]').getAttribute('inputmode') === 'numeric',
    `Seed fest: gleich eine Zahl (${s0}), Zahlenfeld (inputmode numeric)`);
  m1.type('[data-text="seed"]', '4711');
  ok(P.seedNow() === 4711 && JSON.parse(c.store.get('ab.planets.v1')!).seed === 4711, 'Seed getippt: 4711 gilt und ist gespeichert');
  for (const bad of ['abc', '0', '-5', '12.5', '99999999999', '']) {
    m1.type('[data-text="seed"]', bad);
    if (P.seedNow() !== 4711 || toast1().dataset.tone !== 'bad') { ok(false, `Seed „${bad}“ hätte abgelehnt werden müssen`); break; }
  }
  ok(P.seedNow() === 4711 && toast1().textContent.includes('Nichts geändert') && (q(R1, '[data-text="seed"]') as unknown as { value: string }).value === '4711', 'Seed ungültig (abc, 0, -5, 12.5, 11 Stellen, leer): abgelehnt, nichts geändert, Feld zeigt wieder 4711');
  m1.tap('[data-act="wuerfel"]');
  const s1 = P.seedNow();
  ok(typeof s1 === 'number' && s1 !== 4711 && s1 >= 1 && s1 <= 999999 && toast1().textContent.includes(String(s1)), `Würfel: neuer Seed ${s1} (1–999999)`);
  m1.tap('[data-act="seed-modus"][data-v="zufall"]');
  ok(P.seedNow() === null && !R1.querySelector('[data-text="seed"]'), 'Seed zufällig: kein fester Seed mehr');
  m1.tap('[data-act="seed-modus"][data-v="fest"]');
  m1.type('[data-text="seed"]', '4711');

  // ---- Speichern
  P.updatePlanets((d) => { d.planets.glutklumpen.welt.wind.staerke = 0.5; });
  m1.type('[data-text="name"]', 'Glut-Test', false);
  m1.tap('[data-act="speichern"]');
  ok(liste().length === 1 && liste()[0].name === 'Glut-Test' && liste()[0].planets.seed === 4711 && !Number.isNaN(Date.parse(liste()[0].at)) && R1.querySelectorAll('.gq-prof').length === 1,
    'Speichern: Profil „Glut-Test“ steht in der Liste und im Speicher ab.testprofile.v1 (mit Seed und Zeit)');
  const kopf = t1('.gq-prof');
  ok(kopf.includes('Seed 4711') && kopf.includes('1 Planet geändert') && /\d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr/.test(kopf), `Liste: Name, Datum deutsch, kurze Zusammenfassung (${kopf.replace(/\s+/g, ' ').slice(0, 90)}…)`);
  ok((q(R1, '[data-text="name"]') as unknown as { getAttribute(k: string): string | null }).getAttribute('value') === '', 'Speichern: das Namensfeld ist danach leer');
  m1.type('[data-text="name"]', 'Glut-Test', false);
  m1.tap('[data-act="speichern"]');
  m1.tap('[data-act="speichern"]');
  ok(liste().map((p) => p.name).join('|') === 'Testprofil 3|Glut-Test (2)|Glut-Test', `Speichern: gleicher Name → „(2)“, leerer Name → „Testprofil 3“, neuestes oben (${liste().map((p) => p.name).join(', ')})`);

  // ---- Laden mit Rückfrage
  P.updatePlanets((d) => { d.planets.glutklumpen.welt.wind.staerke = 0.9; });
  P.setSeed(99);
  A.setField('zwick', 'hp', 40);
  const gi = liste().findIndex((p) => p.name === 'Glut-Test');
  m1.tap(`[data-act="ask"][data-v="laden:${gi}"]`);
  ok(!!R1.querySelector('.gb-ask') && t1('.gb-ask').includes('Aktuelle Einstellungen werden ersetzt'), 'Laden: fragt erst („Aktuelle Einstellungen werden ersetzt“)');
  m1.tap('[data-act="no"]');
  ok(P.currentPlanets().planets.glutklumpen.welt.wind.staerke === 0.9 && P.seedNow() === 99, '„Nein, behalten“: nichts geladen');
  m1.tap(`[data-act="ask"][data-v="laden:${gi}"]`);
  m1.tap(`[data-act="yes"][data-v="laden:${gi}"]`);
  ok(P.currentPlanets().planets.glutklumpen.welt.wind.staerke === 0.5 && P.seedNow() === 4711 && Object.keys(A.patchOf('zwick')).length === 0 && A.valueOf('zwick', 'hp') === BASE_SPECIES.zwick.hp,
    'Laden: Wind 0,9 → 0,5, Seed 99 → 4711, Werkstatt-Änderung weg – wie beim Speichern');
  ok(toast1().textContent.includes('„Glut-Test“ geladen') && JSON.parse(c.store.get('ab.planets.v1')!).planets.glutklumpen.welt.wind.staerke === 0.5, 'Laden: Meldung, Planeten gespeichert');
  ok((q(R1, '[data-text="seed"]') as unknown as { getAttribute(k: string): string | null }).getAttribute('value') === '4711', 'Laden: das Seed-Feld zeigt den geladenen Seed');

  // ---- Umbenennen
  m1.tap('[data-act="umbenennen"][data-t="0"]');
  ok((q(R1, '[data-text="rename"]') as unknown as { getAttribute(k: string): string | null }).getAttribute('value') === 'Testprofil 3', 'Umbenennen: Textfeld mit dem alten Namen');
  m1.type('[data-text="rename"]', 'Glut-Test');
  ok(liste()[0].name === 'Testprofil 3' && toast1().dataset.tone === 'bad' && toast1().textContent.includes('gibt es schon'), 'Umbenennen: einen Namen, den es schon gibt, lehnt es ab');
  m1.type('[data-text="rename"]', '   ');
  ok(liste()[0].name === 'Testprofil 3' && toast1().dataset.tone === 'bad', 'Umbenennen: leerer Name abgelehnt');
  m1.type('[data-text="rename"]', 'Moos ruhig');
  ok(liste()[0].name === 'Moos ruhig' && !R1.querySelector('[data-text="rename"]') && t1('.gq-prof').includes('Moos ruhig'), 'Umbenennen: „Moos ruhig“ gespeichert, Feld zu');
  m1.tap('[data-act="umbenennen"][data-t="1"]');
  q(R1, '[data-text="rename"]').dispatchEvent(new c.FakeEvent('keydown', { key: 'Escape' }));
  ok(!R1.querySelector('[data-text="rename"]') && m1.backs === 0, 'Umbenennen: Esc im Feld klappt es zu (die Seite bleibt)');

  // ---- Text: ein Profil, alle, Übernehmen
  m1.tap('[data-act="export1"][data-t="0"]');
  const einText = q(R1, '[data-io]').textContent;
  let ein: { name?: string } = {};
  try { ein = JSON.parse(einText); } catch { /* unten ✗ */ }
  ok(ein.name === 'Moos ruhig', 'Als Text: ein Profil steht im Feld (JSON)');
  m1.tap('[data-act="export-alle"]');
  let alle: unknown[] = [];
  try { alle = JSON.parse(q(R1, '[data-io]').textContent); } catch { /* unten ✗ */ }
  ok(Array.isArray(alle) && alle.length === 3, 'Alle als Text: die ganze Liste steht im Feld');
  const vorher = c.store.get(KEY);
  for (const muell of ['kein json', '{"foo":1}', '[1,2,3]', '']) {
    m1.type('[data-io]', muell);
    m1.tap('[data-act="import"]');
    if (c.store.get(KEY) !== vorher || toast1().dataset.tone !== 'bad') { ok(false, `Übernehmen von „${muell}“ hätte nichts ändern dürfen`); break; }
  }
  ok(c.store.get(KEY) === vorher && toast1().textContent.includes('Erst einen Text'), 'Übernehmen: Müll (kein JSON, fremdes Objekt, Zahlen, leer) ändert nichts und sagt das');
  m1.type('[data-io]', '{"name":"<i>Fremd</i>","planets":{"seed":-77,"artefacts":{"glut":{"chance":250}}},"aliens":{"zwick":{"hp":"viel"}}}');
  m1.tap('[data-act="import"]');
  const fremd = liste()[0] as unknown as { name: string; planets: { seed: number; artefacts: { glut: { chance: number } } }; aliens: Record<string, unknown> };
  ok(liste().length === 4 && fremd.name === 'iFremd/i' && fremd.planets.seed === 77 && fremd.planets.artefacts.glut.chance === 100 && !fremd.aliens.zwick && toast1().textContent.includes('1 Profil übernommen'),
    `Übernehmen: ein fremdes Profil kommt bereinigt dazu (Name, Seed, Chance in Grenzen, Unsinn weg) – ${fremd.name}, Seed ${fremd.planets.seed}`);
  m1.type('[data-io]', JSON.stringify(alle));
  m1.tap('[data-act="import"]');
  ok(liste().length === 7 && liste().filter((p) => p.name.startsWith('Moos ruhig')).length === 2 && liste().some((p) => p.name === 'Glut-Test (3)'), `Übernehmen: eine Liste kommt dazu, doppelte Namen bekommen eine Nummer (${liste().map((p) => p.name).join(', ')})`);
  m1.type('[data-io]', JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ name: `Viel ${i}`, planets: {} }))));
  m1.tap('[data-act="import"]');
  ok(liste().length === 20 && toast1().textContent.includes('passten nicht mehr'), 'Übernehmen: bis die Liste voll ist (20), der Rest passt nicht und das steht da');
  m1.tap('[data-act="speichern"]');
  ok(liste().length === 20 && toast1().dataset.tone === 'bad' && toast1().textContent.includes('Höchstens 20'), 'Speichern bei 20 vollen: abgelehnt mit Hinweis');

  // ---- Löschen
  const vorLoeschen = liste()[0].name;
  m1.tap('[data-act="ask"][data-v="loeschen:0"]');
  ok(t1('.gb-ask').includes(`„${vorLoeschen}“ löschen?`), 'Löschen: fragt erst');
  m1.tap('[data-act="yes"][data-v="loeschen:0"]');
  ok(liste().length === 19 && !liste().some((p) => p.name === vorLoeschen) && R1.querySelectorAll('.gq-prof').length === 19, `Löschen: „${vorLoeschen}“ ist weg (Liste und Speicher)`);
  // auf die drei Hauptprofile zurück
  for (let i = liste().length - 1; i >= 0; i--) {
    if (['Moos ruhig', 'Glut-Test', 'Glut-Test (2)'].includes(liste()[i].name)) continue;
    m1.tap(`[data-act="ask"][data-v="loeschen:${i}"]`);
    m1.tap(`[data-act="yes"][data-v="loeschen:${i}"]`);
  }
  ok(liste().map((p) => p.name).sort().join('|') === 'Glut-Test|Glut-Test (2)|Moos ruhig', `Löschen: übrig sind ${liste().map((p) => p.name).join(', ')}`);

  /** Stand A oder B über die Auswahlliste wählen: Knopf öffnen, Eintrag tippen (gesucht über seinen Wert – der darf Leerzeichen haben) */
  const wahl = (seite: 'a' | 'b', v: string) => {
    m1.tap(`[data-al-knopf="wahl-${seite}|${seite}"]`);
    const ein = q(R1, '.al-lage').querySelectorAll(`[data-act="wahl-${seite}"]`).find((e) => e.dataset.v === v);
    if (!ein) throw new Error(`Auswahlliste ${seite}: kein Eintrag ${v}`);
    ein.click();
  };
  // ---- Vergleichen
  P.updatePlanets((d) => { d.planets.glutklumpen.welt.wind.staerke = 0.8; d.planets.glutklumpen.klima.boden = '#123456'; d.artefacts.glut.chance = 40; d.artefacts.glut.planeten = ['moosmond']; });
  P.setSeed(123);
  E.updateEncounters((d) => { d.encounters[0].weight = 7; });
  A.setField('zwick', 'hp', 40);
  m1.tap('[data-act="tab"][data-v="vergleich"]');
  ok(!R1.querySelector('.al-lage') && t1('[data-al-knopf="wahl-b|b"]').includes('Aktuell') && R1.querySelectorAll('.gq-pick .al-knopf').length === 2, 'Vergleich: A und B sind je ein Auswahl-Knopf (die Liste ist zu)');
  m1.tap('[data-al-knopf="wahl-a|a"]');
  ok(R1.querySelectorAll('.al-lage .al-ein').length === liste().length + 1 && R1.querySelectorAll('.al-lage .al-ein.sel').length === 1 && liste().every((p) => t1('.al-lage').includes(p.name)) && t1('.al-lage').includes('Was gerade eingestellt ist'), 'Vergleich: die Liste zeigt „Aktuell“ und jedes Profil, der gewählte Stand ist markiert');
  q(R1, '.al-lage .al-ein').dispatchEvent(new c.FakeEvent('keydown', { key: 'Escape' }));
  ok(!R1.querySelector('.al-lage') && !m1.backs, 'Vergleich: Esc schließt nur die Liste');
  wahl('a', 'p:Glut-Test');
  wahl('b', 'aktuell');
  const zeile = (t: string) => R1.querySelectorAll('.gq-row').find((r) => q(r, '.gq-path').textContent === t);
  const werte = (t: string) => { const z = zeile(t); return z ? `${q(z, '.gq-val.gq-a').textContent} → ${q(z, '.gq-val.gq-b').textContent}` : '(fehlt)'; };
  ok(werte('Glutklumpen · Wind · Stärke') === '0,5 → 0,8', `Vergleich: „Glutklumpen · Wind · Stärke“ ${werte('Glutklumpen · Wind · Stärke')}`);
  ok(werte('Glutkern · Dropchance') === '100 % → 40 %' && werte('Glutkern · Planeten') === 'Moosmond, Glutklumpen, Sturmriese, Quasarnarbe … (+5) → Moosmond', `Vergleich: Glutkern ${werte('Glutkern · Dropchance')}; Planeten als eine Zeile: ${werte('Glutkern · Planeten')}`);
  ok(werte('Seed') === '4711 → 123', `Vergleich: Seed ${werte('Seed')}`);
  const enc0 = E.factorySet().encounters[0];
  ok(werte(`Begegnung „${enc0.name}“ · Gewicht`) === `${enc0.weight} → 7` && werte('Kebo') === 'wie Werk → Leben 40', `Vergleich: Begegnungen (${werte(`Begegnung „${enc0.name}“ · Gewicht`)}) und Werkstatt (${werte('Kebo')})`);
  const boden = zeile('Glutklumpen · Klima · Bodenfarbe');
  ok(!!boden && boden.querySelectorAll('.gq-swatch').length === 2 && q(boden, '.gq-val.gq-b .gq-swatch').getAttribute('style')!.includes('#123456'), 'Vergleich: Farben mit Farbfeld');
  const titel = R1.querySelectorAll('.gq-gtitle').map((h) => h.textContent.split(' ')[0]);
  ok(titel.join(',') === 'Planeten,Artefakte,Seed,Begegnungen,Werkstatt', `Vergleich: nach Bereich gruppiert (${titel.join(', ')})`);
  const n = Number(q(R1, '[data-count]').getAttribute('data-count'));
  ok(n === R1.querySelectorAll('.gq-row').length && n >= 7 && t1('[data-count]') === `${n} Unterschiede` && t1('.gq-legend').includes('A: Glut-Test') && t1('.gq-legend').includes('B: Aktuell'), `Vergleich: Zähler „${n} Unterschiede“, Legende A/B`);
  m1.tap('[data-act="tauschen"]');
  ok(werte('Seed') === '123 → 4711', 'Vergleich: A und B tauschen');
  wahl('a', 'p:Glut-Test');
  wahl('b', 'p:Glut-Test (2)');
  ok(t1('[data-count]') === 'Keine Unterschiede' && R1.querySelectorAll('.gq-row').length === 0, 'Vergleich: zwei gleiche Stände → „Keine Unterschiede“');
  // sehr viele: nur die ersten 120
  P.updatePlanets((d) => { for (const id of P.PLANET_IDS) { for (const sp of Object.keys(d.planets[id].gegner)) { const g = d.planets[id].gegner[sp as keyof typeof d.planets.moosmond.gegner]; g.faktor = 3.5; g.zahl = 33; g.modus = 'fest'; } d.planets[id].schwierigkeit = { leben: 3, schaden: 3, tempo: 1.9 }; d.planets[id].wellen = { anzahl: 9, abstand: 99, spawnrate: 2.5, gegnerJeWelle: 30 }; } });
  wahl('b', 'aktuell');
  const viel = Number(q(R1, '[data-count]').getAttribute('data-count'));
  ok(viel > 120 && R1.querySelectorAll('.gq-row').length === 120 && t1('.gq-diffs').includes(`${viel - 120} weitere nicht`), `Vergleich: ${viel} Unterschiede → nur die ersten 120 stehen da, mit Hinweis`);

  // ---- Esc ruft back
  m1.tap('[data-act="tab"][data-v="profile"]');
  m1.key('Escape');
  ok(m1.backs === 1, 'Profile: Esc ruft back');
  m1.stop();
  const m2 = c.mount('gm-profile', (root, back) => G.mountGmProfile(root, { audio: c.audio as never, fx: c.fx as never, back }));
  m2.tap('.gm-back');
  ok(m2.built && m2.backs === 1 && m2.root.querySelectorAll('.gq-prof').length === 3, 'Profile: neu geöffnet stehen die drei Profile da; „Zurück“ ruft back');
  m2.stop();

  // ---- Ausgangszustand
  P.resetPlanets(); P.setSeed(null); A.resetAll(); E.resetEncounters();
  c.store.delete(KEY);
  ok(P.isFactoryPlanets() && E.isFactorySet() && !A.anyChanged() && !c.store.has(KEY) && !c.store.has('ab.planets.v1'), 'Profile: Ausgangszustand wieder hergestellt');
  const klaenge = new Set(c.audio.played.slice(klangAb).map((p) => String(p[0])));
  ok([...klaenge].every((k) => ['tap', 'reveal', 'pick', 'crack', 'artefact'].includes(k)), `Profile: Klänge nur vorhandene (${[...klaenge].join(', ')})`);
  // der Klang-Mitschnitt ist für alle Seiten derselbe: meine Klänge bleiben nicht für die nächste Prüfung liegen
  c.audio.played.length = 0;
  ok(!off(q(m2.root, '[data-act="speichern"]')), 'Profile: Speichern-Knopf nie gesperrt (bei 20 sagt er warum)');

  // ---- gmprofile.css
  const css = c.read('src/ui/gmprofile.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const src = c.read('src/ui/gmprofile.ts');
  const tiefe = [...css].reduce((k, ch) => k + (ch === '{' ? 1 : ch === '}' ? -1 : 0), 0);
  ok(tiefe === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'gmprofile.css: Klammern gehen auf');
  const benutzt = new Set([...src.matchAll(/\bgq-[a-z][\w-]*/g)].map((x) => x[0]));
  const gestaltet = new Set([...css.matchAll(/\.(gq-[a-z][\w-]*)/g)].map((x) => x[1]));
  const ohne = [...benutzt].filter((k) => !gestaltet.has(k)), tot = [...gestaltet].filter((k) => !benutzt.has(k));
  ok(ohne.length === 0 && tot.length === 0, `gmprofile.css: ${benutzt.size} gq-Klassen im Code, alle gestaltet, keine tote Gestaltung` + (ohne.length ? ` – ohne Stil: ${ohne.join(', ')}` : '') + (tot.length ? ` – ohne Verwendung: ${tot.join(', ')}` : ''));
  const mod = /\.gq-modus \.gb-opt \{[^}]*min-height:\s*([\d.]+)em/.exec(css), knopf = /\.al-knopf \{[^}]*min-height:\s*([\d.]+)em/.exec(c.read('src/ui/gmregler.css'));
  const hW = Number(knopf?.[1]), hM = Number(mod?.[1]) * 1.3;
  ok(hW >= 4.76 && hM >= 4.76 && /\.al\.gq-wahl \.al-knopf/.test(css) && /--s:\s*#ff8fb0/.test(css) && /--s:\s*#7affd8/.test(css), `gmprofile.css: Auswahl-Knöpfe groß genug (${hW.toFixed(2).replace('.', ',')} / ${hM.toFixed(2).replace('.', ',')} em), A rot-rosa, B mint`);
}
