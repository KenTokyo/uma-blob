/** Prüfung der GM-Seite „Artefakte“ (src/ui/gmartefakte.ts), aufgerufen von tools/gmseiten-check.mts.
 *  - baut sich: drei Karten (Symbol, Effekttext, wirkliche Chance), Matrix 15 × 3, Werk-Anzeige, Zurücksetzen gesperrt
 *  - Effektstärke und Dropchance als Regler (src/ui/gmregler.ts): Plus/Minus ein Schritt, Gedrückthalten zählt mehrfach (und die große Chance
 *    folgt schon unter dem Finger), Grenzen; Ziehen auf der Schiene, Eintippen (Komma, außerhalb → Grenze + Hinweis, Esc), Doppeltipp = Werk
 *  - Seltenheit als Auswahlliste: öffnen, 60 % × Episch 0,45 = 27 % steht groß da und stimmt mit `dropChance`; Esc schließt
 *  - Planeten-Häkchen und Matrix schalten `planeten` um; ein Planet ohne Artefakt zeigt „keins“ und leere Meteore
 *  - nach jeder Handlung: die Daten sauber (`sanitizePlanets(x)` = x) und im Speicher `ab.planets.v1`
 *  - „Artefakte zurücksetzen“ fragt erst, setzt nur die Artefakte zurück (Planeten-Profil und Seed bleiben)
 *  - eine Änderung von woanders zeichnet neu; Esc und „Zurück“ rufen back; nach dem Schließen zeichnet nichts mehr
 *  - gmartefakte.css: Klammern, jede ga-Klasse gestaltet und benutzt, Tippflächen, die Matrix passt in 39 em */
import type { Ctx } from '../gmseiten-check.mts';

export async function pruefe(c: Ctx) {
  const P = await import('../../src/game/planetprofile.ts');
  const { ARTEFACTS } = await import('../../src/game/data.ts');
  const { mountGmArtefakte } = await import('../../src/ui/gmartefakte.ts');
  const { ok, q, off } = c;
  const klangAb = c.audio.played.length;
  P.resetPlanets();

  const arts = () => P.currentPlanets().artefacts;
  const unsauber: string[] = [];
  let handlungen = 0;
  /** nach jeder Handlung: sauber und genau so im Speicher (ab Werk: nichts gespeichert) */
  const sauber = (was: string) => {
    handlungen++;
    const x = P.currentPlanets();
    const clean = JSON.stringify(P.sanitizePlanets(JSON.parse(JSON.stringify(x)))) === JSON.stringify(x);
    const kept = c.store.get('ab.planets.v1');
    const stored = P.isFactoryPlanets(x) ? kept === undefined : kept === JSON.stringify(x);
    if (!clean || !stored) unsauber.push(`${was}${clean ? '' : ' (nicht sauber)'}${stored ? '' : ' (Speicher anders)'}`);
  };

  const m = c.mount('gm-artefakte', (root, back) => mountGmArtefakte(root, { audio: c.audio as never, fx: c.fx as never, art: c.art as never, back }));
  ok(m.built, 'Artefakte: die Seite baut sich ohne Fehler');
  const R = m.root;
  const tap = (sel: string) => { m.tap(sel); sauber(sel); };
  const hold = (sel: string, ms: number) => { m.hold(sel, ms); sauber(`halten ${sel}`); };
  const text = (sel: string) => q(R, sel).textContent;
  const toast = () => q(R, '[data-toast]');
  const pm = (key: string, d: 1 | -1) => `[data-rg-pm="${key}"][data-rg-d="${d}"]`;
  /** was das Zahlenfeld zeigt (nach dem Zeichnen steht es im Attribut, unter dem Finger in .value) */
  const feld = (key: string) => { const f = q(R, `[data-rg-feld="${key}"]`); return f.value || f.getAttribute('value') || ''; };
  /** ein Finger auf der Schiene: hin, seitwärts nach x, los (die Schiene ist im Ersatz-DOM 10 … 110 px breit) */
  const zieh = (key: string, x: number, sauberText = `ziehen ${key}`) => {
    const b = q(R, `[data-rg-bahn="${key}"]`);
    b.dispatchEvent(new c.FakeEvent('pointerdown', { pointerId: 7, button: 0, pointerType: 'touch', clientX: 50, clientY: 300 }));
    c.winFire('pointermove', new c.FakeEvent('pointermove', { pointerId: 7, clientX: x, clientY: 302 }));
    c.winFire('pointerup', new c.FakeEvent('pointerup', { pointerId: 7, clientX: x, clientY: 302 }));
    sauber(sauberText);
  };

  // ---- Aufbau
  ok(text('h1') === 'Artefakte' && !!R.querySelector('.gm-console') && R.querySelectorAll('[data-back]').length === 2, 'Artefakte: Kopf „Artefakte“ mit Terminal-Zeile, zwei Wege zurück');
  const cards = R.querySelectorAll('.ga-card');
  ok(cards.length === 3 && P.ARTEFACT_IDS.every((a) => { const k = q(R, `.ga-card[data-art="${a}"]`); return !!k.querySelector('.ga-sym svg') && k.textContent.includes(ARTEFACTS[a].name) && k.textContent.includes(ARTEFACTS[a].text) && k.getAttribute('style')!.includes(ARTEFACTS[a].colour); }),
    'Artefakte: je Artefakt eine Karte in seiner Farbe mit Symbol, Name und Effekttext');
  ok(P.ARTEFACT_IDS.every((a) => text(`[data-real="${a}"]`) === '100 %'), 'Artefakte: ab Werk steht die wirkliche Chance 100 % groß da');
  ok(R.querySelectorAll('.ga-mrow').length === 16 && R.querySelectorAll('.ga-cell').length === 45 && R.querySelectorAll('.ga-mhead .ga-mico svg').length === 3, 'Artefakte: Matrix mit Kopfzeile (drei Symbole) und 15 × 3 Tipp-Zellen');
  const expected = {
    sterne: ['moosmond', 'zuckerfrost', 'kristallgarten', 'sturmriese', 'ewigschein', 'eisvii', 'pulsartakt', 'glaswind', 'methanmond', 'eisfontaenen', 'sturmzonen'],
    glut: ['moosmond', 'glutklumpen', 'sturmriese', 'quasarnarbe', 'pulsartakt', 'eisenregen', 'diamantschauer', 'eisfontaenen', 'sturmzonen'],
    zeit: ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'ewigschein', 'eisvii', 'pulsartakt', 'glaswind', 'methanmond', 'diamantschauer', 'eisfontaenen', 'sturmzonen'],
  };
  for (const a of P.ARTEFACT_IDS) {
    ok(arts()[a].planeten.join() === expected[a].join() && P.PLANET_IDS.every((id) => {
      const on = expected[a].includes(id);
      return q(R, `.ga-cell[data-t="${id}:${a}"]`).classList.contains('on') === on
        && q(R, `[data-act="planet"][data-t="${a}:${id}"]`).classList.contains('sel') === on;
    }), `${a}: Werk-Liste, Matrix und Karten-Häkchen für alle 15 Planeten`);
  }
  const facOn = P.ARTEFACT_IDS.reduce((n, a) => n + P.FACTORY_PLANETS.artefacts[a].planeten.length, 0);
  ok(R.querySelectorAll('.ga-cell.on').length === facOn, `Artefakte: Matrix zeigt die Werkseinstellung (${facOn} Häkchen)`);
  ok(R.querySelectorAll('[data-act="planet"]').length === 45 && R.querySelectorAll('[data-act="planet"] .ga-dot').length === 45, 'Artefakte: je Karte 15 Planeten-Häkchen mit Farbpunkt');
  ok(text('[data-state]').includes('Werkseinstellung') && off(q(R, '[data-act="ask"][data-v="reset"]')), 'Artefakte: „Werkseinstellung“, Zurücksetzen gesperrt');
  ok(text('.gb-lead').includes('trägt er ein anderes') && text('.gb-lead').includes('sonst nichts'), 'Artefakte: ehrlicher Hinweis, was ein Meteor trägt');

  // ---- Effektstärke: ein Schritt, Worte
  ok(R.querySelectorAll('.ga-card .rg').length === 6 && R.querySelectorAll('.ga-card .rg-bahn[role="slider"]').length === 6 && R.querySelectorAll('.ga-card .rg-werk').length === 6 && feld('chance:glut') === '100' && feld('staerke:glut') === '1',
    'Artefakte: je Karte zwei Regler (Schiene als Slider, Werk-Marke, Zahlenfeld 1 und 100)');
  ok(q(R, '[data-rg="chance:glut"]').textContent.includes('= 100 % je Meteor nach Seltenheit'), 'Dropchance: die gerechnete echte Chance steht am Regler');
  hold(pm('staerke:sterne', 1), 0);
  ok(arts().sterne.staerke === 1.05 && text(pm('staerke:sterne', 1)) === '+' && feld('staerke:sterne') === '1,05' && text('[data-worte="sterne"]') === '105 % der Wirkung',
    `Effektstärke: ein Schritt +0,05 → ×1,05, „105 % der Wirkung“ (${arts().sterne.staerke})`);
  ok(!P.isFactoryPlanets() && text('[data-state]').includes('Geändert') && !off(q(R, '[data-act="ask"][data-v="reset"]')), 'Artefakte: nach der Änderung „Geändert“, Zurücksetzen frei');

  // ---- Dropchance: Gedrückthalten zählt mehrfach
  hold(pm('chance:glut', -1), 1000);
  ok(arts().glut.chance === 65, `Dropchance halten (1 s): zählt mehrfach, 100 → ${arts().glut.chance} (erwartet 65: sofort, dann nach 420 ms alle 90 ms)`);
  hold(pm('chance:glut', -1), 0);
  ok(arts().glut.chance === 60 && text('[data-real="glut"]') === '60 %' && feld('chance:glut') === '60', `Dropchance ein Schritt: 60 %, wirkliche Chance 60 % (${text('[data-real="glut"]')})`);

  // ---- Seltenheit als Auswahlliste: 60 % × episch 0,45 = 27 %
  const seltAb = c.audio.played.length;
  ok(!R.querySelector('[data-act="selt"][data-v="episch"]') && q(R, '[data-al-knopf="selt|glut"]').textContent.includes('Gewöhnlich'), 'Seltenheit: ein Knopf mit der aktuellen Stufe (die Liste ist zu)');
  tap('[data-al-knopf="selt|glut"]');
  const lage = R.querySelector('.al-lage');
  ok(!!lage && lage.querySelectorAll('.al-ein').length === 4 && lage.querySelectorAll('.al-ein .al-punkt').length === 4 && q(lage, '.al-ein.sel').dataset.v === 'gewoehnlich' && q(lage, '[data-v="episch"]').textContent.includes('wirkliche Chance 27 %'),
    'Seltenheit: die Liste geht auf – vier Stufen mit Farbpunkt, Faktor und gerechneter Chance (Episch: 27 %), die gewählte markiert');
  tap('.al-lage [data-act="selt"][data-t="glut"][data-v="episch"]');
  ok(arts().glut.seltenheit === 'episch' && text('[data-real="glut"]') === '27 %' && Math.abs(P.dropChance(arts().glut) - 0.27) < 1e-9 && text('[data-formel="glut"]').includes('Episch'),
    `Seltenheit Episch: wirkliche Chance 60 % × 0,45 = ${text('[data-real="glut"]')} (dropChance ${P.dropChance(arts().glut)})`);
  ok(!R.querySelector('.al-lage') && text('[data-al-knopf="selt|glut"]').includes('Episch') && text('[data-al-knopf="selt|glut"]').includes('×0,45'),
    'Seltenheit: nach der Wahl ist die Liste zu, der Knopf zeigt „Episch ×0,45“');
  ok(c.audio.played.slice(seltAb).some((p) => p[0] === 'artefact'), 'Seltenheit: mit Artefakt-Klang');
  tap('[data-al-knopf="selt|glut"]');
  q(R, '.al-lage .al-ein').dispatchEvent(new c.FakeEvent('keydown', { key: 'Escape' }));
  ok(!R.querySelector('.al-lage') && arts().glut.seltenheit === 'episch' && !m.backs, 'Seltenheit: Esc in der offenen Liste schließt nur die Liste');
  tap('[data-al-knopf="selt|glut"]');
  tap('.al-lage [data-v="legendaer"]');
  ok(text('[data-real="glut"]') === '15 %', `Seltenheit Legendär: 60 % × 0,25 = ${text('[data-real="glut"]')}`);
  ok(text('[data-echt="glut"]') === '= 15 % je Meteor nach Seltenheit', 'Seltenheit: die echte Chance am Dropchance-Regler zieht mit');

  // ---- die große Chance folgt schon unter dem Finger
  q(R, pm('chance:zeit', -1)).dispatchEvent(new c.FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  const unterFinger = text('[data-real="zeit"]'), feldUnter = feld('chance:zeit');
  c.letGo();
  sauber('Finger auf Zeitperle');
  ok(unterFinger === '95 %' && feldUnter === '95' && arts().zeit.chance === 95, `während des Haltens stehen die neue Zahl und die wirkliche Chance schon da (${unterFinger})`);

  // ---- Grenzen
  hold(pm('staerke:zeit', 1), 10_000);
  ok(arts().zeit.staerke === 3 && off(q(R, pm('staerke:zeit', 1))) && text('[data-worte="zeit"]') === '300 % der Wirkung', `Effektstärke bleibt bei 3 stehen, „+“ gesperrt (${arts().zeit.staerke})`);
  hold(pm('staerke:zeit', -1), 20_000);
  ok(arts().zeit.staerke === 0 && off(q(R, pm('staerke:zeit', -1))) && text('[data-worte="zeit"]') === 'wirkt gar nicht', `Effektstärke bleibt bei 0 stehen, „−“ gesperrt, „wirkt gar nicht“`);
  hold(pm('chance:sterne', -1), 10_000);
  ok(arts().sterne.chance === 0 && off(q(R, pm('chance:sterne', -1))) && text('[data-real="sterne"]') === '0 %' && q(R, '.ga-card[data-art="sterne"]').textContent.includes('Chance 0'),
    'Dropchance bleibt bei 0 stehen, „−“ gesperrt, Hinweis „Chance 0“');
  hold(pm('chance:sterne', 1), 10_000);
  ok(arts().sterne.chance === 100 && off(q(R, pm('chance:sterne', 1))), 'Dropchance bleibt bei 100 stehen, „+“ gesperrt');
  // ein Klick ohne Zeiger (Tastatur) geht genau einen Schritt
  q(R, pm('chance:sterne', -1)).dispatchEvent(new c.FakeEvent('click', { detail: 0 }));
  sauber('Tastatur-Schritt');
  ok(arts().sterne.chance === 95, `Tastatur (Klick ohne Zeiger): genau ein Schritt (${arts().sterne.chance})`);

  // ---- Ziehen, Eintippen, Doppeltipp (Dropchance: Schiene unten feiner, Kurve 1,6)
  zieh('chance:sterne', 60);
  const halb = Math.round(100 * 0.5 ** 1.6);
  ok(arts().sterne.chance === halb && feld('chance:sterne') === String(halb) && text('[data-real="sterne"]') === `${halb} %`,
    `Ziehen auf die Mitte der Schiene: ${arts().sterne.chance} % (unten feiner: erwartet ${halb}), Feld und große Chance gleich`);
  m.type('[data-rg-feld="chance:sterne"]', '12,4');
  sauber('tippen 12,4');
  ok(arts().sterne.chance === 12 && feld('chance:sterne') === '12' && text('[data-echt="sterne"]').includes('12 %'), `Eintippen „12,4“ (Komma): aufs Raster 1 → ${arts().sterne.chance} %`);
  m.type('[data-rg-feld="chance:sterne"]', '250 %');
  sauber('tippen 250');
  ok(arts().sterne.chance === 100 && feld('chance:sterne') === '100' && toast().textContent.includes('Höchstens 100 %'), `Eintippen „250 %“: auf die Grenze 100 gesetzt, Hinweis „${toast().textContent}“`);
  const vorEsc = arts().sterne.staerke;
  const f1 = q(R, '[data-rg-feld="staerke:sterne"]');
  f1.value = '2.5';
  f1.dispatchEvent(new c.FakeEvent('keydown', { key: 'Escape' }));
  ok(arts().sterne.staerke === vorEsc && feld('staerke:sterne') === '1,05' && !m.backs, 'Eintippen und Esc: verworfen, das Feld zeigt wieder ×1,05, die Seite bleibt offen');
  m.type('[data-rg-feld="staerke:sterne"]', '2.5', false);
  q(R, '[data-rg-feld="staerke:sterne"]').dispatchEvent(new c.FakeEvent('keydown', { key: 'Enter' }));
  sauber('tippen 2.5 Enter');
  ok(arts().sterne.staerke === 2.5 && feld('staerke:sterne') === '2,5' && text('[data-worte="sterne"]') === '250 % der Wirkung', `Eintippen „2.5“ (Punkt) + Enter: ×2,5 (${arts().sterne.staerke})`);
  const b2 = q(R, '[data-rg-bahn="staerke:sterne"]');
  for (const t of [1000, 1200]) {
    q(R, '[data-rg-bahn="staerke:sterne"]').dispatchEvent(new c.FakeEvent('pointerdown', { pointerId: 8, button: 0, pointerType: 'touch', clientX: 90, clientY: 300, timeStamp: t }));
    c.winFire('pointerup', new c.FakeEvent('pointerup', { pointerId: 8, clientX: 90, clientY: 300, timeStamp: t + 60 }));
  }
  sauber('Doppeltipp');
  ok(!!b2 && arts().sterne.staerke === 1 && feld('staerke:sterne') === '1' && toast().textContent.includes('Werk'), `Doppeltipp auf die Schiene: zurück auf Werk ×1 (${arts().sterne.staerke})`);

  // ---- Planeten-Häkchen in der Karte
  tap('[data-act="planet"][data-t="glut:zuckerfrost"]');
  ok(arts().glut.planeten.join() === ['moosmond', 'zuckerfrost', ...expected.glut.slice(1)].join() && q(R, '[data-act="planet"][data-t="glut:zuckerfrost"]').classList.contains('sel') && q(R, '.ga-cell[data-t="zuckerfrost:glut"]').classList.contains('on'),
    `Häkchen: Glutkern fällt jetzt auf Zuckerfrost (in Planeten-Reihenfolge), Matrix zieht mit (${arts().glut.planeten.join(', ')})`);
  ok(toast().textContent.includes('Glutkern fällt jetzt auf Zuckerfrost'), 'Häkchen: kurze Meldung');
  tap('[data-act="planet"][data-t="glut:zuckerfrost"]');
  ok(!arts().glut.planeten.includes('zuckerfrost') && !q(R, '.ga-cell[data-t="zuckerfrost:glut"]').classList.contains('on'), 'Häkchen: zweiter Tipp nimmt es wieder ab');

  // ---- Matrix
  tap('.ga-cell[data-t="moosmond:zeit"]');
  ok(!arts().zeit.planeten.includes('moosmond') && q(R, '.ga-cell[data-t="moosmond:zeit"]').getAttribute('aria-pressed') === 'false' && !q(R, '[data-act="planet"][data-t="zeit:moosmond"]').classList.contains('sel'),
    'Matrix: Tipp nimmt Zeitperle von Moosmond, das Häkchen in der Karte zieht mit');
  tap('.ga-cell[data-t="moosmond:zeit"]');
  ok(arts().zeit.planeten.includes('moosmond'), 'Matrix: zweiter Tipp legt sie wieder hin');
  tap('.ga-cell[data-t="glutklumpen:glut"]');
  tap('.ga-cell[data-t="glutklumpen:zeit"]');
  const leer = R.querySelector('.ga-mrow.leer');
  ok(P.artefactsOn('glutklumpen').length === 0 && !!leer && leer.textContent.includes('Glutklumpen') && leer.textContent.includes('keins') && leer.textContent.includes('Meteore: leer, leer, leer'),
    'Matrix: Glutklumpen ohne Artefakt – „keins“, alle drei Meteore leer');
  const zf = R.querySelectorAll('.ga-mrow').find((r) => r.textContent.includes('Zuckerfrost'))!;
  ok(zf.textContent.includes('2 von 3') && zf.textContent.includes('Meteore: Sternenkranz, leer, Zeitperle'), `Matrix: Zuckerfrost zeigt ehrlich, was die Meteore tragen (${zf.textContent.trim().replace(/\s+/g, ' ')})`);
  ok(handlungen > 15 && unsauber.length === 0, `Artefakte: nach allen ${handlungen} Handlungen sauber und gespeichert` + (unsauber.length ? ` – ${unsauber.join('; ')}` : ''));
  const gespeichert = JSON.parse(c.store.get('ab.planets.v1') ?? '{}') as { artefacts?: Record<string, { chance: number; seltenheit: string }> };
  ok(gespeichert.artefacts?.glut?.chance === 60 && gespeichert.artefacts.glut.seltenheit === 'legendaer', 'Artefakte: im Speicher ab.planets.v1 steht der neue Stand');

  // ---- Zurücksetzen (nur die Artefakte) mit Rückfrage
  P.updatePlanets((d) => { d.planets.moosmond.wellen.anzahl = 3; });
  P.setSeed(42);
  tap('[data-act="ask"][data-v="reset"]');
  ok(!!R.querySelector('[data-tools] .gb-ask') && text('[data-tools] .gb-ask').includes('Nur die Artefakte'), 'Zurücksetzen: fragt erst in der Seite');
  tap('[data-act="no"]');
  ok(!R.querySelector('.gb-ask') && arts().glut.chance === 60, '„Nein, behalten“: nichts geändert');
  tap('[data-act="ask"][data-v="reset"]');
  tap('[data-act="yes"][data-v="reset"]');
  ok(JSON.stringify(arts()) === JSON.stringify(P.FACTORY_PLANETS.artefacts) && P.currentPlanets().planets.moosmond.wellen.anzahl === 3 && P.seedNow() === 42,
    'Zurücksetzen: Artefakte wie ab Werk, Planeten-Profil und Seed bleiben');
  ok(text('[data-state]').includes('Werkseinstellung') && off(q(R, '[data-act="ask"][data-v="reset"]')) && R.querySelectorAll('.ga-cell.on').length === facOn && text('[data-real="glut"]') === '100 %',
    'Zurücksetzen: Anzeige wieder „Werkseinstellung“, Matrix und Chancen wie ab Werk');

  // ---- eine Änderung von woanders
  P.updatePlanets((d) => { d.artefacts.zeit.chance = 50; d.artefacts.zeit.seltenheit = 'selten'; });
  ok(text('[data-real="zeit"]') === '35 %', `von woanders geändert (50 % × Selten 0,7): die Seite zeigt ${text('[data-real="zeit"]')}`);

  // ---- Esc und „Zurück“
  m.key('Escape');
  ok(m.backs === 1, 'Artefakte: Esc ruft back');
  m.stop();
  const pane = m.root.querySelector('[data-pane]')!.innerHTML;
  P.updatePlanets((d) => { d.artefacts.zeit.chance = 20; });
  ok(m.root.querySelector('[data-pane]')!.innerHTML === pane, 'Artefakte: geschlossen – eine Änderung zeichnet nichts mehr');
  const m2 = c.mount('gm-artefakte', (root, back) => mountGmArtefakte(root, { audio: c.audio as never, fx: c.fx as never, back }));
  m2.tap('.gm-down');
  ok(m2.built && m2.backs === 1, 'Artefakte: „Zurück“ (unten) ruft back');
  m2.stop();

  // ---- Ausgangszustand
  P.resetPlanets();
  P.setSeed(null);
  ok(P.isFactoryPlanets() && !c.store.has('ab.planets.v1'), 'Artefakte: Ausgangszustand wieder hergestellt');
  const klaenge = new Set(c.audio.played.slice(klangAb).map((p) => String(p[0])));
  ok([...klaenge].every((k) => ['tap', 'reveal', 'pick', 'crack', 'artefact'].includes(k)), `Artefakte: Klänge nur vorhandene (${[...klaenge].join(', ')})`);
  // der Klang-Mitschnitt ist für alle Seiten derselbe: meine Klänge bleiben nicht für die nächste Prüfung liegen
  c.audio.played.length = 0;

  // ---- gmartefakte.css
  const css = c.read('src/ui/gmartefakte.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const src = c.read('src/ui/gmartefakte.ts');
  const tiefe = [...css].reduce((n, ch) => n + (ch === '{' ? 1 : ch === '}' ? -1 : 0), 0);
  ok(tiefe === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'gmartefakte.css: Klammern gehen auf');
  const benutzt = new Set([...src.matchAll(/\bga-[a-z][\w-]*/g)].map((x) => x[0]));
  const gestaltet = new Set([...css.matchAll(/\.(ga-[a-z][\w-]*)/g)].map((x) => x[1]));
  const ohne = [...benutzt].filter((k) => !gestaltet.has(k)), tot = [...gestaltet].filter((k) => !benutzt.has(k));
  ok(ohne.length === 0 && tot.length === 0, `gmartefakte.css: ${benutzt.size} ga-Klassen im Code, alle gestaltet, keine tote Gestaltung` + (ohne.length ? ` – ohne Stil: ${ohne.join(', ')}` : '') + (tot.length ? ` – ohne Verwendung: ${tot.join(', ')}` : ''));
  // gerechnet: die Matrix auf dem Handy (375 px ≈ 39 em; Rand 2 × 1,2 em, Kartenpolster 2 × 1 em)
  const zeile = /\.ga-mrow \{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) repeat\(3, ([\d.]+)em\);[^}]*gap:\s*([\d.]+)em/.exec(css);
  const zelle = Number(zeile?.[1] ?? 0), luecke = Number(zeile?.[2] ?? 0);
  const fuerNamen = 39 - 2 * 1.2 - 2 * 1 - 3 * zelle - 3 * luecke;
  ok(!!zeile && zelle >= 4.76 && fuerNamen >= 14, `gmartefakte.css: Matrix-Zellen ${String(zelle).replace('.', ',')} em (≥ 4,76), für den Planetennamen bleiben ${fuerNamen.toFixed(1).replace('.', ',')} em von 39 em`);
  const zh = /\.ga-cell \{[^}]*height:\s*([\d.]+)em/.exec(css), spalte = /\.ga-nums \{[^}]*minmax\(([\d.]+)em/.exec(css);
  ok(Number(zh?.[1]) >= 4.76 && Number(spalte?.[1]) >= 24 && Number(spalte?.[1]) <= 39 - 2 * 1.2 - 2 * 1, `gmartefakte.css: Matrix-Zelle ${String(zh?.[1]).replace('.', ',')} em hoch, Regler-Spalte mindestens ${spalte?.[1]} em (passt in 39 em)`);
}
