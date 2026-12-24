/** Prüfung der GM-Seite „Freischaltungen“ (src/ui/gmfreischalt.ts, Daten src/game/freischalt.ts), läuft in tools/gmseiten-check.mts.
 *  - Planeten öffnen / sperren → `freischalt().planeten`, `PLANETS[i].open` und `canStart` folgen; zurück auf Werk entfernt den Eintrag;
 *    der letzte offene Planet bleibt offen
 *  - Level / Punkte / Kristalle als Regler (src/ui/gmregler.ts): Plus/Minus (ein Schritt, Gedrückthalten mit größeren Schritten nach 10 und
 *    30 Wiederholungen, Tastatur), Grenzen, Ziehen auf der Schiene (Punkte: unten feiner), Zahlenfeld (Komma, Tausenderpunkte, außerhalb →
 *    Grenze + Hinweis, keine Zahl → nichts geändert, Esc verwirft), Doppeltipp = Startwert der Lobby, „nicht gesetzt“ → null, `lobbyWerte()`;
 *    eine Ersatz-Lobby an `bindeLobby` bekommt nach jeder Änderung die Werte
 *  - Mutationen an / aus, je Platz und gesamt → `modFrei`, und `rollMutations` zieht nur freie
 *  - Bestiarium: freischalten, Zähler als Regler (Halten, nie unter 1, Eintippen), löschen mit Rückfrage; `triff` von außen → die Seite zeigt es
 *  - Vorlagen mit Rückfrage; Export / Import (Müll ändert nichts); jeder gespeicherte Stand ist sauber und steht im Speicher
 *  - `sanitizeFreischalt` mit 300 kaputten Eingaben; Esc / Zurück; CSS (Klammern, jede gf-Klasse gestaltet und benutzt). */
import type { Ctx } from '../gmseiten-check.mts';

export async function pruefe(c: Ctx) {
  const { ok, q, off, store, FakeEvent } = c;
  const F = await import('../../src/game/freischalt.ts');
  const L = await import('../../src/ui/lobbydata.ts');
  const E = await import('../../src/game/encounters.ts');
  const { mountGmFreischalt } = await import('../../src/ui/gmfreischalt.ts');
  F.freischaltZurueck();
  const KEY = F.FREISCHALT_KEY;
  ok(KEY === 'ab.freischalt.v1' && store.get(KEY) === undefined && F.istWerkFreischalt(), 'Start: Werk, nichts gespeichert');

  // eine Ersatz-Lobby, die mitschreibt
  const lobbyLog: { level?: number; punkte?: number; kristalle?: number }[] = [];
  const unbind = F.bindeLobby({
    setProfile: (p) => { lobbyLog.push({ level: p.level }); },
    setWallet: (w) => { const last = lobbyLog[lobbyLog.length - 1]; Object.assign(last, w); },
  });
  const lobbyNow = () => lobbyLog[lobbyLog.length - 1];
  ok(lobbyNow()?.level === 1 && lobbyNow()?.punkte === 0 && lobbyNow()?.kristalle === 0, 'bindeLobby: die Ersatz-Lobby bekommt gleich die Werte des Werks');

  const m = c.mount('gm-freischalt', (root, back) => mountGmFreischalt(root, { audio: c.audio as never, fx: c.fx as never, art: c.art as never, back }));
  const root = m.root;
  ok(m.built && q(root, 'h1').textContent === 'Freischaltungen' && root.querySelectorAll('[data-back]').length === 2, 'die Seite baut sich: Kopf „Freischaltungen“, zwei Wege zurück');
  ok(root.querySelectorAll('.gb-tab').length === 4, 'vier Reiter (Planeten & Lobby, Mutationen, Bestiarium, Fortschritt)');
  const toast = () => q(root, '[data-toast]');
  const tab = (v: string) => { const b = q(root, `.gb-tab[data-v="${v}"]`); if (b.getAttribute('aria-selected') !== 'true') b.click(); };

  // nach jeder Aktion: sauber, im Speicher (Werk = nichts gespeichert), die Lobby kennt die Werte
  let actions = 0;
  const invalid: string[] = [];
  const valid = (what: string) => {
    actions++;
    const s = F.freischalt();
    const clean = JSON.stringify(F.sanitizeFreischalt(JSON.parse(JSON.stringify(s)))) === JSON.stringify(s);
    const kept = store.get(KEY);
    const stored = F.istWerkFreischalt(s) ? kept === undefined : kept === JSON.stringify(s);
    const w = F.lobbyWerte(), l = lobbyNow();
    const lobby = !!l && l.level === w.level && l.punkte === w.punkte && l.kristalle === w.kristalle;
    const planets = L.PLANETS.every((p) => p.open === F.planetOffen(p.id));
    if (!clean || !stored || !lobby || !planets) invalid.push(`${what}${clean ? '' : ' (nicht sauber)'}${stored ? '' : ' (Speicher anders)'}${lobby ? '' : ' (Lobby anders)'}${planets ? '' : ' (PLANETS anders)'}`);
  };
  const tap = (sel: string, what = sel) => { const e = m.tap(sel); valid(what); return e; };
  const hold = (sel: string, ms: number) => { m.hold(sel, ms); valid(`halten ${sel}`); };
  const key1 = (sel: string) => { q(root, sel).dispatchEvent(new FakeEvent('click', { detail: 0 })); valid(`Tastatur ${sel}`); };
  /** Plus/Minus eines Reglers */
  const pm = (key: string, d: 1 | -1) => `[data-rg-pm="${key}"][data-rg-d="${d}"]`;
  /** was das Zahlenfeld zeigt (nach dem Zeichnen steht es im Attribut, unter dem Finger in .value) */
  const feld = (key: string) => { const f = q(root, `[data-rg-feld="${key}"]`); return f.value || f.getAttribute('value') || ''; };
  const tippe = (key: string, v: string) => { m.type(`[data-rg-feld="${key}"]`, v); valid(`tippen ${key} ${v}`); };
  /** ein Finger auf der Schiene: hin, seitwärts nach x, los (die Schiene ist im Ersatz-DOM 10 … 110 px breit) */
  const zieh = (key: string, x: number) => {
    q(root, `[data-rg-bahn="${key}"]`).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 7, button: 0, pointerType: 'touch', clientX: 50, clientY: 300 }));
    c.winFire('pointermove', new FakeEvent('pointermove', { pointerId: 7, clientX: x, clientY: 302 }));
    c.winFire('pointerup', new FakeEvent('pointerup', { pointerId: 7, clientX: x, clientY: 302 }));
    valid(`ziehen ${key}`);
  };
  /** zwei schnelle Tipps auf die Schiene (weniger als 360 ms auseinander) */
  const doppeltipp = (key: string, t0: number) => {
    for (const t of [t0, t0 + 200]) {
      q(root, `[data-rg-bahn="${key}"]`).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 8, button: 0, pointerType: 'touch', clientX: 90, clientY: 300, timeStamp: t }));
      c.winFire('pointerup', new FakeEvent('pointerup', { pointerId: 8, clientX: 90, clientY: 300, timeStamp: t + 60 }));
    }
    valid(`Doppeltipp ${key}`);
  };
  /** so weit kommt man mit Halten: sofort ein Schritt, nach 420 ms alle 90 ms einer; Schritt s, nach 10 Wiederholungen h1, nach 30 h2
   * (jeder Schritt landet auf seinem Raster, wie reglerSchritt in gmregler.ts) */
  const gehalten = (v: number, ms: number, s: number, [h1, h2]: readonly [number, number], lo: number, hi: number) => {
    const n = ms < 420 ? 1 : 1 + Math.floor((ms - 420) / 90);
    for (let i = 0; i < n; i++) { const st = i > 30 ? h2 : i > 10 ? h1 : s; v = Math.min(hi, Math.max(lo, Math.round((v + st) / st) * st)); }
    return v;
  };

  // ---------------------------------------------------------------- Planeten
  tab('planeten');
  ok(root.querySelectorAll('.gf-planet').length === L.PLANETS.length && root.querySelectorAll('.gf-ball').length === L.PLANETS.length, `je Planet eine Zeile mit Farb-Ball (${L.PLANETS.length})`);
  const zf = L.PLANETS.find((p) => p.id === 'zuckerfrost')!, moos = L.PLANETS.find((p) => p.id === 'moosmond')!;
  ok(!zf.open && !L.canStart(zf) && q(root, '[data-planet="zuckerfrost"]').textContent.includes('ab Werk gesperrt'), 'Zuckerfrost ab Werk gesperrt (die Zeile sagt es)');
  tap('[data-act="planet"][data-t="zuckerfrost"]', 'Zuckerfrost öffnen');
  ok(F.freischalt().planeten.zuckerfrost === true && zf.open && L.canStart(zf) && q(root, '[data-planet="zuckerfrost"]').textContent.includes('geändert'), 'öffnen: freischalt().planeten, PLANETS[].open, canStart folgen; „geändert“ markiert');
  ok(JSON.parse(store.get(KEY) ?? '{}').planeten?.zuckerfrost === true, '… gespeichert unter ab.freischalt.v1');
  tap('[data-act="planet"][data-t="moosmond"]', 'Moosmond sperren');
  ok(F.freischalt().planeten.moosmond === false && !moos.open && !L.canStart(moos), 'Moosmond sperren (Zuckerfrost ist offen): gesperrt, nicht startbar');
  tap('[data-act="planet"][data-t="zuckerfrost"]', 'letzten sperren?');
  ok(zf.open && F.freischalt().planeten.zuckerfrost === true && toast().dataset.tone === 'bad', 'den letzten offenen Planeten sperren: abgelehnt, mit Hinweis');
  tap('[data-act="planet"][data-t="moosmond"]', 'Moosmond auf');
  tap('[data-act="planet"][data-t="zuckerfrost"]', 'Zuckerfrost zu');
  ok(!('moosmond' in F.freischalt().planeten) && !('zuckerfrost' in F.freischalt().planeten) && moos.open && !zf.open && F.istWerkFreischalt() && store.get(KEY) === undefined, 'zurück auf den Werkswert entfernt den Eintrag (Werk, nichts gespeichert)');

  // ---------------------------------------------------------------- Lobby-Werte (Regler)
  ok(root.querySelectorAll('.gf-wert .rg').length === 3 && root.querySelectorAll('.gf-wert .rg-bahn[role="slider"]').length === 3 && root.querySelectorAll('.gf-wert .rg-werk').length === 3 && !root.querySelector('[data-step]') && !root.querySelector('input[data-text]'),
    'Lobby-Werte: drei Regler (Schiene als Slider, Werk-Marke), keine alten Stepper und Textfelder mehr');
  ok(feld('level') === '1' && feld('punkte') === '0' && feld('kristalle') === '0' && q(root, '[data-rg="level"] [data-rg-wort]').textContent === 'wie die Lobby',
    'Lobby-Werte: die Zahlenfelder zeigen 1 / 0 / 0, daneben „wie die Lobby“ (nicht gesetzt)');
  ok(off(q(root, pm('level', -1))) && off(q(root, '[data-act="unset"][data-t="level"]')), 'Level 1 (Werk): Minus aus, „wie die Lobby“ aus');
  hold(pm('level', 1), 0);
  ok(F.freischalt().level === 2 && F.lobbyWerte().level === 2 && lobbyNow().level === 2 && feld('level') === '2' && q(root, '[data-rg="level"] [data-rg-wort]').textContent === '', 'Level: ein Schritt → 2, die Lobby bekommt es, „wie die Lobby“ ist weg');
  hold(pm('level', 1), 1000);
  ok(F.freischalt().level === 9, `Level gedrückt halten (1 s): ${F.freischalt().level} (7 Schritte)`);
  hold(pm('level', 1), 30_000);
  ok(F.freischalt().level === 99 && off(q(root, pm('level', 1))), 'lange halten endet an der Grenze 99, Plus ist dann aus');
  key1(pm('level', -1));
  ok(F.freischalt().level === 98, 'Tastatur (Klick ohne Zeiger): ein Schritt zurück');
  // Ziehen: die Mitte der Schiene ist die Mitte von 1 … 99
  zieh('level', 60);
  ok(F.freischalt().level === 50 && feld('level') === '50' && lobbyNow().level === 50, `Ziehen auf die Mitte der Schiene: Level ${F.freischalt().level} (erwartet 50), die Lobby folgt`);
  // Eintippen: Komma, außerhalb, Esc
  tippe('level', '12,4');
  ok(F.freischalt().level === 12 && feld('level') === '12', `Eintippen „12,4“ (Komma): aufs Raster 1 → ${F.freischalt().level}`);
  tippe('level', '0');
  ok(F.freischalt().level === 1 && feld('level') === '1' && toast().dataset.tone === 'warn' && toast().textContent.includes('Mindestens 1'), `Eintippen „0“: auf die Grenze 1 gesetzt, Hinweis „${toast().textContent}“`);
  tippe('level', '17');
  const fl = q(root, '[data-rg-feld="level"]');
  fl.value = '80';
  fl.dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
  ok(F.freischalt().level === 17 && feld('level') === '17' && m.backs === 0, 'Eintippen und Esc: verworfen, das Feld zeigt wieder 17, die Seite bleibt offen');
  // Doppeltipp: zurück auf den Startwert der Lobby
  doppeltipp('level', 5000);
  ok(F.freischalt().level === L.START_STATE.level && feld('level') === '1' && toast().textContent.includes('Werk'), `Doppeltipp auf die Schiene: zurück auf den Startwert ${L.START_STATE.level} („${toast().textContent}“)`);
  tap('[data-act="unset"][data-t="level"]', 'Level nicht gesetzt');
  ok(F.freischalt().level === null && F.lobbyWerte().level === L.START_STATE.level && lobbyNow().level === 1, '„wie die Lobby“ → null, die Lobby zeigt wieder 1');

  hold(pm('punkte', 1), 0);
  ok(F.freischalt().punkte === 100 && lobbyNow().punkte === 100, 'Punkte: ein Schritt → 100');
  hold(pm('punkte', 1), 1000);
  ok(F.freischalt().punkte === 800, `Punkte gedrückt halten (1 s): ${F.freischalt().punkte}`);
  const p4soll = gehalten(800, 4000, 100, [1000, 10_000], 0, 999_999);
  hold(pm('punkte', 1), 4000);
  const p4 = F.freischalt().punkte ?? 0;
  ok(p4 > 10_000 && p4 === p4soll, `länger halten: größere Schritte (4 s → ${p4}, erwartet ${p4soll}: 11 × 100, 20 × 1000, dann je 10 000)`);
  hold(pm('punkte', 1), 60_000);
  ok(F.freischalt().punkte === 999_999 && off(q(root, pm('punkte', 1))), `Grenze oben: ${F.freischalt().punkte}`);
  hold(pm('punkte', -1), 60_000);
  ok(F.freischalt().punkte === 0 && off(q(root, pm('punkte', -1))), 'Grenze unten: 0');
  tippe('punkte', '12345');
  ok(F.freischalt().punkte === 12345 && lobbyNow().punkte === 12345 && feld('punkte') === '12345', 'Zahlenfeld: 12345 Punkte');
  tippe('punkte', '5000000');
  ok(F.freischalt().punkte === 999_999 && toast().dataset.tone === 'warn' && toast().textContent.includes('Höchstens 999999'), `zu groß: auf 999999 begrenzt, mit Hinweis („${toast().textContent}“)`);
  tippe('punkte', 'viele');
  ok(F.freischalt().punkte === 999_999 && feld('punkte') === '999999' && toast().textContent.includes('keine Zahl'), `keine Zahl: abgelehnt, nichts geändert („${toast().textContent}“)`);
  tippe('punkte', '12.500');
  ok(F.freischalt().punkte === 12_500 && feld('punkte') === '12500', `Tausenderpunkt „12.500“: ${F.freischalt().punkte} Punkte (nicht 12,5)`);
  zieh('punkte', 60);
  const halb = Math.round(999_999 * 0.5 ** 3);
  ok(F.freischalt().punkte === halb && feld('punkte') === String(halb) && lobbyNow().punkte === halb, `Ziehen auf die Mitte: ${F.freischalt().punkte} Punkte (Schiene unten feiner: erwartet ${halb})`);
  doppeltipp('punkte', 9000);
  ok(F.freischalt().punkte === 0 && feld('punkte') === '0' && toast().textContent.includes('Werk'), 'Punkte: Doppeltipp → 0 (Startwert der Lobby)');
  tap('[data-act="unset"][data-t="punkte"]', 'Punkte nicht gesetzt');
  ok(F.freischalt().punkte === null && lobbyNow().punkte === 0, 'Punkte „wie die Lobby“ → null');

  hold(pm('kristalle', 1), 0);
  ok(F.freischalt().kristalle === 10, 'Kristalle: ein Schritt → 10');
  hold(pm('kristalle', 1), 120_000);
  ok(F.freischalt().kristalle === 99_999 && lobbyNow().kristalle === 99_999 && off(q(root, pm('kristalle', 1))), 'Kristalle: Grenze 99999, Plus aus');
  tippe('kristalle', '42');
  ok(F.freischalt().kristalle === 42 && F.lobbyWerte().kristalle === 42, 'Kristalle tippen: 42');
  tap('[data-act="unset"][data-t="kristalle"]', 'Kristalle nicht gesetzt');
  ok(F.freischalt().kristalle === null && F.istWerkFreischalt() && store.get(KEY) === undefined, 'alles wieder nicht gesetzt: Werk, nichts gespeichert');
  ok(lobbyLog.length > 20, `die Ersatz-Lobby bekam ${lobbyLog.length} Mal neue Werte (nach jeder Änderung)`);

  // ---------------------------------------------------------------- Mutationen
  tab('mutationen');
  ok(root.querySelectorAll('[data-act="mod"]').length === F.MOD_IDS.length && root.querySelectorAll('.gb-mgroup').length === 6, `alle ${F.MOD_IDS.length} Mutationen, nach sechs Plätzen gruppiert`);
  ok(root.textContent.includes('Wächter und Anführer behalten ihre') && root.textContent.includes(`${F.MOD_IDS.length} von ${F.MOD_IDS.length} frei`), 'ehrlicher Hinweis und Zähler „26 von 26 frei“');
  tap('[data-act="mod"][data-t="helm"]', 'Helm aus');
  ok(!F.modFrei('helm') && F.modFrei('hoerner') && F.freischalt().mods?.length === F.MOD_IDS.length - 1, 'Helm aus: modFrei("helm") = false');
  let r = 1;
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const rolls = Array.from({ length: 50 }, () => E.rollMutations({ mutations: ['hoerner', 'helm'], perEnemy: 1 }, rnd)).flat();
  ok(rolls.length === 50 && rolls.every((x) => x === 'hoerner'), `rollMutations: bei 50 Würfen nie der gesperrte Helm (${new Set(rolls).size} verschiedene)`);
  tap('[data-act="mod"][data-t="helm"]', 'Helm an');
  const rolls2 = Array.from({ length: 50 }, () => E.rollMutations({ mutations: ['hoerner', 'helm'], perEnemy: 1 }, rnd)).flat();
  ok(F.freischalt().mods === null && rolls2.includes('helm') && rolls2.includes('hoerner'), 'Helm wieder an: alle frei (mods = null), beide kommen vor');
  tap('[data-act="mods-none"][data-t="kopf"]', 'Kopf keine');
  ok(['hoerner', 'augen', 'helm'].every((id) => !F.modFrei(id)) && F.modFrei('leucht') && off(q(root, '[data-act="mods-none"][data-t="kopf"]')), 'Platz Kopf: „Keine“ sperrt nur die Kopf-Mutationen');
  ok(E.rollMutations({ mutations: ['hoerner', 'helm'], perEnemy: 2 }, rnd).length === 0, '… dann zieht rollMutations aus [Hörner, Helm] nichts');
  tap('[data-act="mods-all"][data-t="kopf"]', 'Kopf alle');
  ok(F.freischalt().mods === null, 'Platz Kopf: „Alle frei“ → wieder alle');
  tap('[data-act="mods-none"][data-t=""]', 'gesamt keine');
  ok(F.freischalt().mods?.length === 0 && F.MOD_IDS.every((id) => !F.modFrei(id)) && !!root.querySelector('.gb-warn'), 'gesamt „Keine“: keine Mutation frei, mit Warnung');
  tap('[data-act="mods-all"][data-t=""]', 'gesamt alle');
  ok(F.freischalt().mods === null && F.istWerkFreischalt(), 'gesamt „Alle frei“: Werk');

  // ---------------------------------------------------------------- Bestiarium
  tab('bestiarium');
  ok(root.querySelectorAll('.gf-beast').length === F.ARTEN.length && root.querySelectorAll('.gf-unseen').length === F.ARTEN.length && q(root, '.gf-beast[data-sp="zwick"]').textContent.includes('noch nie getroffen'), `je Art eine Karte (${F.ARTEN.length}), alle als Silhouette „noch nie getroffen“`);
  ok(q(root, '.gf-beast[data-sp="zwick"] img').getAttribute('src') === 'z.png', 'mit dem Bild der Art');
  tap('[data-act="beast"][data-t="zwick"]', 'Zwick freischalten');
  ok(F.getroffen('zwick') === 1 && q(root, '.gf-beast[data-sp="zwick"]').textContent.includes('getroffen: 1×') && !q(root, '.gf-beast[data-sp="zwick"]').querySelector('.gf-unseen'), 'freischalten → 1× getroffen, Bild hell');
  ok(!!root.querySelector('.gf-beast[data-sp="zwick"] [data-rg="z:zwick"]') && feld('z:zwick') === '1' && off(q(root, pm('z:zwick', -1))) && !root.querySelector('[data-rg="z:falter"]'),
    'Zähler als Regler (1×, Minus aus: auf 0 nur über den Schalter); nie getroffene Arten haben keinen');
  // unter dem Finger zieht die Zeile „getroffen: n×“ schon mit
  q(root, pm('z:zwick', 1)).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  const unterFinger = q(root, '.gf-beast[data-sp="zwick"] [data-seen]').textContent;
  c.clock.tick(1000);
  c.letGo();
  valid('Zähler halten');
  ok(F.getroffen('zwick') === 8 && unterFinger === 'getroffen: 2×', `Zähler halten: ${F.getroffen('zwick')}× (unter dem Finger stand schon „${unterFinger}“)`);
  ok(off(q(root, pm('z:zwick', -1))) === false, 'Zähler über 1: Minus an');
  hold(pm('z:zwick', -1), 10_000);
  ok(F.getroffen('zwick') === 1 && off(q(root, pm('z:zwick', -1))) && 'zwick' in F.freischalt().bestiarium, 'Zähler lange runter: bleibt bei 1 stehen (der Eintrag bleibt), Minus aus');
  tippe('z:zwick', '0');
  ok(F.getroffen('zwick') === 1 && toast().textContent.includes('Mindestens 1'), 'Zähler „0“ eintippen: bleibt 1 mit Hinweis (löschen nur über den Schalter mit Rückfrage)');
  tippe('z:zwick', '7');
  ok(F.getroffen('zwick') === 7 && q(root, '.gf-beast[data-sp="zwick"] [data-seen]').textContent === 'getroffen: 7×', 'Zähler „7“ eintippen: 7×');
  const before = F.getroffen('zwick');
  F.triff('zwick');
  ok(F.getroffen('zwick') === before + 1 && q(root, '.gf-beast[data-sp="zwick"] [data-seen]').textContent === `getroffen: ${before + 1}×`, 'triff("zwick") von außen: der Zähler steigt, die Seite zeigt es gleich (onFreischalt)');
  valid('triff');
  tap('[data-act="beast"][data-t="zwick"]', 'Zwick löschen?');
  ok(F.getroffen('zwick') === before + 1 && !!root.querySelector('.gb-ask'), 'ausschalten fragt erst (der Zähler wäre weg)');
  tap('[data-act="no"]', 'nein');
  ok(F.getroffen('zwick') === before + 1 && !root.querySelector('.gb-ask'), '„Nein“ behält den Zähler');
  tap('[data-act="beast"][data-t="zwick"]');
  q(root, '.gb-ask').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
  ok(!root.querySelector('.gb-ask') && m.backs === 0, 'Esc schließt erst die Rückfrage, die Seite bleibt');
  tap('[data-act="beast"][data-t="zwick"]');
  tap('[data-act="yes"][data-v="del:zwick"]', 'Zwick löschen');
  ok(F.getroffen('zwick') === 0 && !('zwick' in F.freischalt().bestiarium) && q(root, '.gf-beast[data-sp="zwick"]').textContent.includes('noch nie getroffen'), '„Ja“: Eintrag weg, wieder „noch nie getroffen“');
  tap('[data-act="beasts-all"]', 'alle Arten');
  ok(F.ARTEN.every((sp) => F.getroffen(sp) === 1) && !root.querySelector('.gf-unseen'), '„Alle freischalten“: jede Art 1×');
  tap('[data-act="ask"][data-v="beasts-none"]');
  tap('[data-act="yes"][data-v="beasts-none"]', 'alle löschen');
  ok(F.ARTEN.every((sp) => F.getroffen(sp) === 0) && F.istWerkFreischalt(), '„Alle löschen“ (mit Rückfrage): Bestiarium leer');

  // ---------------------------------------------------------------- Fortschritt: Vorlagen
  tab('fortschritt');
  ok(root.querySelectorAll('.gf-preset').length === 4 && !!root.querySelector('.gf-sum'), 'vier Vorlagen und der Stand in Kürze');
  for (const id of ['anfaenger', 'mitte', 'alles', 'werk'] as const) {
    tap(`[data-act="ask"][data-v="vorlage:${id}"]`, `Vorlage ${id}?`);
    const asked = !!root.querySelector(`[data-act="yes"][data-v="vorlage:${id}"]`);
    tap(`[data-act="yes"][data-v="vorlage:${id}"]`, `Vorlage ${id}`);
    const want = JSON.stringify(F.vorlage(id));
    ok(asked && JSON.stringify(F.freischalt()) === want && q(root, `[data-v="vorlage:${id}"]`).classList.contains('on'), `Vorlage „${id}“ fragt erst, setzt dann genau den erwarteten Stand`);
  }
  tap('[data-act="ask"][data-v="vorlage:alles"]'); tap('[data-act="yes"][data-v="vorlage:alles"]', 'alles');
  ok(L.PLANETS.every((p) => p.open && L.canStart(p)) && F.lobbyWerte().level === 50 && lobbyNow().level === 50 && F.ARTEN.every((sp) => F.getroffen(sp) === 25), '„Alles frei“: alle Planeten startbar, Level 50 in der Lobby, alle Arten 25×');
  ok(root.querySelector('.gf-sum')!.textContent.includes(`${L.PLANETS.length} von ${L.PLANETS.length} offen`), 'der Stand in Kürze folgt');
  tap('[data-act="ask"][data-v="vorlage:anfaenger"]'); tap('[data-act="yes"][data-v="vorlage:anfaenger"]', 'anfänger');
  ok(L.PLANETS.filter((p) => p.open).map((p) => p.id).join() === 'moosmond' && F.freischalt().mods!.length < F.MOD_IDS.length && !F.istWerkFreischalt(), '„Anfänger“: nur Moosmond, wenige Mutationen');

  // ---------------------------------------------------------------- Speicher: Export / Import / Werk
  ok(q(root, '[data-state]').textContent.includes('Geändert'), 'Speicher-Kasten: „Geändert“');
  tap('[data-act="export"]', 'Export');
  ok(q(root, '[data-io]').textContent === JSON.stringify(F.freischalt(), null, 2) && toast().dataset.tone === 'good', 'Export: der Text steht im Feld');
  const exported = q(root, '[data-io]').textContent;
  const put = (v: string) => { const el = q(root, '[data-io]') as unknown as { value: string }; el.value = v; q(root, '[data-io]').dispatchEvent(new FakeEvent('input')); };
  tap('[data-act="ask"][data-v="reset"]'); tap('[data-act="yes"][data-v="reset"]', 'Werk');
  ok(F.istWerkFreischalt() && store.get(KEY) === undefined && q(root, '[data-state]').textContent.includes('Werkseinstellung'), 'Zurücksetzen (mit Rückfrage): Werk, Speicher leer');
  for (const junk of ['kaputt{', '{"hallo": 1}', '', '[1,2,3]', '"text"', 'null']) {
    put(junk);
    tap('[data-act="import"]', `Import ${junk}`);
    ok(F.istWerkFreischalt() && store.get(KEY) === undefined && toast().dataset.tone === 'bad', `Import von Müll (${JSON.stringify(junk)}): nichts geändert, Meldung`);
  }
  put(exported);
  tap('[data-act="import"]', 'Import Export');
  ok(JSON.stringify(F.freischalt()) === JSON.stringify(F.vorlage('anfaenger')) && toast().dataset.tone === 'good', 'Import des Exports: genau der Stand von vorher, „Übernommen.“');
  put(JSON.stringify({ planeten: { zuckerfrost: true, pluto: true }, level: 500, mods: ['helm', 'drache'], bestiarium: { zwick: 3, drache: 9 } }));
  tap('[data-act="import"]', 'Import fremd');
  const imp = F.freischalt();
  ok(imp.planeten.zuckerfrost === true && !('pluto' in imp.planeten) && imp.level === 99 && imp.mods?.join() === 'helm' && imp.bestiarium.zwick === 3 && toast().dataset.tone === 'warn', 'Import eines fremden Stands: übernommen und bereinigt (unbekannt weg, Level 99), mit Hinweis');

  // ---------------------------------------------------------------- sanitize: 300 kaputte Eingaben
  let seed = 7;
  const rand = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)];
  const junkVal = (depth = 0): unknown => {
    const k = rand();
    if (k < 0.12) return null;
    if (k < 0.2) return undefined;
    if (k < 0.3) return pick([NaN, Infinity, -Infinity, -1, 0, 1e12, 3.7, -0.4]);
    if (k < 0.4) return pick(['', 'x', '{', '[]', '{"level":3}', 'moosmond', 'helm', '<b>']);
    if (k < 0.48) return rand() < 0.5;
    if (k < 0.55) return Symbol('s');
    if (depth > 2) return 1;
    if (k < 0.75) return Array.from({ length: Math.floor(rand() * 5) }, () => junkVal(depth + 1));
    const o: Record<string, unknown> = {};
    for (let i = 0; i < 4; i++) o[pick(['planeten', 'level', 'punkte', 'kristalle', 'mods', 'bestiarium', 'version', 'zwick', 'moosmond', 'helm', '__proto__', 'x'])] = junkVal(depth + 1);
    return o;
  };
  let threw = 0, dirty = 0;
  for (let i = 0; i < 300; i++) {
    const raw = i % 3 === 0 ? { planeten: junkVal(), level: junkVal(), punkte: junkVal(), kristalle: junkVal(), mods: junkVal(), bestiarium: junkVal() } : junkVal();
    try {
      const s = F.sanitizeFreischalt(raw);
      if (JSON.stringify(F.sanitizeFreischalt(JSON.parse(JSON.stringify(s)))) !== JSON.stringify(s)) dirty++;
    } catch { threw++; }
  }
  ok(threw === 0 && dirty === 0, `sanitizeFreischalt: 300 kaputte Eingaben, keine wirft (${threw}), jede sauber (${dirty} nicht)`);

  ok(invalid.length === 0, `jede der ${actions} Aktionen ließ einen sauberen, gespeicherten Stand zurück; Lobby und PLANETS folgen` + (invalid.length ? ` – nicht: ${invalid.join('; ')}` : ''));
  const sounds = new Set(c.audio.played.map((p) => String(p[0])));
  ok([...sounds].every((s) => ['tap', 'reveal', 'pick', 'crack', 'levelup', 'grow'].includes(s)), `Klänge nur vorhandene: ${[...sounds].join(', ')}`);

  // ---------------------------------------------------------------- Esc / Zurück, Schließen
  m.key('Escape');
  ok(m.backs === 1, 'Esc ruft back');
  m.stop();
  const html = root.innerHTML;
  F.triff('falter');
  ok(root.innerHTML === html, 'nach dem Schließen zeichnet die Seite bei Änderungen nichts mehr (abgemeldet)');
  const m2 = c.mount('gm-freischalt', (rt, back) => mountGmFreischalt(rt, { audio: c.audio as never, fx: c.fx as never, back }));
  m2.tap('.gb-tab[data-v="bestiarium"]');
  ok(m2.built && m2.root.querySelectorAll('.gf-beast .gb-nopic').length === F.ARTEN.length, 'ohne Bilder baut sie sich auch (Farbpunkte statt Bilder)');
  m2.tap('.gm-back');
  ok(m2.backs === 1, '„Zurück“ ruft back');
  m2.stop();
  unbind();
  F.freischaltZurueck();
  ok(F.istWerkFreischalt() && store.get(KEY) === undefined && L.PLANETS.every((p) => p.open === F.WERK_OFFEN[p.id]), 'am Ende: Werk, nichts gespeichert, PLANETS wie ab Werk');

  // ---------------------------------------------------------------- gmfreischalt.css
  const css = c.read('src/ui/gmfreischalt.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const src = c.read('src/ui/gmfreischalt.ts');
  const depth = [...css].reduce((n, ch) => n + (ch === '{' ? 1 : ch === '}' ? -1 : 0), 0);
  ok(depth === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'gmfreischalt.css: Klammern gehen auf');
  const used = new Set([...src.matchAll(/\bgf-[a-z][\w-]*/g)].map((x) => x[0]));
  const styled = new Set([...css.matchAll(/\.(gf-[a-z][\w-]*)/g)].map((x) => x[1]));
  const unstyled = [...used].filter((x) => !styled.has(x)), dead = [...styled].filter((x) => !used.has(x));
  ok(unstyled.length === 0 && dead.length === 0, `gmfreischalt.css: ${used.size} gf-Klassen im Code, alle gestaltet, keine tote Gestaltung` + (unstyled.length ? ` – ohne Stil: ${unstyled.join(', ')}` : '') + (dead.length ? ` – ohne Verwendung: ${dead.join(', ')}` : ''));
  ok(/@media \(min-width: 880px\) and \(min-height: 560px\)/.test(css) && /min-height:\s*3\.82em/.test(css) && !/infinite/.test(css), 'gmfreischalt.css: eigene Anordnung am Rechner, kleine Knöpfe ≥ 4,76 em, keine Dauerschleife');
}
