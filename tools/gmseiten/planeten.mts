/** Prüfung der GM-Seite „Planeten“ (src/ui/gmplaneten.ts) im Gerüst tools/gmseiten-check.mts: Übersicht, Profil mit allen vier Reitern,
 * Regler (Plus/Minus ein Schritt, Gedrückthalten, Zahlenfeld), Auswahllisten (Teilchen, Tag/Nacht), Farben, Windrad, Strahlungszonen per Karten-Tipp, Gegner (Faktor / feste Zahl / an-aus, die letzte
 * Art bleibt), Wellen, Artefakte, Testlauf mit Seed (auch gesperrt), Zurücksetzen mit Rückfrage, Änderungen von außen, Esc und Zurück,
 * Merken des letzten Planeten, getippter Text beim Schließen. Nach jeder Handlung: der Stand ist sauber und so im Speicher.
 * Am Ende Ausgangszustand für die nächste Seite: alles auf Werk, kein Testlauf. Dazu gmplaneten.css (Klammern, Klassen). */
import type { Ctx } from '../gmseiten-check.mts';

export async function pruefe(c: Ctx) {
  const P = await import('../../src/game/planetprofile.ts');
  const { PLANETS } = await import('../../src/ui/lobbydata.ts');
  const E = await import('../../src/game/encounters.ts');
  const layout = await import('../../src/game/layout.ts');
  const { mountGmPlaneten } = await import('../../src/ui/gmplaneten.ts');
  const { ok, q, off, FakeEvent, store } = c;
  P.resetPlanets(); P.clearTestRun();
  c.audio.played.length = 0;

  const calls = { werte: [] as string[], test: 0 };
  const deps = (back: () => void, planet?: string) => ({
    audio: c.audio as never, fx: c.fx as never, art: c.art as never, back, planet,
    werte: (sp: string, id: string) => { calls.werte.push(`${sp}@${id}`); },
    testlauf: () => { calls.test++; },
  });
  let m = c.mount('gm-pla', (root, back) => mountGmPlaneten(root, deps(back)));
  const set = () => P.currentPlanets();
  const prof = (id = 'moosmond') => set().planets[id];
  const toast = () => q(m.root, '[data-toast]');
  const txt = (sel: string) => q(m.root, sel).textContent;
  /** was das Zahlenfeld eines Reglers zeigt */
  const feld = (key: string) => { const f = q(m.root, `[data-rg-feld="${key}"]`); return f.value || f.getAttribute('value') || ''; };
  /** eine Auswahlliste öffnen und einen Eintrag wählen */
  const waehle = (act: string, t: string, v: string) => { tap(`[data-al-knopf="${act}|${t}"]`); tap(`.al-lage [data-act="${act}"][data-v="${v}"]`); };

  // nach jeder Handlung: sauber (sanitize ändert nichts) und genau so gespeichert (Werk = nichts gespeichert)
  let actions = 0;
  const broken: string[] = [];
  const valid = (what: string) => {
    actions++;
    const s = set();
    const clean = JSON.stringify(P.sanitizePlanets(JSON.parse(JSON.stringify(s)))) === JSON.stringify(s);
    const kept = store.get(P.PLANETS_KEY);
    const stored = P.isFactoryPlanets(s) ? kept === undefined : kept === JSON.stringify(s);
    if (!clean || !stored) broken.push(`${what}${clean ? '' : ' (nicht sauber)'}${stored ? '' : ' (Speicher anders)'}`);
  };
  const tap = (sel: string) => { m.tap(sel); valid(sel); };
  const hold = (sel: string, ms = 100) => { m.hold(sel, ms); valid(`halten ${sel}`); };
  const type = (sel: string, v: string, commit = true) => { m.type(sel, v, commit); valid(`Text ${sel}`); };
  const clickAt = (sel: string, x: number, y: number) => {
    const el = q(m.root, sel);
    (el.querySelector('circle') ?? el).dispatchEvent(new FakeEvent('click', { detail: 1, clientX: x, clientY: y }));
    valid(`Tipp ${sel}`);
  };
  /** der Bildschirm-Punkt für (x, z) auf der Feldkarte (Ersatz-Rechteck 10/10/100/40, `meet` wie die Seite) */
  const W = layout.HALF_X * 2, H = layout.HALF_Z * 2;
  const tapField = (x: number, z: number) => {
    const s = Math.min(100 / W, 40 / H);
    clickAt('[data-map][data-t="zonen"]', 10 + (100 - W * s) / 2 + (x + layout.HALF_X) * s, 10 + (40 - H * s) / 2 + (z + layout.HALF_Z) * s);
  };
  /** die Gegner einer Art im Lauf, unabhängig gerechnet wie sim.ts (Brüche mit 0,5) */
  const imLauf = (sp: string, id = 'moosmond') => {
    const p = prof(id), map = P.shapeMap(E.mapOf(E.currentSet(), 'moosmond'), p, () => 0.5), sw = P.waveList(map.finale.swarm, p);
    const waves = sw.length ? p.wellen.anzahl : 0;
    let n = 0;
    for (const s of map.stages) { for (const g of s.groups) n += g.list.filter((x) => x === sp).length; n += s.guardians.filter((g) => g.sp === sp).length; }
    return n + sw.filter((x) => x === sp).length * waves;
  };
  const shown = (sp: string) => Number(txt(`[data-total="${sp}"] b`).replace('~', ''));
  const summe = () => Number(txt('[data-summe]').replace(/\D/g, ''));

  // ---------------------------------------------------------------- Übersicht
  ok(m.built && txt('h1') === 'Planeten' && m.root.querySelectorAll('[data-back]').length === 2, 'Planeten: die Seite baut sich, Kopf „Planeten“, zwei Wege zurück');
  const cards = m.root.querySelectorAll('.gp-planet');
  ok(cards.length === 15 && cards.every((card, i) => card.dataset.v === PLANETS[i].id
    && card.textContent.includes(`Planet ${i + 1} · ${PLANETS[i].name}`) && !!card.querySelector(i === 0 ? '.gp-open' : '.gp-lock')), `Übersicht: ${cards.length} Planetenkarten („Planet n · Name“)`);
  ok(m.root.querySelectorAll('.gp-planet .gp-lock').length === 14 && m.root.querySelectorAll('.gp-planet .gp-open').length === 1 && m.root.querySelectorAll('.gp-planet .gp-mod').length === 0, 'Übersicht: 1 offen, 14 gesperrt, keiner „geändert“');
  tap('[data-act="planet"][data-v="sturmzonen"]');
  ok(txt('h2').includes('Planet 15 · Sturmzonen'), 'Letzte Karte öffnet das Profil von Sturmzonen');
  tap('[data-act="alle"]');
  const glut = q(m.root, '.gp-planet[data-v="glutklumpen"]').textContent;
  ok(/Leben ×[\d,]+/.test(glut) && /Schaden ×[\d,]+/.test(glut) && /Tempo ×[\d,]+/.test(glut) && glut.includes('Strahlung 4/s') && glut.includes('Asche') && glut.includes('Glutkern') && !glut.includes('Sternenkranz') && glut.includes('Gegner im Lauf'), 'Übersicht Glutklumpen: Schwierigkeit, Wetter, Artefakte, Gegnerzahl');
  ok(txt('[data-state]').includes('Werkseinstellung') && off(q(m.root, '[data-act="ask"][data-v="reset-all"]')), 'Werk: Anzeige „Werkseinstellung“, „Alle zurücksetzen“ gesperrt');

  // ---------------------------------------------------------------- Profil, Reiter Klima
  tap('[data-act="planet"][data-v="moosmond"]');
  ok(txt('h2').includes('Planet 1 · Moosmond') && m.root.querySelectorAll('.gb-tab').length === 4 && q(m.root, '.gb-tab[data-v="klima"]').getAttribute('aria-selected') === 'true' && !!m.root.querySelector('[data-act="alle"]'), 'Profil Moosmond: Kopf, „‹ Alle Planeten“, vier Reiter, Klima gewählt');
  hold('[data-rg-pm="bodenK"][data-rg-d="1"]');
  ok(prof().klima.bodenK === 0.05 && txt('[data-rg-pm="bodenK"][data-rg-d="1"]') === '+' && feld('bodenK') === '5', `Boden-Umfärbung: ein Schritt → ${prof().klima.bodenK} (zeigt 5 %)`);
  hold('[data-rg-pm="nebelK"][data-rg-d="1"]', 1000);
  ok(prof().klima.nebelK >= 0.3, `Gedrückthalten zählt mehrfach: Nebel 0 → ${prof().klima.nebelK}`);
  tap('[data-act="farbe"][data-t="boden"][data-v="#ff6a2a"]');
  ok(prof().klima.boden === '#ff6a2a' && q(m.root, '[data-act="farbe"][data-t="boden"][data-v="#ff6a2a"]').classList.contains('sel'), 'Farbvorlage: Boden #ff6a2a, Feld markiert');
  type('[data-color="himmel"]', '#123456');
  ok(prof().klima.himmel === '#123456' && q(m.root, '[data-color="himmel"]').closest('.gp-pick')!.classList.contains('sel'), 'eigene Farbe (Farbwähler): Himmel #123456');
  waehle('teilchen', 'klima', 'schnee');
  ok(prof().klima.teilchen === 'schnee' && !m.root.querySelector('.al-lage') && txt('[data-al-knopf="teilchen|klima"]').includes('Schnee'), 'Teilchen (Auswahlliste): Schnee, die Liste ist wieder zu');
  type('[data-text="klima"]', 'Nebel   über dem Teich');
  ok(prof().klima.text === 'Nebel über dem Teich' && txt('[data-klimatext]') === 'Nebel über dem Teich', `Klima-Text bereinigt gespeichert („${prof().klima.text}“), Kopf zeigt ihn`);

  // ---------------------------------------------------------------- Reiter Welt
  tap('[data-act="tab"][data-v="welt"]');
  ok(!!m.root.querySelector('.gp-rose') && !!m.root.querySelector('[data-map][data-t="zonen"]'), 'Reiter Welt: Windrad und Feldkarte');
  hold('[data-rg-pm="wind"][data-rg-d="1"]', 1000);
  ok(prof().welt.wind.staerke >= 0.3, `Wind gedrückt halten: Stärke → ${prof().welt.wind.staerke}`);
  clickAt('[data-map][data-t="wind"]', 80, 30);
  ok(prof().welt.wind.richtung === 90, `Windrad: Tipp rechts → ${prof().welt.wind.richtung}° (nach rechts)`);
  clickAt('[data-map][data-t="wind"]', 60, 48);
  ok(prof().welt.wind.richtung === 0, `Windrad: Tipp unten → ${prof().welt.wind.richtung}° (zum Spieler)`);
  hold('[data-rg-pm="richtung"][data-rg-d="-1"]');
  ok(prof().welt.wind.richtung === 345, `Richtung-Stepper läuft im Kreis: 0° − 15° → ${prof().welt.wind.richtung}°`);
  hold('[data-rg-pm="boeen"][data-rg-d="1"]');
  hold('[data-rg-pm="schwerkraft"][data-rg-d="-1"]');
  hold('[data-rg-pm="dps"][data-rg-d="1"]');
  hold('[data-rg-pm="eis"][data-rg-d="1"]');
  ok(prof().welt.wind.boeen === 0.05 && prof().welt.schwerkraft === 0.95 && prof().welt.strahlung.dps === 0.5 && prof().welt.eis === 0.05, 'Böen, Schwerkraft, Strahlung, Eis: je ein Schritt');
  tap('[data-act="ueberall"]');
  ok(prof().welt.strahlung.ueberall && !!m.root.querySelector('.gp-zall'), 'Strahlung überall: an, die Karte zeigt es');
  tap('[data-act="ueberall"]');
  ok(!prof().welt.strahlung.ueberall, '… und wieder aus');
  tapField(5, -6);
  const z0 = prof().welt.strahlung.zonen;
  ok(z0.length === 1 && Math.abs(z0[0].x - 5) < 0.05 && Math.abs(z0[0].z + 6) < 0.05 && z0[0].r === 2.5 && m.root.querySelectorAll('.gp-zone').length === 1, `Karten-Tipp setzt eine Zone bei (${z0[0]?.x}, ${z0[0]?.z}), r 2,5`);
  tapField(-8, 10);
  tapField(5.6, -5.4);
  ok(prof().welt.strahlung.zonen.length === 1 && prof().welt.strahlung.zonen[0].x === -8, 'Tipp in eine Zone nimmt sie weg (die andere bleibt)');
  hold('[data-rg-pm="zoneR:0"][data-rg-d="1"]');
  ok(prof().welt.strahlung.zonen[0].r === 3, `Radius je Zone: 2,5 → ${prof().welt.strahlung.zonen[0].r}`);
  tap('[data-act="zone-weg"][data-t="0"]');
  ok(prof().welt.strahlung.zonen.length === 0, '×-Knopf entfernt die Zone');
  for (const [x, z] of [[-10, -15], [0, -15], [10, -15], [-10, 0], [10, 0], [0, 15]]) tapField(x, z);
  tapField(-10, 15);
  ok(prof().welt.strahlung.zonen.length === 6 && toast().dataset.tone === 'bad', `höchstens ${P.LIMITS.zonen} Zonen: die siebte wird verweigert`);
  ok(off(q(m.root, '[data-rg-pm="dauer"][data-rg-d="1"]')) && off(q(m.root, '[data-rg-pm="dauer"][data-rg-d="-1"]')), 'Tag/Nacht aus: die Dauer ist nicht bedienbar');
  waehle('tagnacht', 'welt', 'wechsel');
  hold('[data-rg-pm="dauer"][data-rg-d="1"]');
  ok(prof().welt.tagNacht.modus === 'wechsel' && prof().welt.tagNacht.dauer === 130, `Tag und Nacht: Wechsel, Dauer 120 → ${prof().welt.tagNacht.dauer} s`);

  // ---------------------------------------------------------------- Reiter Gegner
  tap('[data-act="tab"][data-v="gegner"]');
  ok(m.root.querySelectorAll('.gp-foe').length === 9 && m.root.querySelectorAll('.gp-foe img.gb-face').length === 9, 'Reiter Gegner: neun Arten mit Bild');
  hold('[data-rg-pm="leben"][data-rg-d="1"]');
  hold('[data-rg-pm="schaden"][data-rg-d="1"]');
  hold('[data-rg-pm="tempo"][data-rg-d="-1"]');
  ok(prof().schwierigkeit.leben === 1.05 && prof().schwierigkeit.schaden === 1.05 && prof().schwierigkeit.tempo === 0.95, 'Schwierigkeit: Leben, Schaden, Tempo je ein Schritt');
  const sp0 = shown('zwick'), sum0 = summe();
  ok(sp0 === imLauf('zwick') && sp0 > 0 && sum0 === ['zwick', 'falter', 'panzer', 'spucker', 'heiler', 'nippel', 'schimmerfalter', 'schimmerlaeufer', 'schimmerkriecher'].reduce((n, s) => n + imLauf(s), 0), `Zahlen wie im Lauf: Zwickkäfer ${sp0}, alle ${sum0}`);
  // feste Zahl: genau so viele in Gruppen und Schwarm, die Wächter dieser Art kommen dazu (shapeMap lässt sie stehen)
  const waechter = E.mapOf(E.currentSet(), 'moosmond').stages.reduce((n, s) => n + s.guardians.filter((g) => g.sp === 'zwick').length, 0);
  tap('[data-act="modus"][data-t="zwick"][data-v="fest"]');
  ok(prof().gegner.zwick.modus === 'fest' && shown('zwick') === 8 + waechter, `Feste Zahl: Zwickkäfer zeigt ${shown('zwick')} (8 ab Werk + ${waechter} Wächter)`);
  hold('[data-rg-pm="zahl:zwick"][data-rg-d="1"]');
  ok(prof().gegner.zwick.zahl === 9 && shown('zwick') === 9 + waechter && summe() === sum0 - sp0 + 9 + waechter, `Feste Zahl +1: angezeigt ${shown('zwick')}, Summe ${summe()}`);
  tap('[data-act="modus"][data-t="zwick"][data-v="faktor"]');
  hold('[data-rg-pm="faktor:zwick"][data-rg-d="1"]', 1000);
  ok(prof().gegner.zwick.faktor >= 1.5 && shown('zwick') === imLauf('zwick') && shown('zwick') > sp0, `Faktor ×${String(prof().gegner.zwick.faktor).replace('.', ',')}: Gesamtzahl ${sp0} → ${shown('zwick')}`);
  const rest = ['zwick', 'falter', 'panzer', 'spucker', 'heiler', 'nippel', 'schimmerfalter', 'schimmerlaeufer'];
  for (const sp of rest) tap(`[data-act="an"][data-t="${sp}"]`);
  ok(rest.every((s) => !prof().gegner[s as 'zwick'].an) && shown('zwick') === 0 && summe() === imLauf('schimmerkriecher'), `acht Arten aus: nur noch Schimmerkriecher (${summe()})`);
  tap('[data-act="an"][data-t="schimmerkriecher"]');
  ok(prof().gegner.schimmerkriecher.an && toast().dataset.tone === 'bad' && toast().textContent.includes('Nie ohne Gegner'), 'die letzte Art ausschalten: verweigert');
  for (const sp of rest) tap(`[data-act="an"][data-t="${sp}"]`);
  tap('[data-act="werte"][data-t="panzer"]');
  ok(calls.werte.join() === 'panzer@moosmond', `„Werte bearbeiten“ ruft werte(panzer, moosmond) (${calls.werte.join()})`);

  // ---------------------------------------------------------------- Reiter Wellen & Artefakte
  tap('[data-act="tab"][data-v="wellen"]');
  const wsum = () => Number(txt('[data-schwarm]'));
  hold('[data-rg-pm="anzahl"][data-rg-d="1"]');
  hold('[data-rg-pm="abstand"][data-rg-d="1"]');
  hold('[data-rg-pm="spawnrate"][data-rg-d="1"]');
  ok(prof().wellen.anzahl === 2 && prof().wellen.abstand === 15 && prof().wellen.spawnrate === 0.35, `Wellen 2, Abstand ${prof().wellen.abstand} s, Nachschub ${prof().wellen.spawnrate} s`);
  hold('[data-rg-pm="gegnerJeWelle"][data-rg-d="1"]', 1000);
  const gjw = prof().wellen.gegnerJeWelle;
  ok(gjw >= 5 && wsum() === gjw * 2, `Gegner je Welle gedrückt: ${gjw}, Schwarm ${wsum()} (× 2 Wellen)`);
  tap('[data-act="artefakt"][data-t="sterne"]');
  ok(!P.artefactsOn('moosmond').includes('sterne') && q(m.root, '[data-act="artefakt"][data-t="sterne"]').getAttribute('aria-pressed') === 'false', 'Artefakt „fällt hier“ aus: Sternenkranz nicht mehr auf Moosmond');
  tap('[data-act="artefakt"][data-t="sterne"]');
  ok(P.artefactsOn('moosmond').includes('sterne') && txt('[data-act="artefakt"][data-t="sterne"] em') === '100 %', 'und wieder an; daneben die Dropchance 100 %');

  // ---------------------------------------------------------------- Testlauf
  type('[data-text="seed"]', '42');
  tap('[data-act="start"]');
  const t1 = P.peekTestRun();
  ok(t1?.planet === 'moosmond' && t1.seed === 42 && calls.test === 1, `Testlauf mit Seed 42: ${JSON.stringify(t1)}, testlauf gerufen`);
  P.clearTestRun();
  type('[data-text="seed"]', '4x2');
  tap('[data-act="start"]');
  ok(calls.test === 1 && !P.peekTestRun() && toast().dataset.tone === 'bad', 'ungültiger Seed: verweigert, kein Start');
  tap('[data-act="wuerfel"]');
  const dice = (q(m.root, '[data-text="seed"]') as unknown as { getAttribute(k: string): string | null }).getAttribute('value') ?? '';
  ok(/^\d+$/.test(dice) && Number(dice) >= 1 && Number(dice) <= 999_999, `Würfel füllt eine Zufallszahl (${dice})`);
  tap('[data-act="alle"]');
  ok(m.root.querySelectorAll('.gp-planet').length === 15 && m.root.querySelectorAll('.gp-planet .gp-mod').length === 1, '„‹ Alle Planeten“: zurück zur Übersicht, Moosmond „geändert“');
  tap('[data-act="planet"][data-v="zuckerfrost"]');
  ok(txt('.gp-test').includes('Gesperrt – startet trotzdem als Testlauf') && off(q(m.root, '[data-act="ask"][data-v="reset-planet"]')), 'gesperrter Planet: Hinweis, Zurücksetzen gesperrt (Werk)');
  type('[data-text="seed"]', '7');
  tap('[data-act="start"]');
  ok(P.peekTestRun()?.planet === 'zuckerfrost' && P.peekTestRun()?.seed === 7 && calls.test === 2, 'Testlauf auf dem gesperrten Zuckerfrost mit Seed 7');
  type('[data-text="seed"]', '');
  tap('[data-act="start"]');
  ok(P.peekTestRun()?.planet === 'zuckerfrost' && P.peekTestRun()?.seed === null && calls.test === 3, 'leeres Seed-Feld: Seed des Sets / zufällig (null)');
  P.clearTestRun();

  // ---------------------------------------------------------------- Zurücksetzen mit Rückfrage
  tap('[data-act="tab"][data-v="gegner"]');
  const zBase = P.factoryProfile('zuckerfrost').schwierigkeit.leben;
  hold('[data-rg-pm="leben"][data-rg-d="1"]');
  const zNext = prof('zuckerfrost').schwierigkeit.leben;
  ok(zNext > zBase && !off(q(m.root, '[data-act="ask"][data-v="reset-planet"]')), 'Zuckerfrost geändert: Zurücksetzen frei');
  tap('[data-act="ask"][data-v="reset-planet"]');
  ok(!!m.root.querySelector('[data-act="yes"][data-v="reset-planet"]') && prof('zuckerfrost').schwierigkeit.leben === zNext, 'Zurücksetzen fragt erst nach');
  tap('[data-act="no"]');
  ok(!m.root.querySelector('[data-act="yes"]') && prof('zuckerfrost').schwierigkeit.leben === zNext, '„Nein, behalten“ behält');
  tap('[data-act="ask"][data-v="reset-planet"]');
  tap('[data-act="yes"][data-v="reset-planet"]');
  ok(JSON.stringify(prof('zuckerfrost')) === JSON.stringify(P.cleanProfile(P.factoryProfile('zuckerfrost'), 'zuckerfrost')) && prof('moosmond').klima.teilchen === 'schnee', 'Ja: nur Zuckerfrost zurück auf Werk, Moosmond bleibt geändert');

  // ---------------------------------------------------------------- von außen, Esc, Merken
  P.updatePlanets((dr) => { dr.planets.zuckerfrost.schwierigkeit.leben = 2; });
  ok(feld('leben') === '2', 'eine Änderung von außen zeichnet die Seite neu');
  q(m.root, '.gm-back').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
  ok(m.root.querySelectorAll('.gp-planet').length === 15 && m.backs === 0, 'Esc im Profil: zurück zur Übersicht (die Seite bleibt)');
  tap('[data-act="planet"][data-v="glutklumpen"]');
  tap('[data-act="tab"][data-v="welt"]');
  ok(m.root.querySelectorAll('.gp-zone').length === 3, 'Glutklumpen: drei Strahlungszonen ab Werk auf der Karte');
  type('[data-text="seed"]', '99');
  m.tap('.gm-back');
  ok(m.backs === 1, '„Zurück zum Game Master“ ruft back');
  m.stop();
  m = c.mount('gm-pla', (root, back) => mountGmPlaneten(root, deps(back)));
  ok(txt('h2').includes('Glutklumpen') && q(m.root, '.gb-tab[data-v="welt"]').getAttribute('aria-selected') === 'true' && (q(m.root, '[data-text="seed"]') as unknown as { getAttribute(k: string): string | null }).getAttribute('value') === '99', 'wieder geöffnet: zuletzt offener Planet, Reiter und Seed');
  m.stop();
  m = c.mount('gm-pla', (root, back) => mountGmPlaneten(root, deps(back, 'kristallgarten')));
  ok(txt('h2').includes('Planet 4 · Kristallgarten'), 'mit planet (Rückweg aus der Werkstatt): gleich dieses Profil');
  tap('[data-act="tab"][data-v="klima"]');
  type('[data-text="klima"]', 'Zuletzt getippt', false);
  m.stop();
  ok(prof('kristallgarten').klima.text === 'Zuletzt getippt', 'Schließen übernimmt getippten Text, der noch im Feld stand');
  valid('Schließen');
  const html = q(m.root, '[data-pane]').innerHTML;
  P.updatePlanets((dr) => { dr.planets.kristallgarten.klima.text = 'Von außen'; });
  ok(q(m.root, '[data-pane]').innerHTML === html, 'nach dem Schließen zeichnet nichts mehr (kein Zuhörer übrig)');

  // ---------------------------------------------------------------- alle zurücksetzen, Esc in der Übersicht
  m = c.mount('gm-pla', (root, back) => mountGmPlaneten(root, deps(back)));
  tap('[data-act="alle"]');
  ok(!P.isFactoryPlanets() && txt('[data-state]').includes('Geändert') && !off(q(m.root, '[data-act="ask"][data-v="reset-all"]')), 'geändert: Anzeige „Geändert“, „Alle Planeten zurücksetzen“ frei');
  tap('[data-act="ask"][data-v="reset-all"]');
  tap('[data-act="yes"][data-v="reset-all"]');
  ok(P.isFactoryPlanets() && !store.has(P.PLANETS_KEY) && txt('[data-state]').includes('Werkseinstellung') && m.root.querySelectorAll('.gp-planet .gp-mod').length === 0, 'Alle Planeten zurücksetzen (mit Rückfrage): Werk, nichts mehr gespeichert');
  m.key('Escape');
  ok(m.backs === 1, 'Esc in der Übersicht ruft back');
  m.stop();

  ok(broken.length === 0, `nach ${actions} Handlungen war der Stand immer sauber und so gespeichert${broken.length ? ` – nicht bei: ${broken.join('; ')}` : ''}`);
  const klaenge = new Set(c.audio.played.map((x) => String(x[0])));
  ok([...klaenge].every((k) => ['tap', 'reveal', 'pick', 'crack', 'artefact', 'grow'].includes(k)), `Klänge nur vorhandene: ${[...klaenge].join(', ')}`);
  c.audio.played.length = 0;
  P.resetPlanets(); P.clearTestRun();
  ok(P.isFactoryPlanets() && !P.peekTestRun() && !store.has(P.PLANETS_KEY), 'Ausgangszustand für die nächste Seite: Werk, kein Testlauf');

  // ---------------------------------------------------------------- gmplaneten.css
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
  const css = strip(c.read('src/ui/gmplaneten.css'));
  const src = strip(c.read('src/ui/gmplaneten.ts')).replace(/^\s*\/\/.*$/gm, '');
  const depth = [...css].reduce((n, ch) => (n < 0 ? n : n + (ch === '{' ? 1 : ch === '}' ? -1 : 0)), 0);
  ok(depth === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'gmplaneten.css: Klammern gehen auf');
  const used = new Set([...src.matchAll(/\bgp-[a-z][\w-]*/g)].map((x) => x[0]));
  const styled = new Set([...css.matchAll(/\.(gp-[a-z][\w-]*)/g)].map((x) => x[1]));
  const unstyled = [...used].filter((k) => !styled.has(k)), dead = [...styled].filter((k) => !used.has(k));
  ok(unstyled.length === 0 && dead.length === 0, `gmplaneten.css: ${used.size} gp-Klassen im Code, alle gestaltet, keine tote Gestaltung${unstyled.length ? ` – ohne Stil: ${unstyled.join(', ')}` : ''}${dead.length ? ` – ohne Verwendung: ${dead.join(', ')}` : ''}`);
  ok(/@media \(min-width: 880px\) and \(min-height: 560px\)/.test(css) && /width: 4\.8em; height: 4\.8em/.test(css), 'gmplaneten.css: eigene Anordnung am Rechner, Farbfelder 4,8 em (≥ 4,76 em)');
}
