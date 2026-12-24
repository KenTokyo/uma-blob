/** Prüfung der gemeinsamen Bedien-Bauteile (src/ui/gmregler.ts): Regler (Schiene + Zahlenfeld + Plus/Minus) und Auswahlliste, echt in Node auf
 * dem kleinen Browser-Ersatz (tools/minidom.mts). Geprüft wird die Logik, nicht das Aussehen (kein Layout: die Schiene ist hier 10 … 110 px).
 *  - Rechnen: Zahlen lesen (Komma, Punkt, Einheit, Minus), Raster, Grenzen, Kreis, nicht-lineare Schiene hin und zurück, Texte mit Einheit
 *  - Regler: Ziehen (Maus sofort, Finger erst nach klarer Seitwärtsbewegung, senkrecht = Scrollen verstellt nichts), Tipp springt, Doppeltipp = Werk,
 *    Plus/Minus mit Halten (auch größere Schritte), Tastatur, Eintippen (Komma, außerhalb → Grenze + Hinweis, keine Zahl, Esc, Enter),
 *    gesperrt, Kreis; überall derselbe Wert (Daten, Feld, aria, Füllung); `fertig` erst beim Loslassen
 *  - Auswahlliste: öffnen als Blatt (Handy) oder Klappliste (Rechner, auch nach oben), Tastatur (Pfeile, Pos1/Ende, Buchstabe, Enter, Esc, Tab),
 *    Tipp daneben, gesperrte Einträge, nur eine offen (auch über zwei Steuerungen), Fenstergröße schließt, Klänge
 *  - mit dem Baukasten (src/ui/gmseite.ts): beim Ziehen zeichnet die Seite nicht neu, danach einmal; die Liste ruft `act` wie `choice`;
 *    Esc im Feld / in der Liste schließt die Seite nicht; nach dem Schließen lauscht nichts mehr
 *  - gmregler.css: Klammern, jede rg-/al-Klasse gestaltet und benutzt, Tippflächen ≥ 4,6 em (44 px), touch-action, Breite auf dem Handy */
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock } = dom;
const win = (globalThis as Record<string, unknown>).window as Record<string, unknown> & { innerWidth: number; innerHeight: number };
// Fenster-Zuhörer mitschneiden (für Ziehen: pointermove / pointerup an alle)
const winOn = new Map<string, ((ev: unknown) => void)[]>();
{
  const w = win as unknown as { addEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void; removeEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void };
  const add = w.addEventListener, rem = w.removeEventListener;
  w.addEventListener = (t, f, o) => { winOn.set(t, [...(winOn.get(t) ?? []), f]); add(t, f, o); };
  w.removeEventListener = (t, f, o) => { winOn.set(t, (winOn.get(t) ?? []).filter((x) => x !== f)); rem(t, f, o); };
}
const fire = (t: string, init: Record<string, unknown> = {}) => { for (const f of [...(winOn.get(t) ?? [])]) f(new FakeEvent(t, init)); };
const winCount = () => ['pointermove', 'pointerup', 'pointercancel', 'blur', 'resize', 'keydown'].reduce((n, t) => n + (winOn.get(t) ?? []).length, 0);
const audio = { played: [] as (string | number)[][], play(name: string, ...r: number[]) { this.played.push([name, ...r]); } };
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nichts für ${sel}`); return e; };
const off = (el: FakeEl) => el.disabled || el.hasAttribute('disabled');
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

const R = await import('../src/ui/gmregler.ts');

// ================================================================ Rechnen
{
  console.log('—— Rechnen');
  const lesen: [string, number | null][] = [['12,4', 12.4], ['12.4', 12.4], [' 45 % ', 45], ['1,5 s', 1.5], ['×1,25', 1.25], ['−3', -3], ['-0,5', -0.5], [',5', 0.5], ['abc', null], ['', null], ['100', 100]];
  const falsch = lesen.filter(([s, n]) => R.leseZahl(s) !== n);
  ok(falsch.length === 0, `Zahlen lesen: Komma, Punkt, Einheit, Leerzeichen, Minus (${lesen.length} Fälle)` + (falsch.length ? ` – falsch: ${falsch.map(([s]) => `„${s}“ → ${R.leseZahl(s)}`).join(', ')}` : ''));
  ok(R.aufRaster(0.1 + 0.2, 0.05) === 0.3 && R.aufRaster(12.4, 1) === 12 && R.aufRaster(1.234, 0.01) === 1.23 && R.stellenVon(0.05) === 2 && R.stellenVon(5) === 0, 'Raster ohne Kommafehler (0,1 + 0,2 → 0,3), Nachkommastellen aus dem Raster');
  const w = { v: 1, lo: 0, hi: 3, s: 0.05, vor: '×' };
  ok(R.reglerText(w) === '×1' && R.reglerText({ ...w, v: 1.05 }) === '×1,05' && R.reglerText({ v: 0.6, lo: 0, hi: 1, s: 0.05, mal: 100, einheit: '%' }) === '60 %'
    && R.reglerText({ v: 90, lo: 0, hi: 359, s: 15, einheit: '°' }) === '90°' && R.reglerText({ v: 2.5, lo: 0, hi: 20, s: 0.5, einheit: '/s' }) === '2,5/s' && R.reglerText({ v: 1234, lo: 0, hi: 9999, s: 1 }) === '1234',
  'Texte: ×1,05 · 60 % (0,6 × 100) · 90° · 2,5/s · 1234 ohne Tausenderpunkt');
  ok(R.reglerSchritt({ v: 345, lo: 0, hi: 359, s: 15, rund: 360 }, 1) === 0 && R.reglerSchritt({ v: 0, lo: 0, hi: 359, s: 15, rund: 360 }, -1) === 345, 'Kreis: 345° + 15° = 0°, 0° − 15° = 345°');
  ok(R.reglerSchritt({ v: 2.95, lo: 0, hi: 3, s: 0.05 }, 1) === 3 && R.reglerSchritt({ v: 3, lo: 0, hi: 3, s: 0.05 }, 1) === 3 && R.reglerSchritt({ v: 0.32, lo: 0.3, hi: 2, s: 0.05 }, -1) === 0.3, 'Schritte bleiben in den Grenzen und auf dem Raster');
  const k = { v: 0, lo: 0, hi: 100, s: 5, fein: 1, kurve: 2 };
  const hin = [0, 1, 4, 9, 25, 50, 100].every((v) => R.reglerAusAnteil(k, R.reglerAnteil(k, v)) === v);
  ok(near(R.reglerAnteil(k, 25), 0.5) && R.reglerAusAnteil(k, 0.5) === 25 && R.reglerAusAnteil(k, 0.1) === 1 && hin, 'nicht-lineare Schiene (Kurve 2): die Mitte ist 25 %, 10 % der Schiene ist 1 %, hin und zurück gleich');
  ok(R.reglerAnteil({ v: 5, lo: 5, hi: 5, s: 1 }) === 0 && R.reglerAusAnteil({ v: 0, lo: 0, hi: 10, s: 1 }, 7) === 10 && R.reglerAusAnteil({ v: 0, lo: 0, hi: 10, s: 1 }, -1) === 0, 'Randfälle: leerer Bereich, Platz außerhalb der Schiene');
}

// ================================================================ Regler allein (ohne gmseite)
{
  console.log('\n—— Regler');
  const root = new FakeEl('div');
  dom.body.appendChild(root);
  const data: Record<string, number> = { a: 50, r: 345, aus: 3, k: 4 };
  const W: Record<string, () => import('../src/ui/gmregler.ts').ReglerWert> = {
    a: () => ({ v: data.a, lo: 0, hi: 100, s: 5, fein: 1, werk: 40, einheit: '%', wort: (v) => (v ? '' : 'aus') }),
    r: () => ({ v: data.r, lo: 0, hi: 359, s: 15, rund: 360, einheit: '°' }),
    aus: () => ({ v: data.aus, lo: 0, hi: 10, s: 1, aus: true }),
    k: () => ({ v: data.k, lo: 0, hi: 1000, s: 1, sHalten: [10, 100] }),
  };
  let fertig = 0, setzt = 0;
  const hinweise: [string, string][] = [];
  const draw = () => { root.innerHTML = Object.keys(W).map((k) => R.regler(k, W[k](), { label: `Wert ${k}`, sub: 'klein' })).join(''); };
  draw();
  const st = R.reglerSteuerung(root as unknown as HTMLElement, {
    wert: (k) => W[k]?.() ?? null,
    setze: (k, v) => { setzt++; if (data[k] === v) return false; data[k] = v; return true; },
    fertig: () => { fertig++; draw(); },
    hinweis: (t, _el, ton) => { hinweise.push([t, ton]); },
  }, { audio });
  const feld = (k: string) => { const f = q(root, `[data-rg-feld="${k}"]`); return f.value || f.getAttribute('value') || ''; };
  const bahn = (k: string) => q(root, `[data-rg-bahn="${k}"]`);
  const box = (k: string) => q(root, `[data-rg="${k}"]`);
  /** überall derselbe Wert: Daten, Feld, aria, Füllung */
  const gleich = (k: string, v: number, text: string) => {
    const w = W[k]();
    return data[k] === v && feld(k) === text && bahn(k).getAttribute('aria-valuenow') === String(v) && near(Number(box(k).style.getPropertyValue('--p')), Number(R.reglerAnteil(w).toFixed(4)));
  };

  // ---- Markup
  const a = box('a');
  ok(a.getAttribute('role') === 'group' && bahn('a').getAttribute('role') === 'slider' && bahn('a').getAttribute('tabindex') === '0' && bahn('a').getAttribute('aria-valuemin') === '0' && bahn('a').getAttribute('aria-valuemax') === '100' && bahn('a').getAttribute('aria-valuetext') === '50 %',
    'Markup: Gruppe, Schiene als Slider mit aria-Werten und Text „50 %“');
  ok(!!a.querySelector('.rg-werk') && near(Number(a.style.getPropertyValue('--w')), 0.4) && a.classList.contains('ab') && bahn('a').getAttribute('title')!.includes('Werk: 40 %'), 'Markup: Werk-Marke bei 40 %, „ab“ (vom Werk verschieden), Titel nennt den Werkswert');
  ok(q(a, '.rg-name').textContent === 'Wert aklein' && q(a, '.rg-einheit').textContent === '%' && q(root, '[data-rg-feld="a"]').getAttribute('inputmode') === 'decimal', 'Markup: Beschriftung, Einheit, Feld mit Dezimal-Tastatur');
  ok(box('aus').classList.contains('aus') && q(box('aus'), '[data-rg-feld]').hasAttribute('disabled') && bahn('aus').getAttribute('tabindex') === '-1' && box('aus').querySelectorAll('.rg-pm[disabled]').length === 2, 'Markup: gesperrter Regler – Feld, Schiene und Plus/Minus aus');
  ok(!R.regler('e', W.a(), { label: 'Eng', eng: true }).includes('rg-name') && R.regler('e', W.a(), { label: 'Eng', eng: true }).includes('rg-eng'), 'Markup: „eng“ ohne sichtbare Beschriftung');

  // ---- Maus: sofort ziehen
  const f0 = fertig;
  bahn('a').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, pointerType: 'mouse', clientX: 35, clientY: 20 }));
  ok(gleich('a', 25, '25') && fertig === f0 && (winOn.get('pointermove') ?? []).length === 1 && box('a').classList.contains('zieht') && bahn('a').captured.includes(1), `Maus: drücken springt sofort auf 25 % (Daten, Feld, aria, Füllung gleich), Zeiger gefangen, noch kein „fertig“`);
  fire('pointermove', { pointerId: 1, clientX: 85, clientY: 25 });
  fire('pointermove', { pointerId: 1, clientX: 87.4, clientY: 25 });
  ok(gleich('a', 77, '77') && fertig === f0, `Maus: ziehen auf 77 % (Raster 1), die Seite zeichnet nicht neu (${data.a})`);
  fire('pointermove', { pointerId: 1, clientX: 400, clientY: 25 });
  ok(gleich('a', 100, '100') && off(q(box('a'), '.rg-pm[data-rg-d="1"]')), 'Maus: über das Ende hinaus = 100, „+“ gesperrt');
  fire('pointerup', { pointerId: 1, clientX: 400, clientY: 25 });
  ok(fertig === f0 + 1 && winCount() === 0 && !box('a').classList.contains('zieht'), 'Maus: loslassen → genau einmal „fertig“, kein Fenster-Zuhörer übrig');

  // ---- Finger: senkrecht scrollt, verstellt nichts
  const vor = data.a, s0 = setzt;
  bahn('a').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 2, button: 0, pointerType: 'touch', clientX: 30, clientY: 300 }));
  fire('pointermove', { pointerId: 2, clientX: 33, clientY: 304 });
  ok(data.a === vor && setzt === s0, 'Finger: kleine Bewegung (< 8 px) – noch nichts');
  fire('pointermove', { pointerId: 2, clientX: 36, clientY: 340 });
  fire('pointermove', { pointerId: 2, clientX: 90, clientY: 380 });
  fire('pointercancel', { pointerId: 2 });
  ok(data.a === vor && setzt === s0 && winCount() === 0, 'Finger: senkrecht (die Seite scrollt) – der Regler bleibt, kein Zuhörer übrig');
  // ---- Finger: seitwärts zieht
  bahn('a').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 3, button: 0, pointerType: 'touch', clientX: 60, clientY: 300 }));
  fire('pointermove', { pointerId: 3, clientX: 50, clientY: 302 });
  ok(gleich('a', 40, '40') && box('a').classList.contains('zieht') && bahn('a').captured.includes(3), `Finger: klar seitwärts (10 px) – zieht, Wert folgt dem Finger (${data.a})`);
  fire('pointermove', { pointerId: 9, clientX: 100, clientY: 302 });
  ok(data.a === 40, 'Finger: ein anderer Finger (andere pointerId) stört nicht');
  fire('pointerup', { pointerId: 3, clientX: 20, clientY: 302 });
  ok(fertig === f0 + 2 && winCount() === 0, 'Finger: loslassen → „fertig“');
  // ---- Tipp springt
  bahn('a').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 4, button: 0, pointerType: 'touch', clientX: 20, clientY: 300, timeStamp: 5000 }));
  fire('pointerup', { pointerId: 4, clientX: 20, clientY: 300, timeStamp: 5080 });
  ok(gleich('a', 10, '10') && fertig === f0 + 3, `Tipp ohne Bewegung springt an die Stelle (10 %) – ${data.a}`);
  // ---- Doppeltipp = Werk
  hinweise.length = 0;
  bahn('a').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 5, button: 0, pointerType: 'touch', clientX: 20, clientY: 300, timeStamp: 5300 }));
  fire('pointerup', { pointerId: 5, clientX: 20, clientY: 300, timeStamp: 5360 });
  ok(gleich('a', 40, '40') && !box('a').classList.contains('ab') && hinweise.some(([t, ton]) => t.includes('Werk: 40 %') && ton === 'gut') && audio.played.some((p) => p[0] === 'reveal'),
    `Doppeltipp (< 360 ms): zurück auf Werk 40 %, Hinweis und Klang (${data.a})`);
  bahn('a').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 6, button: 0, pointerType: 'touch', clientX: 100, clientY: 300, timeStamp: 9000 }));
  fire('pointerup', { pointerId: 6, clientX: 100, clientY: 300, timeStamp: 9050 });
  bahn('a').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 6, button: 0, pointerType: 'touch', clientX: 100, clientY: 300, timeStamp: 9800 }));
  fire('pointerup', { pointerId: 6, clientX: 100, clientY: 300, timeStamp: 9850 });
  ok(data.a === 90, `zwei Tipps mit 800 ms Abstand sind kein Doppeltipp (${data.a})`);

  // ---- Plus/Minus mit Halten
  const f1 = fertig;
  q(root, '[data-rg-pm="a"][data-rg-d="-1"]').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  ok(gleich('a', 85, '85') && fertig === f1, 'Minus: ein Schritt (5) sofort, noch kein „fertig“');
  clock.tick(1000);
  ok(data.a === 55 && feld('a') === '55' && fertig === f1, `Minus halten 1 s: nach 420 ms alle 90 ms (85 → ${data.a}), die Zahl folgt`);
  fire('pointerup', { pointerId: 1 });
  ok(fertig === f1 + 1 && winCount() === 0 && clock.pending === 0, 'Minus loslassen: „fertig“, Uhr und Zuhörer weg');
  q(root, '[data-rg-pm="a"][data-rg-d="-1"]').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  clock.tick(10_000);
  fire('pointerup', {});
  ok(gleich('a', 0, '0') && off(q(root, '[data-rg-pm="a"][data-rg-d="-1"]')) && q(box('a'), '[data-rg-wort]').textContent === 'aus' && clock.pending === 0, 'Minus halten bis zur Grenze: 0, „−“ gesperrt, Wort „aus“, die Wiederholung hört auf');
  q(root, '[data-rg-pm="k"][data-rg-d="1"]').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  clock.tick(420 + 90 * 40);
  fire('pointerup', {});
  // 1 + 10 Schritte à 1, dann 20 à 10, dann 10 à 100 (sHalten): 4 + 11 + 200 + 1000 → Grenze 1000
  ok(data.k === 1000, `Halten mit größeren Schritten (sHalten): erst 1, nach 10 Wiederholungen 10, nach 30 100 – erreicht 1000 (${data.k})`);
  data.k = 4; draw();
  q(root, '[data-rg-pm="k"][data-rg-d="1"]').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  clock.tick(420 + 90 * 15);
  fire('pointerup', {});
  ok(data.k === 70, `… nach 15 Wiederholungen: 11 Schritte à 1 (→ 15), dann 5 à 10 auf dem Zehner-Raster (→ 30 … 70): ${data.k}`);
  q(root, '[data-rg-pm="r"][data-rg-d="1"]').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  fire('pointerup', {});
  ok(gleich('r', 0, '0') && !off(q(root, '[data-rg-pm="r"][data-rg-d="1"]')), 'Kreis: 345° + 15° = 0°, „+“ bleibt frei');
  const f2 = fertig;
  q(root, '[data-rg-pm="r"][data-rg-d="-1"]').dispatchEvent(new FakeEvent('click', { detail: 0 }));
  q(root, '[data-rg-pm="r"][data-rg-d="-1"]').dispatchEvent(new FakeEvent('click', { detail: 1 }));
  ok(data.r === 345 && fertig === f2 + 1, 'Klick ohne Zeiger (Tastatur): genau ein Schritt; ein Klick nach Zeiger-Drücken zählt nicht doppelt');
  const sAus = setzt;
  q(root, '[data-rg-pm="aus"][data-rg-d="1"]').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  bahn('aus').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, pointerType: 'mouse', clientX: 100 }));
  fire('pointerup', {});
  bahn('aus').dispatchEvent(new FakeEvent('keydown', { key: 'End' }));
  ok(data.aus === 3 && setzt === sAus && winCount() === 0, 'gesperrt: Plus, Schiene und Tasten ändern nichts');

  // ---- Tastatur auf der Schiene
  data.a = 50; draw();
  const key = (k: string) => { const e = new FakeEvent('keydown', { key: k }); let p = false; e.preventDefault = () => { p = true; }; bahn('a').dispatchEvent(e); return p; };
  const p1 = key('ArrowRight');
  ok(p1 && gleich('a', 55, '55'), 'Pfeil rechts: +5');
  key('ArrowDown'); key('ArrowDown');
  ok(data.a === 45, 'Pfeil runter (2×): −10');
  key('PageUp');
  ok(data.a === 55, 'Bild auf: +10 % des Bereichs');
  key('End');
  ok(data.a === 100, 'Ende: 100');
  key('Home');
  ok(gleich('a', 0, '0'), 'Pos1: 0');
  ok(!key('x') && data.a === 0, 'andere Tasten: nichts');

  // ---- Zahlenfeld
  const tippe = (k: string, v: string, wie: 'change' | 'enter' | 'esc' = 'change') => {
    const f = q(root, `[data-rg-feld="${k}"]`);
    f.value = v;
    f.dispatchEvent(new FakeEvent('input'));
    if (wie === 'change') { f.dispatchEvent(new FakeEvent('change')); return { stopped: false, prevented: false }; }
    const e = new FakeEvent('keydown', { key: wie === 'enter' ? 'Enter' : 'Escape' });
    let prevented = false;
    e.preventDefault = () => { prevented = true; };
    f.dispatchEvent(e);
    return { stopped: e.stopped, prevented };
  };
  hinweise.length = 0;
  const f3 = fertig;
  tippe('a', '12,4');
  ok(gleich('a', 12, '12') && fertig === f3 + 1 && hinweise.length === 0, 'Eintippen „12,4“ (Komma): auf das Raster 1 → 12, „fertig“, kein Hinweis');
  tippe('a', '33.6 %', 'enter');
  ok(gleich('a', 34, '34'), 'Eintippen „33.6 %“ (Punkt, Einheit) + Enter → 34');
  tippe('a', '250');
  ok(gleich('a', 100, '100') && hinweise.some(([t, ton]) => t === 'Höchstens 100 % – auf die Grenze gesetzt.' && ton === 'warn') && box('a').classList.contains('grenze') === false, `Eintippen „250“: auf die Grenze 100, Hinweis „${hinweise.at(-1)?.[0]}“`);
  tippe('a', '-7');
  ok(gleich('a', 0, '0') && hinweise.at(-1)?.[0] === 'Mindestens 0 % – auf die Grenze gesetzt.', 'Eintippen „-7“: auf die Grenze 0, Hinweis „Mindestens 0 %“');
  const nHinw = hinweise.length;
  tippe('a', 'viel');
  ok(gleich('a', 0, '0') && hinweise.length === nHinw + 1 && hinweise.at(-1)![0].includes('keine Zahl'), 'Eintippen „viel“: keine Zahl – Wert bleibt, Hinweis');
  tippe('a', '', 'change');
  ok(gleich('a', 0, '0') && hinweise.length === nHinw + 1, 'leeres Feld verlassen: Wert bleibt, kein Hinweis');
  const e1 = tippe('a', '77', 'esc');
  ok(gleich('a', 0, '0') && e1.stopped && e1.prevented, 'Esc im Feld: verworfen (Feld zeigt wieder 0), die Taste geht nicht weiter (die Seite bleibt offen)');
  tippe('r', '370');
  ok(gleich('r', 15, '15') && !hinweise.at(-1)![0].includes('Höchstens 359'), 'Kreis: „370“ → 10° … auf das Raster 15 → 15°, ohne Grenz-Hinweis');
  tippe('aus', '7');
  ok(data.aus === 3, 'gesperrter Regler: Eintippen ändert nichts');

  st.stop();
  data.a = 50;
  bahn('a').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, pointerType: 'mouse', clientX: 100 }));
  q(root, '[data-rg-pm="a"][data-rg-d="1"]').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  clock.tick(2000);
  ok(data.a === 50 && winCount() === 0 && clock.pending === 0 && ['pointerdown', 'click', 'change', 'keydown', 'focusin'].every((t) => root.listenerCount(t) === 0), 'stop(): nichts lauscht mehr (Wurzel und Fenster), keine Uhr');
  root.remove();
}

// ================================================================ Auswahlliste allein
{
  console.log('\n—— Auswahlliste');
  const root = new FakeEl('div');
  dom.body.appendChild(root);
  const E = [
    { v: 'zwick', name: 'Zwicker', text: 'zwickt schnell', bild: 'z.png' },
    { v: 'falter', name: 'Falter', text: 'fliegt', farbe: '#ff0' },
    { v: 'panzer', name: 'Panzer', text: 'hält viel aus', symbol: '<svg viewBox="0 0 1 1"></svg>', aus: true },
    { v: 'spucker', name: 'Spucker', text: 'spuckt' },
    { v: 'pilz', name: 'Pilzling' },
  ];
  let now = 'falter';
  const gew: string[] = [];
  const draw = () => { root.innerHTML = R.auswahl('art', now, E, { label: 'Gegnerart', act: 'art', t: '0' }) + R.auswahl('neu', '', E, { label: 'Hinzufügen', leer: 'Art hinzufügen …' }); };
  draw();
  const st = R.auswahlSteuerung(root as unknown as HTMLElement, { waehle(key, v, el) { gew.push(`${key}=${v}@${el.dataset.act ?? ''}:${el.dataset.t ?? ''}`); if (key === 'art') now = v; draw(); } }, { audio });
  const knopf = (k: string) => q(root, `[data-al-knopf="${k}"]`);
  const lage = () => root.querySelector('.al-lage');
  const taste = (k: string, at?: FakeEl) => { const e = new FakeEvent('keydown', { key: k }); let p = false; e.preventDefault = () => { p = true; }; (at ?? q(root, '.al-lage .al-ein.cur')).dispatchEvent(e); return { p, s: e.stopped }; };

  ok(knopf('art').textContent.includes('Falter') && knopf('art').textContent.includes('fliegt') && knopf('art').getAttribute('aria-expanded') === 'false' && knopf('art').getAttribute('aria-haspopup') === 'listbox' && !!q(knopf('art'), '.al-punkt'),
    'Knopf: zeigt den gewählten Eintrag (Farbpunkt, Name, Wirkungstext), aria-haspopup');
  ok(knopf('neu').textContent.includes('Art hinzufügen') && !!q(knopf('neu'), '.al-ohne') && !lage(), 'Knopf ohne Wahl zeigt den Platzhalter; keine Liste offen');
  win.innerWidth = 375;
  audio.played.length = 0;
  knopf('art').click();
  const L = lage()!;
  ok(!!L && L.classList.contains('blatt') && L.getAttribute('data-al-lage') === 'art' && knopf('art').getAttribute('aria-expanded') === 'true' && q(root, '[data-al="art"]').classList.contains('offen') && audio.played.some((p) => p[0] === 'tap'),
    'Handy (375 px): Tipp öffnet die Liste als Blatt von unten, aria-expanded, mit Klang');
  ok(q(L, '.al-liste').getAttribute('role') === 'listbox' && L.querySelectorAll('.al-ein[role="option"]').length === 5 && !!q(L, '[data-v="zwick"] img') && !!q(L, '[data-v="panzer"] svg') && q(L, '[data-v="spucker"]').textContent.includes('spuckt') && q(L, '.al-kopf').textContent.includes('Gegnerart'),
    'Liste: fünf Einträge mit Bild, Symbol oder Farbpunkt und Wirkungstext, Kopf mit Titel');
  ok(q(L, '.al-ein.sel').dataset.v === 'falter' && q(L, '.al-ein.cur').dataset.v === 'falter' && q(L, '[data-v="panzer"]').hasAttribute('disabled') && L.querySelectorAll('[data-act="art"][data-t="0"]').length === 5, 'Liste: die Wahl markiert und angesprungen, gesperrter Eintrag aus, jeder Eintrag trägt data-act/data-t');
  taste('ArrowDown');
  ok(q(L, '.al-ein.cur').dataset.v === 'spucker', 'Pfeil runter springt über den gesperrten „Panzer“ zu „Spucker“');
  taste('ArrowDown'); taste('ArrowDown');
  ok(q(L, '.al-ein.cur').dataset.v === 'zwick', 'Pfeil runter am Ende beginnt oben');
  taste('ArrowUp');
  ok(q(L, '.al-ein.cur').dataset.v === 'pilz', 'Pfeil hoch oben springt ans Ende');
  taste('Home');
  ok(q(L, '.al-ein.cur').dataset.v === 'zwick', 'Pos1: erster Eintrag');
  taste('End');
  ok(q(L, '.al-ein.cur').dataset.v === 'pilz', 'Ende: letzter Eintrag');
  taste('s');
  ok(q(L, '.al-ein.cur').dataset.v === 'spucker', 'Buchstabe „s“ springt zu „Spucker“');
  taste('p');
  ok(q(L, '.al-ein.cur').dataset.v === 'pilz', 'Buchstabe „p“ springt zum nächsten mit P (gesperrter „Panzer“ zählt nicht): „Pilzling“');
  const ent = taste('Enter');
  ok(ent.p && gew.join() === 'art=pilz@art:0' && now === 'pilz' && !lage() && knopf('art').textContent.includes('Pilzling') && knopf('art').getAttribute('aria-expanded') === 'false', `Enter wählt: „waehle“ mit Schlüssel, Wert, act und t (${gew.join()}), Liste zu, Knopf zeigt „Pilzling“`);
  // Tippen, gesperrt, schon gewählt
  knopf('art').click();
  q(root, '.al-lage [data-v="panzer"]').click();
  ok(!!lage() && gew.length === 1, 'gesperrter Eintrag: Tipp tut nichts, Liste bleibt offen');
  q(root, '.al-lage [data-v="pilz"]').click();
  ok(!lage() && gew.length === 1, 'Tipp auf den schon gewählten Eintrag: nur zu, keine neue Wahl');
  knopf('art').click();
  q(root, '.al-lage [data-v="zwick"]').click();
  ok(!lage() && gew.at(-1) === 'art=zwick@art:0' && now === 'zwick', 'Tipp auf einen Eintrag wählt ihn');
  // Esc, Tab, Tipp daneben, ×, zweiter Tipp auf den Knopf
  knopf('art').click();
  const esc = taste('Escape');
  ok(!lage() && esc.p && esc.s && gew.length === 2, 'Esc: zu, ohne Wahl, die Taste geht nicht weiter (die Seite bleibt offen)');
  knopf('art').click(); taste('Tab');
  ok(!lage(), 'Tab: zu');
  knopf('art').click(); q(root, '.al-lage .al-schleier').click();
  ok(!lage() && gew.length === 2, 'Tipp daneben (Schleier): zu, ohne Wahl');
  knopf('art').click(); q(root, '.al-lage .al-x').click();
  ok(!lage(), '×: zu');
  knopf('art').click(); knopf('art').click();
  ok(!lage(), 'zweiter Tipp auf den Knopf: zu');
  knopf('art').dispatchEvent(new FakeEvent('keydown', { key: 'ArrowDown' }));
  ok(lage()?.getAttribute('data-al-lage') === 'art', 'Pfeil runter auf dem Knopf öffnet die Liste');
  // nur eine offen – auch über zwei Steuerungen
  knopf('neu').click();
  ok(root.querySelectorAll('.al-lage').length === 1 && lage()?.getAttribute('data-al-lage') === 'neu' && !q(root, '[data-al="art"]').classList.contains('offen'), 'eine zweite Liste öffnen schließt die erste (nur eine offen)');
  q(root, '.al-lage [data-v="spucker"]').click();
  ok(gew.at(-1) === 'neu=spucker@:' && knopf('neu').textContent.includes('Art hinzufügen'), 'Liste zum Hinzufügen: wählt, der Knopf zeigt danach wieder den Platzhalter');
  const root2 = new FakeEl('div'); dom.body.appendChild(root2);
  root2.innerHTML = R.auswahl('x', 'a', [{ v: 'a', name: 'A' }, { v: 'b', name: 'B' }], { label: 'Andere' });
  const st2 = R.auswahlSteuerung(root2 as unknown as HTMLElement, { waehle() {} }, { audio });
  knopf('art').click();
  q(root2, '[data-al-knopf="x"]').click();
  ok(!root.querySelector('.al-lage') && !!root2.querySelector('.al-lage') && st.offen === null && st2.offen === 'x', 'nur eine offen – auch wenn die zweite zu einer anderen Steuerung gehört');
  st2.stop();
  ok(!root2.querySelector('.al-lage') && root2.listenerCount('click') === 0, 'stop() der zweiten: ihre Liste zu, nichts lauscht');
  root2.remove();
  // Rechner: Klappliste unter dem Knopf, nach oben, wenn unten kein Platz ist
  win.innerWidth = 1200; win.innerHeight = 800;
  const k1 = knopf('art');
  k1.getBoundingClientRect = () => ({ left: 120, top: 100, width: 300, height: 52, right: 420, bottom: 152, x: 120, y: 100 });
  k1.click();
  const K = lage()!;
  const li = q(K, '.al-liste');
  ok(K.classList.contains('klapp') && !K.classList.contains('oben') && li.style.getPropertyValue('--x') === '120px' && li.style.getPropertyValue('--y') === '158px' && li.style.getPropertyValue('--bw') === '300px', `Rechner (1200 px): Klappliste unter dem Knopf, gleich breit (x ${li.style.getPropertyValue('--x')}, y ${li.style.getPropertyValue('--y')})`);
  fire('resize');
  ok(!lage() && (winOn.get('resize') ?? []).length === 0, 'Fenstergröße ändert sich: Liste zu, Zuhörer weg');
  const k2 = knopf('art');
  k2.getBoundingClientRect = () => ({ left: 120, top: 700, width: 300, height: 52, right: 420, bottom: 752, x: 120, y: 700 });
  k2.click();
  ok(lage()!.classList.contains('oben') && q(lage()!, '.al-liste').style.getPropertyValue('--y') === '106px', 'Knopf unten am Rand: die Klappliste geht nach oben auf');
  win.innerWidth = 375; win.innerHeight = 750;
  st.stop();
  ok(!lage() && root.listenerCount('click') === 0 && root.listenerCount('keydown') === 0 && winCount() === 0, 'stop(): Liste zu, nichts lauscht mehr');
  root.remove();
}

// ================================================================ mit dem Baukasten (gmseite)
{
  console.log('\n—— mit gmseite');
  const { seite, liste } = await import('../src/ui/gmseite.ts');
  const fx = new Proxy({}, { get: () => () => {} });
  const root = new FakeEl('div');
  root.className = 'overlay gm gm-beg';
  dom.body.appendChild(root);
  const data = { n: 2, art: 'falter' };
  let draws = 0, backs = 0;
  const acts: string[] = [];
  const S = seite(root as unknown as HTMLElement, { audio: audio as never, fx: fx as never, back: () => { backs++; } }, { colour: '#7affd8', icon: '', title: 'Test', lead: '', line: 'Test' }, {
    draw: () => { draws++; return `${R.regler('n', { v: data.n, lo: 0, hi: 10, s: 1, werk: 2 }, { label: 'Anzahl' })}<div data-zahl>${data.n}</div>
      ${listeHtml()}`; },
    wert: (k) => (k === 'n' ? { v: data.n, lo: 0, hi: 10, s: 1, werk: 2 } : null),
    setze: (k, v) => { if (k !== 'n') return false; data.n = v; return true; },
    act: (a, el) => { acts.push(`${a}:${el.dataset.t}:${el.dataset.v}`); if (a === 'art') data.art = el.dataset.v!; S.render(); },
  });
  function listeHtml(): string { return liste('art', 'x', data.art, [{ v: 'zwick', name: 'Zwicker' }, { v: 'falter', name: 'Falter' }, { v: 'spucker', name: 'Spucker' }, { v: 'panzer', name: 'Panzer' }], 'Art'); }
  const R0 = root;
  const d0 = draws;
  q(R0, '[data-rg-bahn="n"]').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, pointerType: 'touch', clientX: 30, clientY: 300 }));
  fire('pointermove', { pointerId: 1, clientX: 70, clientY: 302 });
  fire('pointermove', { pointerId: 1, clientX: 80, clientY: 302 });
  ok(data.n === 7 && draws === d0 && q(R0, '[data-zahl]').textContent === '2', `Ziehen: die Daten folgen (7), die Seite zeichnet NICHT neu (${draws - d0}×)`);
  fire('pointerup', { pointerId: 1, clientX: 80, clientY: 302 });
  ok(draws === d0 + 1 && q(R0, '[data-zahl]').textContent === '7', 'Loslassen: die Seite zeichnet genau einmal neu');
  const f = q(R0, '[data-rg-feld="n"]');
  f.value = '15'; f.dispatchEvent(new FakeEvent('change'));
  ok(data.n === 10 && q(R0, '[data-toast]').textContent === 'Höchstens 10 – auf die Grenze gesetzt.' && q(R0, '[data-toast]').dataset.tone === 'warn', `Eintippen über der Grenze: 10, Meldung unten „${q(R0, '[data-toast]').textContent}“`);
  const e = new FakeEvent('keydown', { key: 'Escape' });
  q(R0, '[data-rg-feld="n"]').dispatchEvent(e);
  ok(backs === 0 && e.stopped, 'Esc im Zahlenfeld: die Seite bleibt offen');
  q(R0, '[data-al-knopf="art|x"]').click();
  ok(!!R0.querySelector('.al-lage') && acts.length === 0, 'Auswahlliste geht auf, noch keine Wahl');
  q(R0, '.al-lage [data-v="spucker"]').click();
  ok(acts.join() === 'art:x:spucker' && data.art === 'spucker' && !R0.querySelector('.al-lage') && q(R0, '[data-al-knopf="art|x"]').textContent.includes('Spucker'), `Wahl in der Liste ruft act wie „choice“ (${acts.join()}), Liste zu, Knopf zeigt die Wahl`);
  q(R0, '[data-al-knopf="art|x"]').click();
  q(R0, '.al-lage .al-ein').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
  ok(!R0.querySelector('.al-lage') && backs === 0, 'Esc in der Liste: nur die Liste zu');
  q(R0, '[data-al-knopf="art|x"]').click();
  S.stop();
  clock.tick(5000);
  ok(!R0.querySelector('.al-lage') && winCount() === 0 && clock.pending === 0, 'Seite zu (mit offener Liste): Liste weg, nichts lauscht, keine Uhr');
  root.remove();
}

// ================================================================ gmregler.css
{
  console.log('\n—— gmregler.css');
  const css = read('src/ui/gmregler.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const src = read('src/ui/gmregler.ts');
  const tiefe = [...css].reduce((n, ch) => n + (ch === '{' ? 1 : ch === '}' ? -1 : 0), 0);
  ok(tiefe === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'Klammern gehen auf');
  const benutzt = new Set([...src.matchAll(/\b(?:rg|al)-[a-z][\w-]*/g)].map((x) => x[0]));
  const attr = new Set(['rg-feld', 'rg-pm', 'rg-bahn', 'rg-d', 'rg-wort', 'al-knopf', 'al-lage', 'al-zu']);
  const gestaltet = new Set([...css.matchAll(/\.((?:rg|al)-[a-z][\w-]*)/g)].map((x) => x[1]));
  const ohne = [...benutzt].filter((k) => !gestaltet.has(k) && !attr.has(k) && !/^(rg|al)-(hoch|klapp|blende)$/.test(k));
  const tot = [...gestaltet].filter((k) => !benutzt.has(k));
  ok(ohne.length === 0 && tot.length === 0, `jede rg-/al-Klasse gestaltet und benutzt (${gestaltet.size})` + (ohne.length ? ` – ohne Stil: ${ohne.join(', ')}` : '') + (tot.length ? ` – ohne Verwendung: ${tot.join(', ')}` : ''));
  const em = (re: RegExp) => Number(re.exec(css)?.[1] ?? 0);
  const zahl = em(/\.rg-zahl \{[^}]*min-height:\s*([\d.]+)em/), bahn = em(/\.rg-bahn \{[^}]*height:\s*([\d.]+)em/);
  const pmF = em(/\.rg-pm \{[^}]*font-size:\s*([\d.]+)em/), pmH = em(/\.rg-pm \{[^}]*height:\s*([\d.]+)em/);
  const knopf = em(/\.al-knopf \{[^}]*min-height:\s*([\d.]+)em/), ein = em(/\.al-ein \{[^}]*min-height:\s*([\d.]+)em/);
  const xF = em(/\.al-x \{[^}]*font-size:\s*([\d.]+)em/), xH = em(/\.al-x \{[^}]*height:\s*([\d.]+)em/);
  // 44 px bei der kleinsten Grundgröße 9,5 px = 4,63 em
  const min = 44 / 9.5;
  const flaechen: [string, number][] = [['Zahlenfeld', zahl], ['Schiene', bahn], ['Plus/Minus', pmF * pmH], ['Listen-Knopf', knopf], ['Eintrag', ein], ['×', xF * xH]];
  const klein = flaechen.filter(([, v]) => v < min);
  ok(klein.length === 0, `Tippflächen ≥ ${min.toFixed(2).replace('.', ',')} em (44 px bei 9,5 px): ${flaechen.map(([n, v]) => `${n} ${v.toFixed(2).replace('.', ',')}`).join(' · ')}`);
  ok(/\.rg-bahn \{[^}]*touch-action:\s*pan-y/.test(css), 'Schiene: touch-action pan-y (senkrecht scrollt die Seite, seitwärts gehört dem Regler)');
  // Handy 375 px ≈ 39 em; Seitenrand 2 × 1,2 em, Kartenpolster 2 × 1 em: was bleibt für die Schiene zwischen − und +
  const lucke = em(/\.rg-reihe \{[^}]*gap:\s*([\d.]+)em/);
  const schiene = 39 - 2 * 1.2 - 2 * 1 - 2 * pmF * pmH - 2 * lucke;
  ok(schiene >= 20, `Handy: für die Schiene bleiben ${schiene.toFixed(1).replace('.', ',')} em (≥ 20 em ≈ 190 px) zwischen − und +`);
  ok(/\.al-lage\.blatt \.al-liste \{[^}]*bottom:\s*0/.test(css) && /\.al-lage\.klapp \.al-liste \{[^}]*top:\s*var\(--y/.test(css) && /\.al-rolle \{[^}]*overflow-y:\s*auto/.test(css), 'Liste: Blatt unten, Klappliste am Knopf, rollt in sich');
  ok(/prefers-reduced-motion/.test(css), 'weniger Bewegung: die Liste fährt nicht');
  ok(!/\.rg[^{]*\{[^}]*animation:[^}]*infinite/.test(css) && !/al-[^{]*\{[^}]*animation:[^}]*infinite/.test(css), 'keine Endlos-Schleifen');
}

console.log(`\n${bad ? '✗' : '✓'} gmregler-check: ${good} von ${good + bad} Prüfungen gut`);
if (bad) process.exit(1);
