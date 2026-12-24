/** Prüfung der GM-Seite „Namensliste“ (src/ui/gmnamen.ts, Gespräch 5), aufgerufen von tools/gmseiten-check.mts.
 *  - die Daten (src/game/namen.ts, src/game/konzepte.ts): 30 Namen, Nummern 1 … 30, #5 Gribber = nippel, fünf Namen außerhalb, der Gwobbler mit
 *    vollständigem Konzept (sechs Bewegungen, sechs Eigenschaften auf den sechs Plätzen, zwei bis drei Varianten)
 *  - der Weg hinein: Kachel „Namensliste“ im GM-Bereich baut die Seite in dasselbe Blatt, „Zurück“ baut den Bereich wieder
 *  - die Liste: 30 Plätze als Knöpfe, vergeben mit Bild und Namen der Art aus SPECIES, frei mit Silhouette; oben die fünf außerhalb; Filter
 *  - die Konzeptkarte: Tipp auf #1 öffnet sie (Skizze als SVG, Abschnitte, Zahlen gegen die Arten), Variante färbt die Skizze, Esc schließt sie
 *  - der UMA-Dex der Spieler: verdeckte „???“-Plätze für jeden freien Namen, ohne Namen und ohne Charakter
 *  - gmnamen.css: jede gn-Klasse der Seite ist gestaltet */
import type { Ctx } from '../gmseiten-check.mts';

export async function pruefe(c: Ctx) {
  const { ok, q } = c;
  const { NAMEN, NAMEN_AUSSER, freiePlaetze, lowkeyName } = await import('../../src/game/namen.ts');
  const { KONZEPTE } = await import('../../src/game/konzepte.ts');
  const { SPECIES } = await import('../../src/game/data.ts');
  const { SLOT_IDS } = await import('../../src/game/aliens.ts');

  // ------------------------------------------------------------ Daten
  ok(NAMEN.length === 30 && NAMEN.every((p, i) => p.nr === i + 1) && new Set(NAMEN.map((p) => p.name)).size === 30, 'Namensliste: 30 Namen, Nummern 1 bis 30, keiner doppelt');
  ok(NAMEN.every((p) => p.klang.length > 3 && /^#[0-9a-f]{6}$/i.test(p.farbe)), 'jeder Name hat seinen Klang-Charakter und eine Farbe für den Platzhalter');
  const gribber = NAMEN[4];
  ok(gribber.name === 'Gribber' && gribber.art === 'nippel' && NAMEN.filter((p) => p.art).length === 1, '#5 Gribber ist vergeben an die Art nippel, sonst keiner in der Liste');
  ok(freiePlaetze().length === 29, `29 Plätze frei (${freiePlaetze().length})`);
  ok(NAMEN_AUSSER.map((n) => `${n.name}=${n.art}`).join(',') === 'Kebo=zwick,Fwuop=falter,Peckmo=panzer,Trisdy=spucker,Gweep=heiler' && lowkeyName('nippel') === 'Gribber' && lowkeyName('zwick') === 'Kebo',
    'außerhalb der Liste: Kebo, Fwuop, Peckmo, Trisdy, Gweep auf die fünf Käfer');
  const gw = KONZEPTE[NAMEN[0].konzept ?? ''];
  ok(!!gw && gw.name === 'Gwobbler' && NAMEN[0].name === 'Gwobbler', '#1 Gwobbler hat ein Konzept');
  ok(!!gw && gw.bewegungen.map((b) => b.name).join(',') === 'Idle,Gehen,Angriff,Spezial,Treffer,Tod', 'Gwobbler: Idle, Gehen, Angriff, Spezial, Treffer, Tod');
  ok(!!gw && gw.teile.length === 6 && SLOT_IDS.every((s) => gw.teile.some((t) => t.slot === s)) && gw.teile.some((t) => t.name === 'Schwabbelleib' && t.slot === 'koerper'), 'Gwobbler: sechs Eigenschaften auf Kopf, Körper, Hand, Rücken, Füße, Spezial (Körper = Schwabbelleib)');
  ok(!!gw && gw.varianten.length >= 2 && gw.varianten.length <= 3 && gw.werte.hp > 0 && gw.werte.speed > 0, 'Gwobbler: zwei bis drei Varianten und ein Zahlen-Vorschlag');

  // ------------------------------------------------------------ der Weg über den GM-Bereich
  const gm = await import('../../src/ui/gm.ts');
  const klangAb = c.audio.played.length;
  let areaBacks = 0;
  const m = c.mount('gm-area', (root) => gm.mountGmArea(root, {
    audio: c.audio as never, fx: c.fx as never, art: c.art as never, back: () => { areaBacks++; },
    monster() {}, encounters() {}, character() {}, logout() {},
  }));
  const tile = m.root.querySelector('button[data-gm="namen"]');
  ok(!!tile && tile.textContent.includes('Namensliste'), 'GM-Bereich: Kachel „Namensliste“');
  m.tap('[data-gm="namen"]');
  const r = m.root;
  ok(r.classList.contains('gm-namen') && q(r, 'h1').textContent.includes('Namensliste') && !r.querySelector('[data-gm="namen"]'), 'die Kachel baut die Namensliste in dasselbe Blatt');
  const slots = r.querySelectorAll('.gn-slot');
  ok(slots.length === 30 && slots.every((s) => s.tag === 'button'), `30 Plätze, alle sind Knöpfe (${slots.length})`);
  const s5 = q(r, '[data-act="platz"][data-v="5"]');
  ok(s5.innerHTML.includes('src="n.png"') && s5.textContent.includes('Gribber') && s5.textContent.includes(`vergeben an ${SPECIES.nippel.name}`), `#5 zeigt das Bild der Art und „vergeben an ${SPECIES.nippel.name}“ (Name aus SPECIES)`);
  const s2 = q(r, '[data-act="platz"][data-v="2"]');
  ok(!!s2.querySelector('.gn-silbox svg') && s2.textContent.includes('Plobtok') && s2.textContent.includes('plump, gepanzert') && s2.textContent.includes('frei'), 'ein freier Platz: Silhouette, Name, Klang, „frei“');
  ok(r.querySelectorAll('.gn-slot.konzept').length === 1 && q(r, '[data-v="1"]').textContent.includes('Konzept'), 'nur der Gwobbler trägt „Konzept“');
  const extra = r.querySelectorAll('.gn-extra > li');
  ok(extra.length === 5 && ['z.png', 'f.png', 'p.png', 's.png', 'h.png'].every((u) => r.querySelector('.gn-extra')!.innerHTML.includes(u)) && ['Kebo', 'Fwuop', 'Peckmo', 'Trisdy', 'Gweep'].every((n) => r.querySelector('.gn-extra')!.textContent.includes(n)),
    'oben die fünf außerhalb der Liste mit dem Bild ihrer Art');
  // Paten (src/game/aliens.ts `pate`, von einem anderen Bauer): jede Mutation mit einem Paten aus der Liste steht bei seinem Platz
  const { MODS } = await import('../../src/game/aliens.ts');
  const mitPate = MODS.filter((x) => NAMEN.some((p) => p.name === (x as { pate?: string }).pate));
  ok(mitPate.every((x) => q(r, `[data-act="platz"][data-v="${NAMEN.find((p) => p.name === (x as { pate?: string }).pate)!.nr}"]`).textContent.includes(x.name)), `Paten: ${mitPate.length} Mutationen stehen bei ihrem Namen (${mitPate.map((x) => x.name).join(', ')})`);
  m.tap('[data-act="filter"][data-v="frei"]');
  ok(r.querySelectorAll('.gn-slot').length === 29 && !r.querySelector('[data-act="platz"][data-v="5"]'), 'Filter „Frei“: 29 Plätze, Gribber nicht dabei');
  m.tap('[data-act="filter"][data-v="vergeben"]');
  ok(r.querySelectorAll('.gn-slot').length === 1, 'Filter „Vergeben“: nur der Gribber');
  m.tap('[data-act="filter"][data-v="alle"]');

  // ------------------------------------------------------------ die Konzeptkarte
  m.tap('[data-act="platz"][data-v="1"]');
  const card = r.querySelector('.gn-konzept');
  const t = r.textContent;
  ok(!!card && !!r.querySelector('svg.gn-skizze') && !r.querySelector('.gn-grid'), 'Tipp auf #1: die Konzeptkarte mit gezeichneter Skizze statt der Liste');
  ok(['Aussehen', 'Bewegungen', 'Kampfrolle', 'Spezial: Wabbelwelle', 'Sechs Eigenschaften', 'Varianten'].every((h) => t.includes(h)) && r.querySelectorAll('.gn-moves > li').length === 6 && r.querySelectorAll('.gn-part').length === 6,
    'die Karte: Aussehen, Bewegungen (6), Kampfrolle, Spezial, sechs Eigenschaften, Varianten');
  ok(r.querySelectorAll('.gn-cmp').length === 4 && ['zwick', 'panzer', 'nippel'].every((sp) => r.querySelector('.gn-cmps')!.textContent.includes(SPECIES[sp as 'zwick'].name)), 'Zahlen gegen die Arten im Spiel (Namen aus SPECIES)');
  ok(t.includes('Schwabbelleib') && (t.includes('in der Werkstatt') || t.includes('Vorschlag')), 'Schwabbelleib steht da: in der Werkstatt oder als Vorschlag');
  const vorher = q(r, 'svg.gn-skizze').getAttribute('style') ?? '';
  m.tap('.gn-var[data-v="1"]');
  const nachher = q(r, 'svg.gn-skizze').getAttribute('style') ?? '';
  ok(vorher !== nachher && nachher.includes(gw!.varianten[1].farben.body) && q(r, '.gn-var[data-v="1"]').classList.contains('sel'), 'eine Variante färbt die Skizze um');
  m.tap('[data-act="wob"]');
  ok(q(r, 'svg.gn-skizze').classList.contains('wob'), 'ein Tipp auf die Skizze lässt sie wackeln');
  q(r, '.gn-back').dispatchEvent(new c.FakeEvent('keydown', { key: 'Escape' }));
  ok(!r.querySelector('.gn-konzept') && r.querySelectorAll('.gn-slot').length === 30 && areaBacks === 0 && r.classList.contains('gm-namen'), 'Esc schließt erst die Karte, die Seite bleibt');
  m.tap('[data-act="platz"][data-v="5"]');
  ok(!!r.querySelector('.gn-one') && r.textContent.includes('Leben') && r.innerHTML.includes('src="n.png"'), 'ein vergebener Platz ohne Konzept: Karte mit Bild und den Werten im Spiel');
  m.tap('[data-act="zu"]');
  ok(r.querySelectorAll('.gn-slot').length === 30, '„Zur Namensliste“ führt zurück');
  ok(c.audio.played.length > klangAb, 'die Seite klingt (Tippen, Aufdecken)');

  // „Zurück zum Game Master“: der Bereich steht wieder
  m.tap('[data-back]');
  c.clock.tick(50);
  ok(!r.classList.contains('gm-namen') && !!r.querySelector('[data-gm="namen"]') && areaBacks === 0, '„Zurück“ baut den GM-Bereich wieder auf');
  m.stop();

  // ------------------------------------------------------------ der UMA-Dex der Spieler
  const { seite: uma, UMA_HIDDEN } = await import('../../src/ui/seiten/uma.ts');
  const html = uma.preview({ art: c.art as never, state: {} as never, colour: '#52f0c8' });
  const n = (html.match(/class="pg-unknown"/g) ?? []).length;
  ok(n === 29 && UMA_HIDDEN() === 29 && html.includes('???'), `UMA-Dex: ${n} verdeckte „???“-Plätze für die freien Namen`);
  // als ganze Wörter im Text und in Attributen ('Bo' steckt sonst in 'viewBox')
  const worte = new Set(html.split(/[^\p{L}]+/u));
  ok(freiePlaetze().every((p) => !worte.has(p.name) && !html.includes(p.klang)), 'UMA-Dex verrät keinen freien Namen und keinen Charakter');

  // ------------------------------------------------------------ CSS
  const css = c.read('src/ui/gmnamen.css');
  const ts = c.read('src/ui/gmnamen.ts');
  const used = [...new Set([...ts.matchAll(/\bgn-[a-z]+(?:-[a-z]+)*/g)].map((x) => x[0]))].filter((k) => !k.startsWith('gn-gw-'));
  const missing = used.filter((k) => !new RegExp(`\\.${k}\\b`).test(css));
  ok(missing.length === 0, `gmnamen.css gestaltet jede gn-Klasse der Seite${missing.length ? ` (fehlt: ${missing.join(', ')})` : ''}`);
  ok((css.match(/\{/g) ?? []).length === (css.match(/\}/g) ?? []).length, 'gmnamen.css: Klammern stimmen');
}
