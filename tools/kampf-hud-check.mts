/** Gespräch 10, Schritt 4: die Kampf-Oberfläche fürs Handy (src/ui/hud.ts) ohne Browser, auf dem kleinen Stellvertreter tools/minidom.mts –
 * das echte HUD-Gerüst (`hudHtml`) mit seinen echten Knöpfen und `update`, gegen eine echte Sim je Held (UMA, PIP, BORK):
 *  - oben: Leben (mit BORKs Schild), Mana (mit Marke für die Spezial-Kosten), XP, Level, Planet / Stufe, Fortschritt, Zeit, DNA, Restgegner
 *  - links: Name des Helden, STR / INT / AGI / Krit / Angriffe / Lauf / Schutz, die aktiven Mutationen. Runde 2: im Kampf zu, nur ein kleiner
 *    Pfeil am Rand; Pfeil / W / Tipp daneben öffnen und schließen; offen = Zeitlupe (meldet es dem Spiel), neuer Lauf / HUD weg = zu
 *  - unten mittig (Runde 2; vorher rechts): Spezialknopf (Name, Zeichen, Kosten, Mana-Füllung, Abklingzeit, bereit / kalt / leer / aktiv; sagt, warum es nicht geht),
 *    Zielwahl (Nächster, wenig HP, Fernkämpfer, Heiler, Fokus per Antippen – nur angebunden an sim.setCommand / setFocus), Pause.
 *    Gespräch 5: alles in EINER Reihe (Zielwahl · Heilung · Spezial · Teilung); das Tempo ist ein sichtbarer Schieber rechts unten in
 *    der Ecke (Gespräch 11: 0,5×–2×, Schritt 0,25, Rasten 1×/2×; im GM-Testlauf bis 5×, Pause rechts daneben), GM-Leisten stellen ihn
 *    weiter über data-r="speed", T schaltet 1× ↔ 2×
 *  - Tasten am Rechner: Leertaste = Spezial, T = Tempo; nicht in Blättern und nicht, solange das HUD weg ist
 *  - Heilen / Teilen sind im normalen Spiel versteckt, mit GM-Profil (beide an) stehen sie in derselben Reihe neben dem Spezial
 * Wie es aussieht (Größen, Daumenbogen, Querformat), sagt nur der Browser; hier nur, dass die Regeln dafür da sind – und (Runde 2) eine
 * nachgerechnete Lage der Knöpfe, der Zielliste und des offenen Werte-Felds für Handy hochkant, quer und Lowkeys Rechner (2515 × 1283). */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    // the shared kit (spiel-kit, linked into node_modules) is TypeScript too; Node does not strip types there by itself (as tools/beenden-check.mts)
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });

const { Hud, hudHtml } = await import('../src/ui/hud.ts');
const { Sim } = await import('../src/game/sim.ts');
const { HEROES, HERO_IDS } = await import('../src/game/helden.ts');
const { helpBlob } = await import('../src/game/blobprofile.ts');
const { gameStore } = await import('spiel-kit/storage.ts');
type SimT = InstanceType<typeof Sim>;

// ---------------------------------------------------------------- stand-ins: sound, sparks, pictures, news
const played: string[] = [];
const audio = { play(name: string) { played.push(name); } };
const sparks: string[] = [];
const fx = new Proxy({}, { get: (_t, k) => () => { sparks.push(String(k)); } });
const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: () => 'sp.png',
  part: new Proxy({}, { get: () => 'part.png' }),
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
};
const said: string[] = [];
const herald = { clear() {}, say(m: { el: FakeEl }) { said.push(m.el.textContent); }, box: () => null, step() {} };
const lastSaid = () => said[said.length - 1] ?? '';

// ---------------------------------------------------------------- the HUD: its real frame, wired like the constructor does
const host = new FakeEl('div');
host.id = 'app';
dom.body.appendChild(host);
host.innerHTML = hudHtml(art as never);
const root = host.querySelector('#hud')!;
const q = (sel: string) => root.querySelector(sel)!;
const R = (r: string) => q(`[data-r="${r}"]`);

let sim: SimT = new Sim(3, { hero: 'uma' });
const calls: string[] = [];
let speed = 1;
/** Runde 2: was die HUD dem Spiel über die Zeitlupe sagt (true = Werte offen) */
const lupe: boolean[] = [];
const handlers = {
  start() {}, heal: () => { calls.push('heal'); sim.heal(); }, split: () => { calls.push('split'); sim.split(); },
  command: (c: string) => { calls.push(`command:${c}`); sim.setCommand(c as never); }, pause() {}, speed: (v: number) => { speed = v; },
  restart() {}, quality() {}, lobby() {},
  special: () => { calls.push('special'); return sim.useSpecial(); },
  zeitlupe: (on: boolean) => { lupe.push(on); },
  gmMode: () => gm,
};
let gm = false;
// the stand-in document has no listeners of its own: keep the HUD's „tap anywhere“ (pointerdown) here, to play it below
const docDown: ((ev: { target: FakeEl }) => void)[] = [];
(dom.doc as unknown as { addEventListener(t: string, f: (ev: { target: FakeEl }) => void): void }).addEventListener = (t, f) => { if (t === 'pointerdown') docDown.push(f); };
const tapAt = (target: FakeEl) => { for (const f of docDown) f({ target }); };
const hud = Object.create(Hud.prototype) as InstanceType<typeof Hud>;
const priv = hud as unknown as Record<string, unknown>;
const refs: Record<string, FakeEl> = {};
for (const e of root.querySelectorAll('[data-r]')) refs[e.dataset.r!] = e;
Object.assign(priv, {
  root, fx, audio, art, h: handlers, overlay: null, unmount: null, sim: null, refs, cache: new Map(), labels: new Map(), labelPool: [], tags: [],
  damageRows: new Map(), buildKey: '', lastHp: 1, spReady: null, zielT: 0, herald, nums: { clear() {}, add() {}, step() {} }, toasts: refs.toasts,
});
(priv.wireFight as () => void).call(hud);
const frame = (dt = 1 / 60) => hud.update(sim, dt);
const bind = (s: SimT) => { sim = s; hud.bind(s); frame(); };
const cssVar = (e: FakeEl, k: string) => Number(e.style.getPropertyValue(k) || 'NaN');
const step = (secs: number) => { for (let t = 0; t < secs; t += 1 / 30) { sim.step(1 / 30); sim.events.length = 0; } };

// ================================================================ the frame
console.log('— Gerüst');
ok(!root.querySelector('footer') && !!q('header.top') && !!q('.werte') && !!q('.knoepfe'), 'oben die Leisten, links die Werte, unten mittig die Knöpfe (die alte Fußleiste ist weg)');
ok(refs.werte.classList.contains('zu') && refs.wertePfeil?.getAttribute('aria-expanded') === 'false' && lupe.length === 0, 'Runde 2: beim Start ist das Werte-Feld zu (nur der Pfeil), keine Zeitlupe');
ok(['hpBar', 'manaBar', 'xpBar', 'lvl', 'areaPlanet', 'areaStufe', 'areaFill', 'time', 'dna', 'crystals', 'left'].every((r) => !!refs[r]), 'oben: Leben, Mana, XP, Level, Planet, Station, Fortschritt, Zeit, DNA, Kristalle, Restgegner');
ok(refs.areaPlanet.textContent === 'Moosmond' && /^Station \d+\/\d+$/.test(refs.areaStufe.textContent) && !refs.areaPlanet.textContent.includes('Planet 1') && !refs.areaStufe.textContent.includes('Stufe'), 'oben steht der richtige Planetenname (Moosmond) und „Station …“ statt „Planet 1 / Stufe …“');
const mitte = q('.ort-mitte')!, rechts = q('.ort-rechts')!;
ok(mitte.querySelector('[data-r="time"]') && mitte.querySelector('[data-r="dnaChip"]') && mitte.querySelector('[data-r="crystalChip"]') && mitte.children.length === 3
  && rechts.querySelector('.area-pill [data-r="areaFill"]') && rechts.querySelector('[data-r="left"]') && rechts.children.length === 2,
  'oben: Zeit, DNA und Kristalle stehen mittig in eigener Gruppe; Planet mit Fortschritt und Restgegner stehen ganz rechts');
ok(root.querySelectorAll('.attr [data-k]').length === 7 && ['STR', 'INT', 'AGI', 'Krit', 'Angriff', 'Lauf', 'Schutz'].every((t) => q('.attr').textContent.includes(t)), 'links: STR, INT, AGI, Krit, Angriff, Lauf, Schutz');
ok(!!refs.build && refs.build.getAttribute('data-a') === 'build', 'links: die Mutationen (antippen zeigt sie genauer)');
ok(!!refs.spezial && !!refs.ziel && !!q('.tempo-dock [data-a="pause"]') && !!refs.tempoRegler && !!refs.speed, 'unten mittig: Spezial, Zielwahl; rechts unten am Tempo-Schieber die Pause (Gespräch 11)');
ok(!q('.knoepfe [data-a="pause"]') && q('.tempo-dock').querySelector('[data-a="pause"]') === q('[data-a="pause"]'), 'die Pause sitzt rechts am Tempo-Regler, nicht mehr in der Knopfreihe');
const reihe = q('.knoepfe').children.filter((e) => e.tag === 'button').map((e) => e.dataset.a);
ok(reihe.join() === 'ziel,split,spezial,heal', `Gespräch 5: eine Reihe nebeneinander – ${reihe.join(' · ')} (Heilung rechts neben dem Spezial)`);
const wahl = root.querySelectorAll('[data-ziel]');
ok(wahl.map((b) => b.dataset.ziel).join() === 'nah,schwach,fern,heiler,fokus' && ['Nächster', 'Wenig HP', 'Fernkampf', 'Heiler', 'Fokus'].every((t) => refs.zielListe.textContent.includes(t)), 'Zielwahl: Nächster, Wenig HP, Fernkampf, Heiler, Fokus (Gegner antippen)');
ok(refs.zielListe.hasAttribute('hidden'), 'die Zielliste ist zu, bis man den Knopf antippt');

// ================================================================ the three heroes
for (const id of HERO_IDS) {
  const H = HEROES[id];
  console.log(`\n— ${H.name}`);
  bind(new Sim(3, { hero: id }));
  const s = sim.stats();
  ok(refs.heroName.textContent === H.name, `links steht „${H.name}“`);
  ok(refs.hpText.textContent === `${H.stats.hp} / ${H.stats.hp}` && refs.manaText.textContent === `${H.stats.mana} / ${H.stats.mana}`, `Leben ${H.stats.hp} / ${H.stats.hp}, Mana ${H.stats.mana} / ${H.stats.mana}`);
  ok(Math.abs(cssVar(refs.manaBar, '--cost') - H.special.mana / H.stats.mana) < 0.002, 'die Marke auf der Manaleiste steht bei den Spezial-Kosten');
  ok(refs['a-str'].textContent === String(Math.round(s.str)) && refs['a-agi'].textContent === String(Math.round(s.agi)) && refs['a-int'].textContent === String(Math.round(s.int)) && refs['a-krit'].textContent === `${Math.round(s.krit * 100)} %`,
    `Werte: STR ${refs['a-str'].textContent}, INT ${refs['a-int'].textContent}, AGI ${refs['a-agi'].textContent}, Krit ${refs['a-krit'].textContent}, Angriff ${refs['a-atk'].textContent}, Lauf ${refs['a-lauf'].textContent}, Schutz ${refs['a-vert'].textContent}`);
  ok(id !== 'bork' || refs['a-vert'].textContent.includes('−10 %'), 'BORK: Schutz zeigt −10 % Schaden');
  ok(refs.spName.textContent === H.special.name && refs.spCost.textContent === String(H.special.mana) && !!refs.spFace.querySelector('svg'), `Spezialknopf: „${H.special.name}“, ${H.special.mana} Mana, mit Zeichen`);
  ok(refs.spezial.classList.contains('bereit') && !refs.spezial.classList.contains('kalt') && cssVar(refs.spezial, '--m') === 1 && refs.spCd.textContent === '', 'zu Beginn bereit: Tank voll, keine Abklingzeit');
  if (id === 'pip') {
    // Organic Barrage needs somebody in reach: the button says so and nothing is spent
    for (const e of sim.enemies) { e.x = 30; e.z = 30; }
    said.length = 0;
    refs.spezial.classList.remove('los');
    refs.spezial.click();
    ok(!refs.spezial.classList.contains('los') && lastSaid().includes('Kein Gegner in Reichweite') && sim.mana === sim.manaMax, 'PIP ohne Gegner in Reichweite: geht nicht, sagt „Kein Gegner in Reichweite“, kein Mana weg');
    const e = sim.enemies.find((v) => v.alive && !v.dummy)!;
    e.x = sim.main.x + 3; e.z = sim.main.z;
  }
  sparks.length = 0;
  refs.spezial.classList.remove('los');
  refs.spezial.click();
  frame();
  ok(calls[calls.length - 1] === 'special' && refs.spezial.classList.contains('los') && sparks.includes('burst'), 'Antippen: die Spezialfähigkeit geht los (mit Funken)');
  ok(refs.spezial.classList.contains('kalt') && refs.spCd.textContent === String(Math.ceil(sim.specialCd)) && cssVar(refs.spezial, '--cd') > 0.99, `danach kalt: Ring voll, ${refs.spCd.textContent} s in der Mitte`);
  ok(refs.manaText.textContent === `${Math.floor(sim.mana)} / ${H.stats.mana}` && Math.abs(cssVar(refs.spezial, '--m') - Math.min(1, sim.mana / H.special.mana)) < 0.002, `Mana sinkt auf ${refs.manaText.textContent}, der Tank zeigt es`);
  if (id === 'bork') ok(refs.hpBar.classList.contains('shielded') && cssVar(refs.shield, '--k') > 0 && refs.spezial.classList.contains('aktiv'), 'BORK: der Schild liegt über der Lebensleiste, der Knopf zeigt „aktiv“');
  said.length = 0;
  refs.spezial.click();
  ok(lastSaid().includes('lädt noch'), `noch einmal: „${lastSaid()}“`);
  // the wait runs down (the sim's own clock: tools/helden-check.mts measures it) – here only the button's answer
  step(1);
  frame();
  ok(cssVar(refs.spezial, '--cd') < 1 && refs.spCd.textContent === String(Math.ceil(sim.specialCd)), `nach 1 s läuft der Ring weiter, noch ${refs.spCd.textContent} s`);
  sim.held.specialCd = 0; sim.held.mana = sim.manaMax; sim.held.shield = 0; sim.held.leap = null; sim.held.barrage = null;
  sparks.length = 0;
  frame();
  ok(sim.specialReady && refs.spezial.classList.contains('bereit') && !refs.spezial.classList.contains('kalt') && refs.spCd.textContent === '' && sparks.includes('burst'), 'wieder bereit: der Knopf glüht, ein Funke sagt es');
}

// ================================================================ too little mana
console.log('\n— Mana');
bind(new Sim(5, { hero: 'uma' }));
sim.held.mana = 10;
frame();
said.length = 0;
refs.spezial.click();
ok(refs.spezial.classList.contains('leer') && !refs.manaBar.classList.contains('genug') && lastSaid().includes('Zu wenig Mana: 10 von 30'), `zu wenig Mana: Knopf „leer“, „${lastSaid()}“`);

// ================================================================ target choice (Schritt 2: sim.command / sim.focus – only wired here)
console.log('\n— Zielwahl');
bind(new Sim(6, { hero: 'uma' }));
refs.ziel.click();
ok(!refs.zielListe.hasAttribute('hidden') && refs.ziel.getAttribute('aria-expanded') === 'true', 'Antippen öffnet die Liste (das Spiel läuft weiter, kein Blatt)');
ok(!priv.overlay, 'kein Blatt offen');
for (const [z, name] of [['schwach', 'Wenig HP'], ['fern', 'Fernkampf'], ['heiler', 'Heiler'], ['nah', 'Nächster']] as const) {
  if (refs.zielListe.hasAttribute('hidden')) refs.ziel.click();
  q(`[data-ziel="${z}"]`).click();
  frame();
  ok(sim.command === z && refs.zielListe.hasAttribute('hidden') && refs.zielName.textContent === name && q(`[data-ziel="${z}"]`).getAttribute('aria-checked') === 'true', `„${name}“: Befehl ${z}, Liste zu, der Knopf zeigt „${name}“`);
}
ok(!refs.ziel.classList.contains('set'), '„Nächster“ ist die Grundwahl (Knopf nicht hervorgehoben)');
const foe = sim.enemies.find((e) => e.alive && !e.dummy)!;
sim.setFocus(foe.id);
frame();
ok(refs.zielName.textContent === 'Fokus' && refs.ziel.classList.contains('set') && q('[data-ziel="fokus"]').getAttribute('aria-checked') === 'true', 'ein angetippter Gegner: der Knopf zeigt „Fokus“');
refs.ziel.click();
said.length = 0;
q('[data-ziel="fokus"]').click();
frame();
ok(sim.focus === 0 && sim.command === 'nah' && refs.zielName.textContent === 'Nächster' && lastSaid().includes('Fokus aufgehoben'), '„Fokus“ in der Liste hebt ihn auf (zurück zum Befehl davor)');
refs.ziel.click();
q('[data-ziel="fokus"]').click();
ok(lastSaid().includes('Tippe einen Gegner an') && sim.focus === 0, 'ohne Fokus sagt „Fokus“, wie es geht: einen Gegner antippen');
refs.ziel.click();
ok(root.classList.contains('ziel-offen'), 'offene Liste: die HUD sagt es (die Tutorial-Blase tritt so lange zur Seite)');
tapAt(refs.zielListe);
ok(!refs.zielListe.hasAttribute('hidden'), 'ein Tipp in die Liste lässt sie offen');
tapAt(root.querySelector('.labels')!);
ok(refs.zielListe.hasAttribute('hidden') && !root.classList.contains('ziel-offen'), 'ein Tipp ins Feld schließt sie');
refs.ziel.click();
q('[data-a="pause"]').click();
ok(refs.zielListe.hasAttribute('hidden'), 'ein anderer Knopf schließt die Liste');
if (priv.overlay) { (priv.overlay as FakeEl).remove(); priv.overlay = null; }
refs.ziel.click();
dom.clock.tick(6100);
ok(refs.zielListe.hasAttribute('hidden'), 'die offene Liste schließt sich nach 6 s von selbst');

// ================================================================ tempo: großer Schieber im Eck (Gespräch 5/11)
console.log('\n— Tempo-Regler (Gespräch 5/11)');
const slider = refs.speed as unknown as FakeEl & { value: string };
const regler = refs.tempoRegler;
ok(slider.tag === 'input' && slider.getAttribute('type') === 'range' && !slider.hasAttribute('hidden') && slider.getAttribute('aria-hidden') === null
  && slider.getAttribute('aria-label') === 'Spieltempo' && !regler.closest('.knoepfe'), 'der Regler ist sichtbar und bedienbar (Maus, Finger, Pfeiltasten), ein eigener Block neben der Knopfreihe');
ok(slider.getAttribute('min') === '0.5' && slider.getAttribute('max') === '2' && slider.getAttribute('step') === '0.25' && slider.getAttribute('value') === '1', 'normaler Wertbereich 0,5× bis 2× in Schritten von 0,25, Start 1×');
const marken = regler.querySelectorAll('.tr-marke');
const sichtbar = () => marken.filter((m) => m.style.getPropertyValue('display') !== 'none');
ok(sichtbar().map((m) => m.textContent.trim()).join() === '1×,2×' && sichtbar().map((m) => m.style.getPropertyValue('--p')).join() === '0.333,1.000' && marken.length === 5, 'Rasten bei 1× und 2× sichtbar (3×–5× versteckt, Marken an der richtigen Stelle der Bahn)');
ok(!!regler.querySelector('.tr-kopf svg') && refs.speedOut.textContent === '1×' && !!regler.querySelector('.tr-kopf [data-r="speedOut"]'), 'Tempo-Zeichen und Wert („1×“) über der Bahn');
ok(!root.querySelector('[data-a="tempo"]') && !root.querySelector('button.tempo') && !regler.querySelector('.tr-preset'), 'keine Knopfreihe fürs Tempo – ein Regler mit Bahn und Griff');
const tut: string[] = [];
hud.tat = (t) => { tut.push(t); };
played.length = 0;
slider.dispatchEvent(new FakeEvent('pointerdown'));
for (const v of ['1.25', '1.5', '1.75', '2']) { slider.value = v; slider.dispatchEvent(new FakeEvent('input')); }
frame();
ok(speed === 2 && refs.speedOut.textContent === '2×' && slider.getAttribute('aria-valuetext') === '2×' && regler.classList.contains('schnell'), 'ziehen: das Spiel bekommt jeden Wert bis 2×, daneben „2×“, der Block leuchtet gold');
ok(Math.abs(cssVar(regler, '--f') - 1) < 0.002 && regler.classList.contains('schnell'), 'die Bahn ist bis zum Griff gefüllt (--f)');
ok(played.filter((n) => n === 'tap').length === 1, 'Raste: beim Überfahren von 2× ein Klick (sonst still)');
ok(tut.length === 0, 'während des Ziehens zählt fürs Tutorial noch nichts');
slider.dispatchEvent(new FakeEvent('change'));
ok(tut.join() === 'tempo', 'loslassen: zählt fürs Tutorial (die echte Tat)');
slider.dispatchEvent(new FakeEvent('pointerdown'));
slider.value = '0.5'; slider.dispatchEvent(new FakeEvent('input')); slider.dispatchEvent(new FakeEvent('change'));
frame();
ok(speed === 0.5 && refs.speedOut.textContent === '0,5×' && regler.classList.contains('langsam') && !regler.classList.contains('schnell') && cssVar(regler, '--f') === 0, 'ganz links / unten: 0,5× (der Block wird blau)');
// Gespräch 11: im Game-Master-Testlauf bis 5× (Marken 1×–5×), danach wieder normal bis 2×
gm = true; frame();
ok(slider.getAttribute('max') === '5' && sichtbar().map((m) => m.textContent.trim()).join() === '1×,2×,3×,4×,5×' && regler.classList.contains('gm')
  && sichtbar().map((m) => m.style.getPropertyValue('--p')).join() === '0.111,0.333,0.556,0.778,1.000', 'GM-Testlauf: Regler bis 5×, Marken 1× bis 5× an der richtigen Stelle');
slider.dispatchEvent(new FakeEvent('pointerdown'));
slider.value = '5'; slider.dispatchEvent(new FakeEvent('input')); slider.dispatchEvent(new FakeEvent('change'));
frame();
ok(speed === 5 && refs.speedOut.textContent === '5×' && cssVar(regler, '--f') === 1, 'GM-Testlauf: ganz rechts 5× (fünfmal schneller)');
gm = false; frame();
ok(slider.getAttribute('max') === '2' && !regler.classList.contains('gm') && sichtbar().map((m) => m.textContent.trim()).join() === '1×,2×' && speed === 2 && refs.speedOut.textContent === '2×', 'normaler Lauf wieder bis 2×, ein zu hohes Tempo wird auf 2× gesetzt');
slider.dispatchEvent(new FakeEvent('pointerdown'));
slider.value = '2'; slider.dispatchEvent(new FakeEvent('input')); slider.dispatchEvent(new FakeEvent('change'));
frame();
ok(speed === 2 && cssVar(regler, '--f') === 1, 'ganz rechts: 2× (Ende der normalen Bahn)');
// the GM bars: gmtest sets the value and sends 'input'; gmlive and „Beenden“ set only the value (and the text)
tut.length = 0; played.length = 0;
slider.value = '2';
slider.dispatchEvent(new FakeEvent('input', { bubbles: true }));
frame();
ok(speed === 2 && refs.speedOut.textContent === '2×' && tut.length === 0 && !played.includes('tap'), 'GM-Testleiste (Wert + „input“): das Spiel übernimmt 2×, ohne Klick und ohne Tutorial-Zählung');
slider.value = '0.75';
frame();
ok(Math.abs(cssVar(regler, '--f') - 1 / 6) < 0.002 && regler.classList.contains('langsam') && slider.getAttribute('aria-valuetext') === '0,75×', 'GM-Live / „Beenden“ (nur der Wert): Füllung, Farbe und Ansage ziehen beim nächsten Bild nach');
const gml = read('src/ui/gmlive.ts');
ok(/s\.value = String\(Math\.min\(Number\(s\.getAttribute\('max'\)\) \|\| 3, Math\.max\(Number\(s\.getAttribute\('min'\)\) \|\| 0\.5, v\)\)\)/.test(gml), 'GM-Live stellt den Schieber in seinem ganzen Bereich (im GM-Testlauf bis 5×), nicht mehr nur 1×–2×');
slider.value = '1';
slider.dispatchEvent(new FakeEvent('input'));

// ================================================================ keys
console.log('\n— Tasten');
root.classList.remove('away');
tut.length = 0;
dom.press('t');
ok(speed === 2 && slider.value === '2' && refs.speedOut.textContent === '2×' && tut.join() === 'tempo', 'T = Tempo 2×: der Schieber geht mit, das Tutorial zählt');
dom.press('t');
ok(speed === 1 && slider.value === '1' && refs.speedOut.textContent === '1×', 'T noch einmal: 1×');
slider.value = '1.5'; slider.dispatchEvent(new FakeEvent('input'));
dom.press('t');
ok(speed === 1 && slider.value === '1', 'T von einem Wert dazwischen (1,5×): zurück auf 1×');
dom.press('t');
ok(speed === 2, 'und dann wieder 2×');
dom.press('t');
const before = calls.length;
dom.press(' ');
ok(calls[before] === 'special', 'Leertaste = Spezial');
root.classList.add('away');
dom.press('t');
ok(speed === 1, 'HUD weg (Lobby, Landung): keine Taste wirkt');
root.classList.remove('away');
const sheet = new FakeEl('div');
sheet.className = 'overlay sheet';
host.appendChild(sheet);
dom.press('t');
ok(speed === 1, 'ein Blatt steht (auch „Lauf beenden?“): keine Taste wirkt');
sheet.remove();

// ================================================================ Runde 2: the values behind the little arrow, slow motion while open
console.log('\n— Werte hinter dem Pfeil (Runde 2), Zeitlupe');
const zu = () => refs.werte.classList.contains('zu');
bind(new Sim(4, { hero: 'pip' }));
lupe.length = 0;
ok(zu() && !root.classList.contains('zeitlupe') && gameStore.getItem('ab.werte') === null, 'neuer Lauf: zu, kein Zeitlupe-Zeichen, nichts gemerkt (jeder Kampf beginnt zu)');
ok(refs.wertePfeil.getAttribute('data-a') === 'werte' && refs.wertePfeil.getAttribute('aria-controls') === refs.werte.id && !!refs.wertePfeil.querySelector('svg'), 'der Pfeil ist ein eigener Knopf am Werte-Feld (mit Zeichen, sagt, was er steuert)');
refs.wertePfeil.click();
ok(!zu() && lupe.join() === 'true' && refs.wertePfeil.getAttribute('aria-expanded') === 'true' && refs.wertePfeil.getAttribute('aria-label') === 'Werte zuklappen', 'Pfeil antippen: das Feld klappt auf, das Spiel bekommt „Zeitlupe an“');
ok(refs.zeitlupe.textContent.includes('Zeitlupe') && refs.zeitlupe.textContent.includes('½×'), `das Zeichen im Feld: „${refs.zeitlupe.textContent.trim()}“`);
hud.zeitlupeZeigen(true);
ok(root.classList.contains('zeitlupe'), 'solange die Zeitlupe wirkt (das Spiel sagt es jedes Bild), ist das Zeichen zu sehen');
hud.zeitlupeZeigen(false);
ok(!root.classList.contains('zeitlupe'), 'wirkt sie nicht (Level-up, Ende), ist es weg');
refs.wertePfeil.click();
ok(zu() && lupe.join() === 'true,false', 'noch einmal: zu, das Spiel bekommt „Zeitlupe aus“');
refs.wertePfeil.click();
refs.werteKopf.click();
ok(zu() && lupe.join() === 'true,false,true,false', 'der Kopf im offenen Feld klappt es auch zu');
refs.wertePfeil.click();
tapAt(refs['a-str']);
ok(!zu(), 'ein Tipp ins offene Feld (auf einen Wert) lässt es offen');
tapAt(refs.build);
ok(!zu(), '… auch auf die Mutationen');
hud.zeitlupeZeigen(true);
tapAt(root.querySelector('.labels')!);
ok(zu() && lupe.at(-1) === false && !root.classList.contains('zeitlupe'), 'ein Tipp außerhalb (ins Feld) klappt es zu – sofort normales Tempo, Zeichen weg');
tapAt(root.querySelector('.labels')!);
ok(zu() && lupe.at(-1) === false && lupe.length === 6, 'ist es schon zu, ändert ein Tipp nichts (keine doppelte Meldung)');
root.classList.remove('away');
lupe.length = 0;
dom.press('w');
ok(!zu() && lupe.join() === 'true', 'Rechner: W klappt auf');
dom.press('W');
ok(zu() && lupe.join() === 'true,false', 'W noch einmal: zu');
const blatt = new FakeEl('div');
blatt.className = 'overlay sheet';
host.appendChild(blatt);
dom.press('w');
ok(zu() && lupe.length === 2, 'W wirkt nicht, solange ein Blatt steht (Pause, Level-up, Ergebnis)');
blatt.remove();
refs.wertePfeil.click();
bind(new Sim(5, { hero: 'bork' }));
ok(zu() && lupe.at(-1) === false, 'Neustart / neuer Lauf (bind): zu, Zeitlupe aus');
refs.wertePfeil.click();
hud.hide();
ok(zu() && lupe.at(-1) === false, 'HUD weg (Lobby, Landung, Ende): zu, Zeitlupe aus');
root.classList.remove('away');
ok(!/ab\.werte/.test(read('src/ui/hud.ts')), 'der alte gemerkte Zustand („ab.werte“) ist weg – das Feld öffnet nie von selbst');

// ================================================================ mutations, help buttons
console.log('\n— Mutationen, Heilen/Teilen');
bind(new Sim(4, { hero: 'uma' }));
sim.parts.set('schere', 2);
frame();
ok(refs.build.querySelectorAll('.mut').length === sim.parts.size && refs.build.getAttribute('aria-label')!.includes('Stufe') === false && refs.build.getAttribute('aria-label')!.includes('2'), `Mutationen: ${sim.parts.size} Zeichen (mit Stufe), im Namen des Knopfs`);
ok(refs.heal.style.display !== 'none' && refs.split.style.display === 'none', 'Heilung ist im normalen Spiel immer da, Teilen versteckt');
bind(new Sim(7, { hero: 'uma', blob: helpBlob() }));
ok(refs.heal.style.display !== 'none' && refs.split.style.display === '', 'mit GM-Profil (Teilen an): Heilung bleibt rechts vom Spezial, Teilung steht links daneben');

// ================================================================ the rules for the look (the browser decides the rest)
console.log('\n— Stilregeln');
const css = read('src/ui/style.css');
ok(/\.ziel-liste\[hidden\] \{ display: none; \}/.test(css) && !/\.speed-wert \{ display: none; \}/.test(css), 'die versteckte Liste ist wirklich weg, der Tempo-Schieber ist zu sehen');
ok(/\.rund \{[^}]*width: 48px; height: 48px/.test(css) && /\.spezial \{[^}]*width: 88px; height: 88px/.test(css) && /\.ziel-wahl \{ min-height: 44px/.test(css), 'Daumengröße: Spezial 88 px, Pause 48 px, Listeneinträge ≥ 44 px');
ok(/orientation: landscape\) and \(max-height: 559px\) \{[\s\S]*?\.rund, \.tempo-dock \.pause \{ width: 44px; height: 44px; \}/.test(css), 'Querformat: kleinere Knöpfe, aber nie unter 44 px');
ok(/#app \.bn-fab \{/.test(css) && /\.bn-platz/.test(css), '„Beenden“ hat seinen Platz in der Leiste oben');
ok(/\.top-main, \.ort, \.werte, \.knoepfe, \.damage, \.msg, \.card, \.picks \{ zoom: 1\.35; \}/.test(css), 'große Bildschirme: alles 1,35-fach (lesbar vom Schreibtisch)');
const hudSrc = read('src/ui/hud.ts');
ok(!/commandMenu|class="cmd/.test(hudSrc), 'das alte Befehlsblatt ist weg (die Liste steht neben dem Knopf)');

// ================================================================ Runde 2: where everything stands – reckoned (no browser here)
console.log('\n— Lage nachgerechnet (Runde 2): hochkant, quer, Rechner');
const kRule = css.match(/\n\.knoepfe \{([^}]*)\}/)?.[1] ?? '';
const quer = css.match(/orientation: landscape\) and \(max-height: 559px\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
const kQuer = quer.match(/\.knoepfe \{([^}]*)\}/)?.[1] ?? '';
const nums = (s: string, re: RegExp) => (s.match(re)?.slice(1) ?? []).map(Number);
ok(/margin: 0 auto/.test(kRule) && /width: max-content/.test(kRule) && /left: env\(safe-area-inset-left/.test(kRule) && /right: env\(safe-area-inset-right/.test(kRule) && !/translate/.test(kRule),
  'die Knöpfe stehen mittig (links/rechts gleich, ohne translate – das gehört dem Ein- und Ausfahren)');
ok(/display: flex; align-items: center;/.test(kRule) && !/grid-template/.test(kRule) && !/\.knoepfe\.mit-hilfe \{ grid-template/.test(css),
  'Gespräch 5: eine Reihe nebeneinander (flex), die Kreise auf einer Linie – keine zweite Reihe mehr, auch nicht mit Heilen/Teilen');
ok(/\.ziel-liste \{[^}]*bottom: calc\(100% \+ 12px\)/.test(css) && /\.ziel-liste \{ left: auto; right: calc\(100% \+ 12px\); margin-left: 0; bottom: 0;/.test(quer), 'die Zielliste klappt nach oben auf (quer: links daneben – rechts unten steht der Schieber, oben wäre die Leiste im Weg)');
ok(/\.werte\.zu \{ translate: calc\(-100% - env\(safe-area-inset-left, 0px\) - 14px\) 0;/.test(css) && /\.werte-pfeil \{ position: absolute; left: 100%; top: 2px; margin-left: 4px; width: 30px; height: 54px;/.test(css),
  'zu: das Feld fährt links hinaus, nur der Pfeil (30 × 54 px) bleibt genau am Rand');
// (the tap's reach: inset top, right, bottom, left – what reaches past the left edge of the screen does not count)
const [iT, iR, iB] = nums(css, /\.werte-pfeil::before \{ content: ""; position: absolute; inset: -(\d+)px -(\d+)px -(\d+)px -(\d+)px; \}/);
ok(30 + iR >= 44 && 54 + iT + iB >= 44, `der Pfeil ist gut tippbar: ${30 + iR} × ${54 + iT + iB} px auf dem Bildschirm`);

type Box = { l: number; t: number; r: number; b: number };
const hit = (a: Box, b: Box) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
const [hg] = nums(kRule, /gap: (\d+)px/), [hb] = nums(kRule, /bottom: calc\(var\(--safe-b\) \+ (\d+)px\)/);
const [qg] = nums(kQuer, /gap: (\d+)px/), [qb] = nums(kQuer, /bottom: calc\(var\(--safe-b\) \+ (\d+)px\)/);
// Gespräch 5: the slider in the corner – phone (lying), phone upright (standing), a desk (above the chat button)
const sRule = css.match(/\n\.tempo-dock \{([^}]*)\}/)?.[1] ?? '';
const regRule = css.match(/\n\.tempo-regler \{([^}]*)\}/)?.[1] ?? '';
const pauseRule = css.match(/\n\.tempo-dock \.pause \{([^}]*)\}/)?.[1] ?? '';
const hoch = css.match(/@media \(orientation: portrait\) and \(max-width: 599px\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
const tisch = css.match(/@media \(min-width: 721px\) and \(pointer: fine\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
const schmal = css.match(/@media \(max-width: 699px\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
const [sR, sB] = nums(sRule, /right: calc\(env\(safe-area-inset-right, 0px\) \+ (\d+)px\); bottom: calc\(var\(--safe-b\) \+ (\d+)px\);/);
const [dG] = nums(sRule, /gap: (\d+)px;/);
const [sW, sH] = nums(regRule, /width: (\d+)px; height: (\d+)px;/);
const [pW, pH] = nums(pauseRule, /width: (\d+)px; height: (\d+)px;/);
const [qPW, qPH] = nums(quer, /\.tempo-dock \.pause \{ width: (\d+)px; height: (\d+)px;/);
const [qW, qH] = nums(quer, /\.tempo-regler \{ width: (\d+)px; height: (\d+)px;/);
const [hW, hH] = nums(hoch, /\.tempo-regler \{ width: (\d+)px; height: (\d+)px;/);
const [hPW, hPH] = nums(hoch, /\.tempo-dock \.pause \{ width: (\d+)px; height: (\d+)px;/);
const [hG] = nums(hoch, /\.tempo-dock \{ flex-direction: column; align-items: center; gap: (\d+)px; \}/);
const [tR, tB] = nums(tisch, /\.tempo-dock \{ right: (\d+)px; bottom: (\d+)px; \}/);
const [tW, tH] = nums(tisch, /\.tempo-regler \{ width: (\d+)px; height: (\d+)px;/);
const [mhL, mhR, mhG] = nums(schmal, /\.knoepfe\.mit-hilfe \{ left: calc\(env\(safe-area-inset-left, 0px\) \+ (\d+)px\); right: calc\(env\(safe-area-inset-right, 0px\) \+ (\d+)px\); gap: (\d+)px; \}/);
const [mhR2, mhG2] = nums(hoch, /\.knoepfe\.mit-hilfe \{ right: calc\(env\(safe-area-inset-right, 0px\) \+ (\d+)px\); gap: (\d+)px; \}/);
ok([sR, sB, dG, sW, sH, pW, pH, qPW, qPH, hW, hH, hPW, hPH, hG, tR, tB, tW, tH, mhL, mhR, mhG, mhR2, mhG2].every((n) => Number.isFinite(n) && n > 0), 'die Maße der Tempo-Knöpfe, der Pause daneben und der langen Reihe stehen in style.css (Handy, hochkant, Rechner)');
const [bahnH] = nums(css, /\.tr-bahn::before \{[^}]*height: (\d+)px;/);
const [griffT] = nums(regRule, /--T: (\d+)px/);
ok(bahnH >= 18 && griffT >= 44 && pW >= 44 && pH >= 44 && qPW >= 44 && qPH >= 44 && hPW >= 44 && hPH >= 44 && sW >= 160 && hW >= 44,
  `Handy: dicke Bahn ${bahnH} px, Griff ${griffT} px, Pause ${pW} px groß (≥ 44), Regler ${sW} × ${sH} px`);
ok(/\.tempo-dock \{ position: absolute; right: calc\(env\(safe-area-inset-right, 0px\) \+ \d+px\); bottom: calc\(var\(--safe-b\) \+ \d+px\); display: flex; align-items: flex-end; gap: \d+px; \}/.test(css)
  && /\.tempo-dock \.pause \{ flex: none; width: 48px; height: 48px; padding: 12px; \}/.test(css), 'Regler und Pause stehen als Paar rechts unten (Pause rechts daneben)');
ok(/\.tr-bahn \{ margin: calc\(\(var\(--L\) - var\(--T\)\) \/ 2\) calc\(\(var\(--T\) - var\(--L\)\) \/ 2\); rotate: -90deg; \}/.test(hoch) && /\.tr-marke b \{ rotate: 90deg; \}/.test(hoch), 'hochkant steht die Regler-Bahn senkrecht (0,5× unten, 2× oben), die Pause darunter');
ok(/#hud\.away \.tempo-dock \{ translate: 0 190px; opacity: 0; \}/.test(css) && /#hud\.away \.tempo-dock \*[^{]*\{ pointer-events: none; \}/.test(css), 'Regler und Pause fahren mit den Knöpfen ein und aus (weg = nicht antippbar)');
ok(/#hud \.tempo-regler\.tut-hl \{ position: relative;/.test(css), 'das Leuchten des Tutorials lässt den Schieber in seiner Ecke');
const chatCss = read('src/ui/chat.css');
const [cB, cR, cH] = nums(chatCss, /\.sk-root\.alienblob \.sk-fab \{ top: auto; bottom: (\d+)px; right: (\d+)px; height: (\d+)px;/);
ok(/@media \(min-width: 721px\) and \(pointer: fine\)/.test(chatCss) && cB > 0, `Rechner: der Chat-Knopf (F2) sitzt unten rechts (${cR} px vom Rand, ${cH} px hoch) – der Schieber steht darüber`);

/** the HUD on a screen of vw × vh (CSS px): the buttons, their list, the open values, the damage list, the bars on top, the slider, the chat
 * button (sizes from style.css / chat.css; the heights of the values (7 lines, the sign, two rows of mutations) and of the bars on top, the
 * width of the chat button estimated). `hilfe` = healing and splitting on (GM). */
function lage(vw: number, vh: number, fein: boolean, hilfe = false) {
  const q = vw > vh && vh <= 559, wide = vw >= 760 && vh >= 560, z = vw >= 1200 && vh >= 800 ? 1.35 : 1;
  const steht = vh > vw && vw <= 599, desk = fein && vw >= 721;
  // the row: Zielwahl · (Teilung) · Spezial · Heilung – widths and gap as style.css sets them; die Pause steht rechts am Tempo-Regler
  let w: number[], gap: number, spez: number;
  if (steht) { w = hilfe ? [52, 50, 76, 50] : [52, 76, 50]; gap = mhG2; spez = 76; }
  else if (q) { w = hilfe ? [52, 52, 74, 52] : [52, 74, 52]; gap = vw <= 699 ? mhG : qg; spez = 74; }
  else { w = hilfe ? [58, 58, 88, 58] : [58, 88, 58]; gap = vw <= 699 ? mhG : hg; spez = 88; }
  const breit = (w.reduce((a, b) => a + b, 0) + (w.length - 1) * gap) * z, bottom = q ? qb : hb;
  // centred – on a narrow screen: centred in the room left of the slider
  const [rl, rr] = vw <= 699 ? [mhL, steht ? mhR2 : mhR] : [0, 0];
  const mitteX = (rl + vw - rr) / 2;
  const rechts = q && vw <= 699; // lying phone, narrow: right-aligned in the room left of the slider
  const k: Box = rechts ? { l: vw - rr - breit, r: vw - rr, b: vh - bottom * z, t: vh - bottom * z - spez * z }
    : { l: mitteX - breit / 2, r: mitteX + breit / 2, b: vh - bottom * z, t: vh - bottom * z - spez * z };
  const label = k.b + 19 * z; // the special's name under its circle (the others hang a little less)
  const top = (q ? 68 : wide ? 54 : 88) * z;
  const wTop = (q ? 64 : wide ? 66 : 140) * z, wW = (wide ? 118 : 108) * z, wH = (vh <= 400 ? 225 : 235) * z;
  const werte: Box = { l: 10 * z, t: wTop, r: 10 * z + wW + 36 * z, b: wTop + wH };
  const pfeil: Box = { l: 0, t: wTop + 2 * z, r: 30 * z, b: wTop + 56 * z };
  const dW = (vw >= 900 && vh >= 600 ? 104 : 86) * z, dT = vh * (vh <= 720 ? 0.3 : 0.36);
  const damage: Box = { l: vw - 6 * z - dW, r: vw - 6 * z, t: dT, b: dT + 70 * z };
  let liste: Box;
  if (!q) { const lh = (16 + 18 + 5 * 44 + 5 * 4) * z, cx = (k.l + k.r) / 2; liste = { l: cx - 98 * z, r: cx + 98 * z, b: k.t - 12 * z, t: k.t - 12 * z - lh }; }
  else if (vw >= 700) liste = { l: k.l - 12 - 196, r: k.l - 12, b: k.b, t: k.b - (16 + 5 * 44 + 4 * 4) };
  else liste = { l: k.r - 300, r: k.r, b: k.b, t: k.b - (16 + 3 * 44 + 2 * 4) };
  const [sw, sh, sr, sb] = desk ? [tW + dG + pW, Math.max(tH, pH), tR, tB] : steht ? [Math.max(hW, hPW), hH + hG + hPH, sR, sB] : q ? [(qW || sW) + dG + qPW, Math.max(qH || sH, qPH), sR, sB] : [sW + dG + qPW, Math.max(sH, qPH), sR, sB];
  const regler: Box = { l: vw - sr - sw, r: vw - sr, b: vh - sb, t: vh - sb - sh };
  // the chat button: a desk – bottom right; a phone upright – right, below the place pill; lying – on top (est. 170 × 52)
  const chat: Box = desk ? { l: vw - cR - 170, r: vw - cR, b: vh - cB, t: vh - cB - cH } : q ? { l: vw - 215 - 120, r: vw - 215, t: 12, b: 60 } : { l: vw - 10 - 120, r: vw - 10, t: 128, b: 176 };
  return { k, label, top, werte, pfeil, damage, liste, regler, chat, z };
}
for (const [vw, vh, fein, name] of [[360, 640, false, 'Handy hochkant 360 × 640'], [375, 667, false, 'Handy hochkant 375 × 667'], [390, 844, false, 'Handy hochkant 390 × 844'], [844, 390, false, 'Handy quer 844 × 390'],
  [640, 360, false, 'Handy quer 640 × 360'], [568, 320, false, 'kleines Handy quer 568 × 320'], [768, 1024, false, 'Tablet hochkant 768 × 1024'], [1280, 720, true, 'Laptop 1280 × 720'],
  [2515, 1283, true, 'Lowkeys Rechner 2515 × 1283']] as const) {
  const L = lage(vw, vh, fein);
  // on narrow screens the row is centred in the room left of the slider (style.css), otherwise on the screen
  const stehtN = vh > vw && vw <= 599;
  const [cL, cR] = vw <= 699 ? [mhL, stehtN ? mhR2 : mhR] : [0, 0];
  const mitte = vw > vh && vh <= 559 && vw <= 699 ? Math.abs(L.k.r - (vw - cR)) < 0.5 : Math.abs((L.k.l + L.k.r) / 2 - (cL + vw - cR) / 2) < 0.5;
  const drin = L.k.l >= 8 && L.k.r <= vw - 8 && L.label <= vh && L.k.t > L.top;
  const frei = !hit(L.k, L.werte) && !hit(L.k, L.pfeil) && !hit(L.k, L.damage);
  const liste = L.liste.l >= 8 && L.liste.r <= vw - 8 && L.liste.t >= L.top && L.liste.b <= vh;
  ok(mitte && drin && frei && liste && !hit(L.werte, L.damage),
    `${name}: Knöpfe mittig (${Math.round(L.k.l)}–${Math.round(L.k.r)} px, unten ${Math.round(vh - L.k.b)} px), nichts überdeckt (Werte offen, Pfeil, Schaden); Zielliste ganz zu sehen, unter der Leiste (oben ab ${Math.round(L.liste.t)} px)`);
  // the slider: in the corner, on the screen, clear of the row (with the names under it), of its list, the damage list, the values and the chat button
  const reihe: Box = { ...L.k, b: L.label };
  const rg = L.regler;
  const ecke = rg.r <= vw - 8 && rg.r >= vw - 20 && rg.b <= vh - 8 && rg.b >= vh - 90 && rg.l > vw / 2 && rg.t >= L.top;
  ok(ecke && !hit(rg, reihe) && !hit(rg, L.liste) && !hit(rg, L.damage) && !hit(rg, L.werte) && !hit(rg, L.chat),
    `${name}: Tempo-Schieber rechts unten (${Math.round(rg.l)}–${Math.round(rg.r)} × ${Math.round(rg.t)}–${Math.round(rg.b)} px), frei von Knopfreihe (Abstand ${Math.round(rg.l - L.k.r)} px), Zielliste, Schaden, Werten und Chat-Knopf`);
}
// the long row (healing and splitting from the GM) – it may sit a little left of the middle on narrow screens, but never under the slider
for (const [vw, vh, fein, name] of [[375, 667, false, 'Handy hochkant 375 × 667'], [390, 844, false, 'Handy hochkant 390 × 844'], [844, 390, false, 'Handy quer 844 × 390'], [640, 360, false, 'Handy quer 640 × 360'],
  [568, 320, false, 'kleines Handy quer 568 × 320'], [1280, 720, true, 'Laptop 1280 × 720'], [2515, 1283, true, 'Lowkeys Rechner 2515 × 1283']] as const) {
  const L = lage(vw, vh, fein, true);
  const reihe: Box = { ...L.k, b: L.label };
  ok(L.k.l >= 6 && L.k.r <= vw - 8 && !hit(reihe, L.regler) && !hit(L.k, L.damage) && L.liste.l >= 8 && L.liste.r <= vw - 8 && !hit(L.liste, L.regler),
    `${name}, mit Heilen/Teilen: eine Reihe ${Math.round(L.k.l)}–${Math.round(L.k.r)} px, frei vom Schieber (${Math.round(L.regler.l - L.k.r)} px), Zielliste frei`);
}

// Auftrag 008: auf der Level-up-Karte bleibt der Name frei von Bild, Chip und Text (alle Kartensorten, Handy/Rechner)
{
  const style = read('src/ui/style.css'), ablauf = read('src/ui/ablauf.css');
  const css = (style + '\n' + ablauf).replace(/\n/g, ' ');
  const art = css.match(/\.levelup \.pick \.art \{[^}]*\}/)?.[0] ?? '';
  const img = css.match(/\.levelup \.pick \.art img \{[^}]*\}/)?.[0] ?? '';
  const b = css.match(/\.levelup \.pick b \{[^}]*\}/)?.[0] ?? '';
  ok(/overflow:\s*visible/.test(art) && /object-fit:\s*contain/.test(img) && /max-width:\s*100%/.test(img) && /max-height:\s*100%/.test(img) && !/118%/.test(img)
    && /width:\s*100%/.test(img) && /height:\s*100%/.test(img) && /position:\s*relative/.test(b) && /z-index:\s*2/.test(b) && /overflow-wrap:\s*anywhere/.test(b),
    'Level-up-Karte: Bild bleibt im eigenen Feld, Name steht im Fluss darüber (kein Überdecken, kein Abschneiden)');
  ok(/\.levelup \.pick \{[^}]*display:\s*flex[^}]*flex-direction:\s*column/.test(css) && /\.levelup \.pick \.head \{[^}]*flex-wrap:\s*wrap/.test(css)
    && !/\.levelup \.pick (?:\.what|\.ability|\.synergie|\.plus)[^{]*\{[^}]*position:\s*absolute/.test(css),
    'Level-up-Karte: Kopf/Chips/Fähigkeit/Name stehen im Spaltenfluss, nichts liegt absolut über dem Namen');
  ok(/@media \(min-width: 640px\)/.test(css) && /@media \(min-width: 900px\) and \(min-height: 600px\)/.test(css) && /@media \(min-width: 1500px\) and \(min-height: 1000px\)/.test(css),
    'Level-up-Karte: gestufte Größen für Handy/Querformat/Rechner vorhanden');
}

console.log(`\n${bad ? '✗' : '✓'} kampf-hud-check: ${good} von ${good + bad} Prüfungen gut`);
process.exit(bad ? 1 : 0);
