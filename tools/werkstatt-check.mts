/** Die Monster-Regler (Alien-Werkstatt in src/ui/hud.ts) mit den gemeinsamen Reglern und Auswahllisten (src/ui/gmregler.ts, Gespräch 1) echt in
 * Node auf dem kleinen Browser-Ersatz (tools/minidom.mts) mit einem Speicher, der behält, was geschrieben wird. Geprüft wird die Logik, nicht das Aussehen.
 *  - Übersicht: je Art Leben und Schaden als Regler (Grenzen und Raster aus aliens.ts `FIELDS`, Werk-Marke = Grundwert), Plus/Minus, Halten,
 *    Eintippen mit Komma, außerhalb → Grenze + Hinweis, Doppeltipp = Werk; der Wert landet in `ab.aliens.v1` und bei den Gegnern
 *  - „Genauer“: alle sieben Zahlen als Regler (Einheiten s, m, EP), Kampfart als Auswahlliste (mit Farbe, Wirkung, Werk-Vermerk; Reichweite folgt),
 *    sechs Plätze als Auswahllisten (Zeichen + Farbe + Wirkung, „Leer“), beim Nippelzwicker Variante und Farbe als Listen (Zeile zur Farbe)
 *  - Ziehen schreibt, zeichnet aber nicht neu (die Liste und die Bilder erst beim Loslassen); Zurücksetzen bringt Regler und Listen zurück
 *  - Esc in einer offenen Liste schließt nur die Liste; beim Schließen lauscht nichts mehr (keine Fenster-Zuhörer, keine Uhren)
 *  - style.css: die alten Stepper-Regeln der Werkstatt sind weg, die neuen Klassen gestaltet */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    // das geteilte spiel-kit (TypeScript in node_modules): Node entfernt dort die Typen nicht von selbst
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock, store } = dom;
const warn = console.warn;
console.warn = () => {};

const winOn = new Map<string, ((ev: unknown) => void)[]>();
{
  const w = (globalThis as Record<string, unknown>).window as { addEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void; removeEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void };
  const add = w.addEventListener, rem = w.removeEventListener;
  w.addEventListener = (t, f, o) => { winOn.set(t, [...(winOn.get(t) ?? []), f]); add(t, f, o); };
  w.removeEventListener = (t, f, o) => { winOn.set(t, (winOn.get(t) ?? []).filter((x) => x !== f)); rem(t, f, o); };
}
const fire = (t: string, init: Record<string, unknown> = {}) => { for (const f of [...(winOn.get(t) ?? [])]) f(new FakeEvent(t, init)); };
const winCount = () => ['pointermove', 'pointerup', 'pointercancel', 'blur', 'resize'].reduce((n, t) => n + (winOn.get(t) ?? []).length, 0);

const audio = {
  sfxOn: true, musicOn: false, volume: 0.8, context: null as null | { state: string },
  played: [] as (string | number)[][],
  play(name: string, ...r: number[]) { this.played.push([name, ...r]); },
  setSfx(v: boolean) { this.sfxOn = v; }, setMusic(v: boolean) { this.musicOn = v; }, setVolume(v: number) { this.volume = v; },
  unlock() { this.context = { state: 'running' }; },
};
const fx = new Proxy({}, { get: () => () => {} });
let bilder = 0;
const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: (sp: string, mods: unknown) => { bilder++; return `sp-${sp}-${JSON.stringify(mods)}.png`; },
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
  part: {},
};
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nichts für ${sel}`); return e; };
const off = (el: FakeEl) => el.hasAttribute('disabled') || el.disabled;

const A = await import('../src/game/aliens.ts');
A.loadAliens(globalThis.localStorage as Storage);
A.resetAll();
const { Hud } = await import('../src/ui/hud.ts');
const { Lobby } = await import('../src/ui/lobby.ts');

const app = new FakeEl('div'); dom.body.appendChild(app);
const hudRoot = new FakeEl('div'); app.appendChild(hudRoot);
const hud = Object.create(Hud.prototype) as Record<string, unknown> & InstanceType<typeof Hud>;
const priv = hud as unknown as Record<string, unknown>;
const handlers = { start() {}, heal() {}, split() {}, command() {}, pause() {}, speed() {}, restart() {}, quality() {}, lobby() {} };
Object.assign(priv, { root: hudRoot, fx, audio, art, h: handlers, overlay: null, unmount: null, sim: undefined, refs: {}, buildKey: '' });
priv.lobby = new Lobby({ audio: audio as never, fx: fx as never, art: art as never, hooks: { start() {}, gm() {}, settings() {}, help() {}, page() {} } });
const live = () => app.children.filter((x) => x.classList.contains('overlay') && !x.classList.contains('leave'));
const werk = () => live().find((x) => !!x.querySelector('.werk'));
const err = console.error;
const quiet = <T,>(fn: () => T): T => { console.error = () => {}; try { return fn(); } finally { console.error = err; } };

const gespeichert = () => JSON.parse(store.get(A.STORAGE_KEY) ?? '{"aliens":{}}').aliens as Record<string, Record<string, unknown>>;
const feld = (w: FakeEl, key: string) => { const f = q(w, `[data-rg-feld="${key}"]`); return (f as unknown as { value: string }).value || f.getAttribute('value') || ''; };
const pm = (w: FakeEl, key: string, d: 1 | -1, ms = 0) => {
  q(w, `[data-rg-pm="${key}"][data-rg-d="${d}"]`).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, pointerType: 'touch' }));
  clock.tick(ms);
  fire('pointerup', { pointerId: 1 });
};
const tippe = (w: FakeEl, key: string, text: string) => {
  const f = q(w, `[data-rg-feld="${key}"]`);
  (f as unknown as { value: string }).value = text;
  f.dispatchEvent(new FakeEvent('input'));
  f.dispatchEvent(new FakeEvent('change'));
};
let ts = 1000;
const tipp = (w: FakeEl, key: string, x: number) => {
  ts += 60;
  q(w, `[data-rg-bahn="${key}"]`).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 2, button: 0, pointerType: 'touch', clientX: x, clientY: 300, timeStamp: ts }));
  fire('pointerup', { pointerId: 2, clientX: x, clientY: 300, timeStamp: ts + 40 });
};
const pause = () => { ts += 2000; };
const hinweis = (w: FakeEl) => q(w, '[data-hint]').textContent;
/** eine Liste öffnen und einen Eintrag wählen */
const waehle = (w: FakeEl, key: string, v: string) => {
  q(w, `[data-al-knopf="${key}"]`).click();
  const lage = w.querySelector(`[data-al-lage="${key}"]`);
  const e = lage?.querySelector(`.al-ein[data-v="${v}"]`);
  if (!e) throw new Error(`Liste ${key}: kein Eintrag ${v}`);
  e.click();
};
const knopfText = (w: FakeEl, key: string) => q(w, `[data-al-knopf="${key}"]`).textContent;

// ================================================================ Übersicht
console.log('—— Übersicht: Leben und Schaden');
quiet(() => (priv.workshop as () => void).call(hud));
let w = werk()!;
ok(!!w && w.classList.contains('werk-lage') && w.dataset.fromLobby === 'gm' && w.querySelectorAll('.alien').length === A.SPECIES_IDS.length, `Werkstatt offen: ${A.SPECIES_IDS.length} Arten, Klasse für die Grundgröße der Regler`);
ok(w.querySelectorAll('[data-rg]').length === A.SPECIES_IDS.length * 2 && !w.querySelector('input[type="number"]') && !w.querySelector('.step, .pm'), 'je Art zwei Regler (Leben, Schaden), keine alten Zahlenfelder und Stepper mehr');
const hpBase = A.baseValue('zwick', 'hp'), dmgBase = A.baseValue('zwick', 'dmg');
{
  const box = q(w, '[data-rg="zwick:hp"]'), bahn = q(w, '[data-rg-bahn="zwick:hp"]');
  ok(bahn.getAttribute('aria-valuemin') === String(A.FIELDS.hp.min) && bahn.getAttribute('aria-valuemax') === String(A.FIELDS.hp.max) && bahn.getAttribute('aria-valuenow') === String(hpBase) && feld(w, 'zwick:hp') === String(hpBase),
    `Leben: Grenzen ${A.FIELDS.hp.min} – ${A.FIELDS.hp.max} wie in FIELDS, steht auf ${hpBase}`);
  ok(!!box.querySelector('.rg-werk') && box.style.getPropertyValue('--w') !== '' && !box.classList.contains('ab') && bahn.getAttribute('title')!.includes(`Werk: ${hpBase}`), 'Leben: Werk-Marke auf dem Grundwert, Titel nennt ihn');
  ok(q(box, '.rg-name').textContent === 'Leben' && !!q(w, '[data-rg="zwick:dmg"]') && q(q(w, '[data-rg="zwick:dmg"]'), '.rg-name').textContent === 'Schaden', 'Beschriftungen Leben und Schaden');
}
pm(w, 'zwick:hp', 1);
ok(A.valueOf('zwick', 'hp') === hpBase + 1 && feld(w, 'zwick:hp') === String(hpBase + 1) && gespeichert().zwick?.hp === hpBase + 1 && q(w, '[data-rg="zwick:hp"]').classList.contains('ab'),
  `Plus: Leben ${hpBase + 1}, gespeichert in ${A.STORAGE_KEY}, Regler zeigt „vom Werk verschieden“`);
ok(!off(q(w, '[data-reset="zwick"]')) && off(q(w, '[data-reset="falter"]')) && !off(q(w, '[data-all]')), 'Zurücksetzen der Art und „Alle zurücksetzen“ werden bedienbar');
ok(q(w, '.wf[data-sp="zwick"][data-f="hp"]').classList.contains('on'), 'das Feld ist als geändert markiert');
pm(w, 'zwick:hp', 1, 420 + 90 * 15);
ok(A.valueOf('zwick', 'hp') > hpBase + 15, `Plus halten zählt weiter (auch größere Schritte): ${A.valueOf('zwick', 'hp')}`);
tippe(w, 'zwick:hp', '1500');
ok(A.valueOf('zwick', 'hp') === 999 && feld(w, 'zwick:hp') === '999' && /Höchstens 999/.test(hinweis(w)) && off(q(w, '[data-rg-pm="zwick:hp"][data-rg-d="1"]')), `1500 getippt → auf 999 gesetzt, Hinweis „${hinweis(w)}“, Plus gesperrt`);
tippe(w, 'zwick:dmg', '-4');
ok(A.valueOf('zwick', 'dmg') === 0 && /Mindestens 0/.test(hinweis(w)), `Schaden −4 getippt → 0, Hinweis „${hinweis(w)}“`);
tippe(w, 'zwick:dmg', 'abc');
ok(A.valueOf('zwick', 'dmg') === 0 && /keine Zahl/.test(hinweis(w)), 'keine Zahl: der Wert bleibt, Hinweis');
clock.tick(4000);
ok(hinweis(w) === '', 'der Hinweis geht nach ein paar Sekunden');
tippe(w, 'zwick:dmg', '7');
ok(A.valueOf('zwick', 'dmg') === 7 && gespeichert().zwick?.dmg === 7, 'Schaden 7 getippt und gespeichert');
pause();
tipp(w, 'zwick:dmg', 20); tipp(w, 'zwick:dmg', 20);
ok(A.valueOf('zwick', 'dmg') === dmgBase && feld(w, 'zwick:dmg') === String(dmgBase) && /Werk/.test(hinweis(w)) && !q(w, '[data-rg="zwick:dmg"]').classList.contains('ab') && gespeichert().zwick?.dmg === undefined,
  `Doppeltipp auf die Schiene: Schaden zurück auf Werk ${dmgBase}, aus dem Speicher genommen`);
// Ziehen: schreibt je Schritt, die Seite zeichnet nicht neu
{
  const b0 = bilder;
  const bahn = q(w, '[data-rg-bahn="falter:hp"]');
  bahn.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 3, button: 0, pointerType: 'mouse', clientX: 30, clientY: 20 }));
  const v1 = A.valueOf('falter', 'hp');
  fire('pointermove', { pointerId: 3, clientX: 60, clientY: 20 });
  const v2 = A.valueOf('falter', 'hp');
  const marke = q(w, '.wf[data-sp="falter"][data-f="hp"]').classList.contains('on');
  ok(!marke, 'während des Ziehens bleibt die Markierung „geändert“ stehen (erst beim Loslassen)');
  ok(v2 > v1 && feld(w, 'falter:hp') === String(v2) && bilder === b0 && q(w, '[data-rg-bahn="falter:hp"]') === bahn, `Ziehen: Leben folgt (${v1} → ${v2}), Feld gleich, kein Neuzeichnen`);
  fire('pointerup', { pointerId: 3, clientX: 60, clientY: 20 });
  ok(winCount() === 0 && q(w, '.wf[data-sp="falter"][data-f="hp"]').classList.contains('on') , 'Loslassen: Markierung „geändert“ kommt nach, kein Fenster-Zuhörer übrig');
}
q(w, '[data-reset="zwick"]').click();
ok(A.valueOf('zwick', 'hp') === hpBase && feld(w, 'zwick:hp') === String(hpBase) && !off(q(w, '[data-rg-pm="zwick:hp"][data-rg-d="1"]')) && !q(w, '[data-rg="zwick:hp"]').classList.contains('ab'), 'Zurücksetzen: Regler zeigt wieder den Grundwert');
q(w, '[data-all]').click();
ok(!A.anyChanged() && off(q(w, '[data-all]')), '„Alle zurücksetzen“: nichts mehr geändert');

// ================================================================ Genauer
console.log('\n—— Genauer: alle Zahlen, Kampfart, Plätze');
q(w, '[data-more="spucker"]').click();
ok(q(w, '.werk').classList.contains('detail') && w.querySelectorAll('[data-rg]').length === A.FIELD_IDS.length, `„Genauer“: ${A.FIELD_IDS.length} Regler (alle Zahlen aus FIELDS)`);
ok(A.FIELD_IDS.every((f) => { const b = w.querySelector(`[data-rg-bahn="spucker:${f}"]`); return !!b && b.getAttribute('aria-valuemin') === String(A.FIELDS[f].min) && b.getAttribute('aria-valuemax') === String(A.FIELDS[f].max) && !!w.querySelector(`[data-rg="spucker:${f}"] .rg-werk`); }),
  'jede Zahl mit ihren Grenzen und einer Werk-Marke');
ok(q(q(w, '[data-rg="spucker:cd"]'), '.rg-einheit').textContent === 's' && q(q(w, '[data-rg="spucker:range"]'), '.rg-einheit').textContent === 'm' && q(q(w, '[data-rg="spucker:xp"]'), '.rg-einheit').textContent === 'EP', 'Einheiten: Angriffspause in s, Reichweite in m, Erfahrung in EP');
ok(q(w, '[data-rg="spucker:speed"]').textContent.includes('Wie schnell') && q(w, '[data-rg="spucker:speed"]').textContent.includes('0,3 – 6'), 'jede Zahl erklärt sich, mit ihren Grenzen in deutscher Schreibweise');
{
  const s0 = A.valueOf('spucker', 'speed');
  pm(w, 'spucker:speed', 1);
  ok(Math.abs(A.valueOf('spucker', 'speed') - (s0 + 0.05)) < 1e-9 && feld(w, 'spucker:speed') === (s0 + 0.05).toLocaleString('de-DE', { minimumFractionDigits: 2 }), `Tempo +0,05 → ${feld(w, 'spucker:speed')}`);
  tippe(w, 'spucker:cd', '3,04');
  ok(A.baseValue('spucker', 'cd') !== 3 && A.valueOf('spucker', 'cd') === 3 && feld(w, 'spucker:cd') === '3' && gespeichert().spucker?.cd === 3, `Angriffspause „3,04“ (Komma) → aufs Raster 3 s (${A.valueOf('spucker', 'cd')} · Feld ${feld(w, 'spucker:cd')} · Speicher ${gespeichert().spucker?.cd})`);
  tippe(w, 'spucker:r', '0.1');
  ok(A.valueOf('spucker', 'r') === 0.3 && /Mindestens 0,3/.test(hinweis(w)), `Größe 0.1 (Punkt) → Grenze 0,3, Hinweis „${hinweis(w)}“`);
}
// Kampfart als Liste
{
  ok(knopfText(w, 'b:spucker').includes('Fernkampf') && !w.querySelector('.seg, .opt'), 'Kampfart: eine Auswahlliste (keine Knopfreihe), zeigt Fernkampf');
  q(w, '[data-al-knopf="b:spucker"]').click();
  const lage = w.querySelector('[data-al-lage="b:spucker"]');
  const eins = lage?.querySelectorAll('.al-ein') ?? [];
  ok(!!lage && eins.length === 3 && eins.every((e) => !!e.querySelector('.al-bild') && !!e.querySelector('small')) && q(lage, '.al-ein[data-v="fern"]').textContent.includes('Ab Werk') && q(lage, '.al-ein[data-v="fern"]').classList.contains('sel'),
    'Liste offen: drei Kampfarten mit Farbe und Wirkung, Fernkampf gewählt und „Ab Werk“');
  ok(!!q(lage!, '.al-ein[data-v="nah"] .al-bild').getAttribute('style')?.includes('--f:'), 'Einträge tragen ihre Farbe');
  dom.press('Escape', q(lage!, '.al-ein[data-v="nah"]'));
  q(lage!, '.al-ein[data-v="nah"]').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
  ok(!w.querySelector('.al-lage') && !!werk(), 'Esc schließt nur die Liste, die Werkstatt bleibt');
  waehle(w, 'b:spucker', 'nah');
  ok(A.behaviourOf('spucker') === 'nah' && A.valueOf('spucker', 'range') === A.BEHAVIOUR_RANGE.nah && knopfText(w, 'b:spucker').includes('Nahkampf') && q(w, '[data-note]').textContent.includes('Reichweite') && q(w, '.behave').classList.contains('on'),
    `Nahkampf gewählt: Reichweite folgt (${A.valueOf('spucker', 'range')}), Zeile sagt es, Knopf zeigt Nahkampf`);
  ok(feld(w, 'spucker:range') === A.BEHAVIOUR_RANGE.nah.toLocaleString('de-DE'), 'der Regler Reichweite zeigt den neuen Wert');
  ok(!!gespeichert().spucker && gespeichert().spucker.ranged === false, 'Kampfart gespeichert');
}
// Plätze als Listen
{
  ok(A.SLOT_IDS.filter((s) => !!w.querySelector(`[data-al="slot:${s}"]`)).length === A.SLOT_IDS.length && !w.querySelector('.slot-btn, .pickmod'), `${A.SLOT_IDS.length} Plätze, je eine Auswahlliste (keine aufklappenden Knopflisten)`);
  const slot = A.SLOT_IDS[0], mod = A.MODS_BY_SLOT[slot][0];
  q(w, `[data-al-knopf="slot:${slot}"]`).click();
  const lage = w.querySelector(`[data-al-lage="slot:${slot}"]`)!;
  const eins = lage.querySelectorAll('.al-ein');
  ok(eins.length === A.MODS_BY_SLOT[slot].length + 1 && q(lage, '.al-ein[data-v=""]').textContent.includes('Leer') && q(lage, `.al-ein[data-v="${mod.id}"]`).textContent.includes(mod.text) && !!q(lage, `.al-ein[data-v="${mod.id}"] svg`),
    `Platz ${A.SLOT_NAMES[slot]}: „Leer“ + ${A.MODS_BY_SLOT[slot].length} Veränderungen mit Zeichen und Wirkung`);
  q(lage, `.al-ein[data-v="${mod.id}"]`).click();
  ok(A.slotOf('spucker', slot) === mod.id && knopfText(w, `slot:${slot}`).includes(mod.name) && q(w, `[data-slot-box="${slot}"]`).classList.contains('on') && !w.querySelector('.al-lage'), `${mod.name} gewählt: Platz belegt, Liste zu`);
  waehle(w, `slot:${slot}`, '');
  ok(A.slotOf('spucker', slot) === A.factorySlot('spucker', slot), 'wieder „Leer“');
}
q(w, '[data-reset="spucker"]').click();
ok(!A.isChanged('spucker') && knopfText(w, 'b:spucker').includes('Fernkampf') && feld(w, 'spucker:cd') === A.baseValue('spucker', 'cd').toLocaleString('de-DE'), 'Zurücksetzen in „Genauer“: Kampfart-Liste und Regler wieder ab Werk');
q(w, '[data-back]').click();
ok(!q(w, '.werk').classList.contains('detail') && w.querySelectorAll('[data-rg]').length === A.SPECIES_IDS.length * 2, 'zurück zur Übersicht: wieder die Regler aller Arten');

// ================================================================ Nippelzwicker: Variante und Farbe
console.log('\n—— Nippelzwicker: Variante und Farbe');
q(w, '[data-more="nippel"]').click();
ok(!!w.querySelector('[data-al="variante"]') && !!w.querySelector('[data-al="farbe"]') && !w.querySelector('[data-variant], [data-farbe]'), 'Variante und Farbe sind Auswahllisten');
q(w, '[data-al-knopf="variante"]').click();
{
  const lage = w.querySelector('[data-al-lage="variante"]')!;
  ok(lage.querySelectorAll('.al-ein').length === 5 && q(lage, '.al-ein[data-v="standard"]').classList.contains('sel') && !!q(lage, '.al-ein[data-v="elite"] svg') && q(lage, '.al-ein[data-v="elite"]').textContent.includes(A.VARIANTS.elite.text), 'Liste Variante: fünf Einträge (Standard gewählt), mit Zeichen und Wirkung');
  q(lage, '.al-ein[data-v="elite"]').click();
}
ok(A.variantOf('nippel') === 'elite' && knopfText(w, 'variante').includes('Elite') && q(w, '[data-farbe-note]').textContent.includes('gold') && q(w, '.looks').classList.contains('fixed'), 'Elite gewählt, die Zeile sagt, dass Elite gold bleibt');
q(w, '[data-al-knopf="farbe"]').click();
{
  const lage = w.querySelector('[data-al-lage="farbe"]')!;
  ok(lage.querySelectorAll('.al-ein').length === 6 && q(lage, '.al-ein[data-v="gebiet"]').classList.contains('sel') && q(lage, '.al-ein[data-v="gebiet"]').textContent.includes('Hier:'), 'Liste Farbe: sechs Einträge, „Nach Gebiet“ gewählt (mit dem Gebiet)');
  q(lage, '.al-ein[data-v="sumpf"]').click();
}
ok(A.farbeChoiceOf('nippel') === 'sumpf' && knopfText(w, 'farbe').includes(A.FARBEN.sumpf.name), 'Farbe Sumpf gewählt');
waehle(w, 'variante', 'blutung');
ok(A.variantOf('nippel') === 'blutung' && q(w, '[data-farbe-note]').textContent.includes('Sumpf') && !q(w, '.looks').classList.contains('fixed'), 'Blutung trägt die gewählte Farbe (Zeile nennt sie)');
q(w, '[data-reset="nippel"]').click();
ok(A.variantOf('nippel') === 'standard' && A.farbeChoiceOf('nippel') === 'gebiet' && knopfText(w, 'variante').includes('Standard') && knopfText(w, 'farbe').includes('Nach Gebiet'), '„Zurücksetzen“ bringt Standard und Farbe nach Gebiet');
q(w, '[data-back]').click();
q(w, '[data-more="zwick"]').click();
ok(!w.querySelector('[data-al="variante"], [data-al="farbe"]'), 'der Zwickkäfer hat keine Variante und Farbe');

// ================================================================ Schließen
console.log('\n—— Schließen');
q(w, '[data-al-knopf="b:zwick"]').click();
ok(!!w.querySelector('.al-lage') && winCount() > 0, 'eine Liste ist offen (lauscht auf die Fenstergröße)');
quiet(() => (hud as unknown as { close(): void }).close());
clock.tick(1000);
ok(winCount() === 0 && !werk(), 'geschlossen: keine Liste, kein Fenster-Zuhörer übrig');
A.resetAll();

// ================================================================ Quelltext
console.log('\n—— Quelltext');
const hudTs = read('src/ui/hud.ts'), css = read('src/ui/style.css');
const ws = hudTs.slice(hudTs.indexOf('private workshop('), hudTs.indexOf('/** what a choice changes'));
ok(ws.includes('reglerSteuerung(') && ws.includes('auswahlSteuerung(') && /this\.unmount = \(\) => \{[^}]*rg\.stop\(\); al\.stop\(\)/.test(ws), 'hud.ts: die Werkstatt nutzt Regler und Auswahlliste und hält beide beim Schließen an');
ok(!/type="number"|class="pm"|class="opt"|data-variant=|data-farbe="/.test(ws), 'hud.ts: keine alten Zahlenfelder, Stepper, Segmente und Knopfreihen in der Werkstatt');
ok(!/^\.step[ {]|^\.pm[ {]|^\.opt[ {]|^\.seg |^\.pickmod|^\.slot-btn|^\.swatch/m.test(css), 'style.css: die alten Stepper- und Knopfreihen-Regeln der Werkstatt sind weg');
ok(['.werk-lage', '.wf', '.werk-hint', '.slot.on .al-knopf', '.werk .rg.ab'].every((c) => css.includes(c)), 'style.css: Grundgröße, Felder, Hinweis, belegte Plätze und geänderte Regler gestaltet');
ok((css.match(/{/g) ?? []).length === (css.match(/}/g) ?? []).length, 'style.css: Klammern gehen auf');

console.warn = warn;
console.log(`\n${bad ? '✗' : '✓'} werkstatt-check: ${good} von ${good + bad} Prüfungen gut`);
process.exit(bad ? 1 : 0);
