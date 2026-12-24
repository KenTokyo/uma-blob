/** The preview pages of the start lobby without a browser (src/ui/lobbyseiten.ts, src/ui/seiten/*.ts, src/ui/lobbyseiten.css):
 *  - every tile has an action and none carries the "bald" sign any more (the eight preview tiles ask `hooks.page`, the help keeps its sheet; the alien
 *    workshop is no tile any more, it lives in the game master's area)
 *  - every page builds as clean markup: name, sentence, "Das kommt hier hin", the "Vorschau" tag and the "kommt bald" sign, the way back on top and at the foot,
 *    and no button in the sketch (it must not pretend that something works)
 *  - what each page promises: the three heroes UMA, PIP, BORK with their values from helden.ts (all unlocked, the chosen one marked), the six real species with dashes, example names, six locked badges, a tree of locked knots,
 *    example values with prices in points, look cards with prices in crystals and no money, no payment words anywhere
 *  - lobbyseiten.css: braces, animations, variables, classes (all styled, none dead), loops only over transform / opacity, buttons stand still
 *  - run for real on the small browser stand-in (tools/minidom.mts): the HUD opens each page over the lobby (lobby stopped, nothing paused), every way back
 *    (button on top, button at the foot, tap beside the page, Esc) brings the lobby back, a dimmed part only ticks and shakes, nothing stays open or listening
 * How it looks is judged on the screen by the owner. */
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    // the HUD pulls the shared spiel-kit (TypeScript in node_modules): Node does not strip the types there by itself
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock } = dom;

(globalThis as Record<string, unknown>).Element ??= FakeEl;
const { Lobby } = await import('../src/ui/lobby.ts');
const { Hud } = await import('../src/ui/hud.ts');
const { TILES, READY_TILES, PLANETS } = await import('../src/ui/lobbydata.ts');
const { SEITEN, SEITEN_IDS, isSeite, seitenHtml } = await import('../src/ui/lobbyseiten.ts');
const { BASE_SPECIES, PARTS } = await import('../src/game/data.ts');
const { HEROES, HERO_IDS, setHero } = await import('../src/game/helden.ts');
const { statRows, heroCard, STAT_DEFS } = await import('../src/ui/heldenwahl.ts');
const { pickerHtml, profileHtml, stepHero } = await import('../src/ui/seiten/blobs.ts');
const { usePreviewEnv } = await import('../src/ui/heldenwahl3d.ts');
const THREE = await import('three');
const STAT_KEYS = STAT_DEFS.map((d) => d.key);
const { UMA_COLUMNS, UMA_SPECIES } = await import('../src/ui/seiten/uma.ts');
const { BADGES, erfolgeKopfHtml, erfolgeListeHtml, erfolgeFilterHtml, erfolgeTopHtml } = await import('../src/ui/seiten/erfolge.ts');
const { BRANCHES } = await import('../src/ui/seiten/talente.ts');
const { PUNKTE_ITEMS, shopKopfHtml, shopListeHtml, shopZeileHtml } = await import('../src/ui/seiten/punkteshop.ts');
const { erfolgeUebersicht } = await import('../src/game/erfolge.ts');
const { shopZeilen } = await import('../src/game/sternshop.ts');
const { leereRaenge } = await import('../src/game/sternshopWerte.ts');
const { gibSterne } = await import('../src/game/freischalt.ts');
const { SKINS } = await import('../src/ui/seiten/skinshop.ts');
const { FRIEND_ROWS } = await import('../src/ui/seiten/freunde.ts');
const { RANK_ROWS } = await import('../src/ui/seiten/rangliste.ts');

const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: () => 'sp.png',
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png', schimmerfalter: 'sf.png', schimmerlaeufer: 'sl.png', schimmerkriecher: 'sk.png' },
};
const state = { name: 'Zora <b>', level: 4, blobs: 1, punkte: 12345, kristalle: 8 };
const EIGHT = ['blobs', 'uma', 'freunde', 'rangliste', 'erfolge', 'talente', 'punkteshop', 'skinshop'] as const;
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const stageOf = (html: string) => html.match(/<div class="pg-stage"[^>]*>([\s\S]*?)<\/div>\s*<b class="pg-sign"/)?.[1] ?? '';
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');

// ---------------------------------------------------------------- the list
ok(SEITEN_IDS.length === 8 && EIGHT.every((id) => isSeite(id) && SEITEN[id].id === id), 'acht Vorschau-Seiten, jede unter ihrer Kennung: ' + SEITEN_IDS.join(', '));
ok(!isSeite('werkstatt') && !isSeite('hilfe') && !isSeite('toString'), 'Hilfe hat keine Vorschau-Seite (sie öffnet ihr echtes Blatt), eine Werkstatt-Seite gibt es nicht');
ok(TILES.every((t) => READY_TILES.includes(t.id)) && TILES.filter((t) => isSeite(t.id)).length === 8, 'jede Kachel steht in READY_TILES, acht davon führen auf eine Vorschau-Seite');
ok(SEITEN_IDS.every((id) => SEITEN[id].lead.length > 20 && SEITEN[id].lead.length <= 90), 'jede Seite hat einen Satz (20 bis 90 Zeichen)');
ok(SEITEN_IDS.every((id) => SEITEN[id].coming.length >= 3 && SEITEN[id].coming.length <= 4 && SEITEN[id].coming.every((c) => c.length > 8 && c.length <= 70)), 'jede Seite sagt in drei bis vier kurzen Punkten, was hier hinkommt');

// ---------------------------------------------------------------- every page as markup
const pages = Object.fromEntries(SEITEN_IDS.map((id) => [id, seitenHtml(id, { art: art as never, state })])) as Record<(typeof EIGHT)[number], string>;
for (const id of SEITEN_IDS) {
  const h = pages[id], tile = TILES.find((t) => t.id === id)!, t = text(h);
  ok(h.includes(`<h1 id="pg-title">${tile.name}</h1>`) && h.includes(`--c:${tile.colour}`) && t.includes(SEITEN[id].lead), `${tile.name}: Name im Kopf, Farbe der Kachel als Akzent, Satz`);
  ok(h.includes('Das kommt hier hin') && SEITEN[id].coming.every((c) => t.includes(c)), `${tile.name}: „Das kommt hier hin“ mit allen Punkten`);
  ok(h.includes('Vorschau</span>') && h.includes('>kommt bald</b>') && h.includes('class="pg-stage"') && h.includes('aria-label="Vorschau: '), `${tile.name}: Ausblick klar als Vorschau markiert (Etikett und Schild „kommt bald“)`);
  ok(count(h, /<button[^>]*data-back/g) === 2 && /class="pg-back"/.test(h) && /class="pg-down"/.test(h) && h.indexOf('pg-back') < h.indexOf('pg-card') && h.indexOf('pg-down') > h.indexOf('pg-view'), `${tile.name}: „Zurück in die Lobby“ oben und unten`);
  ok(!/<(button|a|input|select|textarea|form)\b/.test(stageOf(h)) && !/\bon[a-z]+=|data-x\b|href=/.test(h), `${tile.name}: im Ausblick kein Knopf, Link oder Feld, nichts, das so tut, als ginge etwas`);
  ok(!/undefined|NaN|\[object|null/.test(h) && !/<b>\s*<\/b>/.test(h), `${tile.name}: keine ungültigen Werte im Markup`);
  const ids = [...h.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  ok(new Set(ids).size === ids.length, `${tile.name}: keine Kennung doppelt (${ids.length})`);
  ok(!/€|\bEuro|\bEUR\b|\bUSD\b|\$|kauf|bezahl|zahlung|echtgeld|\babo\b|\bkosten/i.test(t), `${tile.name}: kein Geld, keine Bezahl- oder Kauf-Wörter`);
  ok(count(h, /<svg\b/g) === count(h, /<\/svg>/g), `${tile.name}: jede Zeichnung ist geschlossen`);
}
ok(new Set(SEITEN_IDS.map((id) => pages[id])).size === 8, 'jede Seite sieht anders aus (acht verschiedene Seiten)');

// ---------------------------------------------------------------- what each page promises
{
  // Blobs is built like the lobby's planet choice: the chooser fills the left card, the profile tops the right column, "Das kommt hier hin" sits small below
  const h = pages.blobs, s = stageOf(h), t = text(h);
  const card = h.slice(h.indexOf('<section class="pg-card"'), h.indexOf('<div class="pg-side">'));
  const side = h.slice(h.indexOf('<div class="pg-side">'), h.indexOf('<section class="pg-view"'));
  ok(h.includes('class="pg-body pg-eigen"') && card.includes('data-pick') && !card.includes('pg-coming') && side.includes('data-prof') && !card.includes('data-prof') && h.indexOf('data-prof') < h.indexOf('class="pg-view"'),
    'Blobs: links der Blob-Wähler in der Karte, rechts oben das Profil, darunter der Vorschau-Rahmen');
  ok(/<div class="pg-bar"><h2>Das kommt hier hin<\/h2>/.test(h) && count(s, /<li style="--i:\d">/g) === SEITEN.blobs.coming.length && s.startsWith('<ul class="pg-later">') && !/<button/.test(s) && text(h).includes(SEITEN.blobs.note!),
    'Blobs: „Das kommt hier hin“ steht klein im Vorschau-Rahmen unter dem Profil (ohne Knöpfe), die Hinweis-Zeile zum Wählen nach „Starten“ bleibt');
  ok(count(card, /data-pick-go="-1"/g) === 1 && count(card, /data-pick-go="1"/g) === 1 && count(card, /class="pg-dot[^"]*" type="button" data-pick-to="\d"/g) === 3 && count(card, /<canvas class="pg-gl/g) === 3,
    'Blobs: zwei Pfeile ‹ ›, drei Punkte (einer je Blob), je Blob eine Zeichenfläche für die 3D-Vorschau');
  ok(/class="pg-dot on"[^>]*data-pick-to="0"/.test(card) && count(card, /pg-dot on/g) === 1 && card.includes('data-hero="uma"') && /class="pg-gl on" data-pick-gl="uma"/.test(card) && count(card, /pg-hero-body/g) === 1,
    'Blobs: ohne Speicher startet der Wähler auf UMA (Punkt 1 leuchtet, ein großer CSS-Blob als Ersatz)');
  ok(t.includes(`${HEROES.uma.name} ${HEROES.uma.role}`) && count(card, /freigeschaltet/g) === 1 && count(card, />gewählt</g) === 1, 'Blobs: Name, Rolle, „freigeschaltet“ und „gewählt“ (UMA ist gewählt)');
  ok(count(h, /class="pg-hero"/g) === 1 && count(h, /class="pg-prof"/g) === 1 && count(h, /<ul class="pg-stats"/g) === 1 && !/<img\b/.test(card.slice(card.indexOf('data-pick'))), 'Blobs: genau ein großer Blob und ein Profil (nicht mehr drei Karten nebeneinander)');

  // the profile of every blob: the seven values from heroCard/statRows and what is special
  for (const id of HERO_IDS) {
    const p = profileHtml(id), c = heroCard(HEROES[id]), pt = text(p);
    const rows = statRows(HEROES[id]);
    ok(rows.length === 7 && rows.every((r) => p.includes(`<li data-stat="${r.key}"><abbr title="${r.name}">${r.label}</abbr><span class="pg-meter" aria-hidden="true"><i style="--k:${r.share.toFixed(3)}"></i></span><b>${r.text}</b></li>`))
      && ['HP', 'STR', 'INT', 'AGI', 'Mana', 'Tempo', 'Krit'].every((l) => p.includes(`>${l}</abbr>`)),
      `Blobs/${c.name}: alle sieben Werte (HP, STR, INT, AGI, Mana, Tempo, Krit) als Balken mit Zahl, aus statRows wie die Heldenwahl`);
    ok(pt.includes('Besonderheiten') && pt.includes(`Angriff ${c.primary.name} ${c.primary.range} ${c.primary.line}`) && pt.includes(`Spezial ${c.special.name} ${c.special.line} ${c.special.cost}`),
      `Blobs/${c.name}: Besonderheiten – Angriff „${c.primary.name}“ (${c.primary.range}, ${c.primary.line}), Spezial „${c.special.name}“ mit Wirkung und ${c.special.cost}`);
    ok(c.passive ? pt.includes(`Passiv ${c.passive}`) : !pt.includes('Passiv'), `Blobs/${c.name}: Passiv ${c.passive ? `„${c.passive}“` : 'gibt es nicht und steht nicht da'}`);
    ok(p.includes(`>${c.name}</h2>`) && pt.includes(c.text) && p.includes(`--h:${c.colour}`), `Blobs/${c.name}: Profil mit Name, Satz und Farbe des Blobs`);
  }
  ok(HERO_IDS.some((id) => profileHtml(id).includes('--k:1.000')) && STAT_KEYS.every((k) => HERO_IDS.some((id) => statRows(HEROES[id]).find((r) => r.key === k)!.share === 1)), 'Blobs: der Beste je Wert hat den vollen Balken');
  ok(stepHero('uma', 1) === 'pip' && stepHero('bork', 1) === 'uma' && stepHero('uma', -1) === 'bork' && stepHero('pip', -1) === 'uma', 'Blobs: weiter und zurück gehen rundherum (BORK → UMA, UMA → BORK)');

  const g = globalThis as { localStorage: unknown }, keep = g.localStorage, box = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } };
  setHero('bork');
  const b2 = seitenHtml('blobs', { art: art as never, state });
  g.localStorage = keep;
  ok(b2.includes('data-hero="bork"') && /class="pg-dot on"[^>]*data-pick-to="2"/.test(b2) && b2.includes(`>${HEROES.bork.name}</h2>`) && count(b2, />gewählt</g) === 1, 'Blobs: mit gespeichertem BORK startet der Wähler auf BORK (Punkt 3, Profil von BORK, „gewählt“)');
  ok(pickerHtml('pip', 'uma').includes('data-hero="pip"') && !pickerHtml('pip', 'uma').includes('>gewählt<') && pickerHtml('pip', 'pip').includes('>gewählt<'), 'Blobs: „gewählt“ steht nur beim Blob, der in den Lauf geht');
}
{
  // every other page looks exactly as before: no own part, the head card with "Das kommt hier hin", the sketch under "Ausblick"
  for (const id of SEITEN_IDS.filter((x) => x !== 'blobs' && x !== 'erfolge' && x !== 'punkteshop')) {
    const h = pages[id];
    ok(!SEITEN[id].own && h.includes('<div class="pg-body" data-body') && h.includes('<h2>Ausblick</h2>') && h.indexOf('class="pg-coming"') < h.indexOf('<div class="pg-side">') && !/data-pick|data-prof|data-hover|pg-eigen|pg-later/.test(h) && h.includes(' · Vorschau<'),
      `${TILES.find((t) => t.id === id)!.name}: Aufbau wie bisher (Kopf mit „Das kommt hier hin“, Ausblick rechts)`);
  }
}
{
  const s = stageOf(pages.uma), t = text(s);
  ok(UMA_SPECIES.length === 9 && UMA_SPECIES.includes('nippel') && UMA_COLUMNS.join(' · ') === 'Getroffen · Besiegt · Fundort · Mutationen', 'UMA-Dex: Spaltenköpfe „Getroffen · Besiegt · Fundort · Mutationen“, neun Arten (inkl. Schimmer)');
  ok(UMA_SPECIES.every((sp) => s.includes(`src="${(art.species as Record<string, string>)[sp]}"`) && t.includes(BASE_SPECIES[sp].name)), 'UMA-Dex: jede der sechs echten Arten mit Bild und Namen aus dem Spiel');
  ok(count(s, /class="pg-alien"/g) === 9 && count(s, new RegExp(`<b>${PLANETS[0].name}</b>`, 'g')) === 9, 'UMA-Dex: Fundort „Moosmond“ bei allen neun (wahr: dort leben sie)');
  ok(UMA_SPECIES.every((sp) => t.includes(PARTS[BASE_SPECIES[sp].gives].name)) && count(s, /class="pg-chip"/g) === 9, 'UMA-Dex: Mutation = das Beute-Teil der Art aus data.ts');
  const counters = [...s.matchAll(/<small>(Getroffen|Besiegt)<\/small><b>(.*?)<\/b>/g)];
  ok(counters.length === 18 && counters.every((m) => !/\d/.test(text(m[2])) && m[2].includes('–')), 'UMA-Dex: „Getroffen“ und „Besiegt“ zeigen Striche statt Zahlen');
  ok(count(pages.uma, /class="pg-uma-head" aria-hidden/g) === 1 && UMA_COLUMNS.every((c) => count(s, new RegExp(`<small>${c}</small>`, 'g')) === 9), 'UMA-Dex: Spaltenköpfe oben (breit) und an jedem Feld (Handy)');
}
{
  const s = stageOf(pages.freunde), t = text(s), n = text(pages.freunde);
  ok(count(s, /class="pg-person"/g) === FRIEND_ROWS && t.includes('Freund 1') && t.includes('Freund 3') && count(s, /Beispiel/g) === FRIEND_ROWS, `Freunde: ${FRIEND_ROWS} Beispielzeilen („Freund 1 …“), jede als Beispiel gekennzeichnet`);
  ok(n.includes('Anmeldung'), 'Freunde: Hinweis, dass später eine Anmeldung kommt');
}
{
  const s = stageOf(pages.rangliste), t = text(s), n = text(pages.rangliste);
  ok(count(s, /class="pg-rank place\d"/g) === RANK_ROWS && t.includes('Spieler 1') && count(s, /Beispiel/g) === RANK_ROWS && t.includes('Zora <b> (du)'), `Rangliste: ${RANK_ROWS} Beispielplätze mit erfundenen Namen und die eigene Zeile`);
  ok(n.includes('Anmeldung') && s.startsWith('<ol class="pg-ranks">'), 'Rangliste: Hinweis auf die spätere Anmeldung, eine geordnete Liste');
}
{
  // Erfolge: echte Seite mit eigenen Teil (Filter + Liste), kein Vorschau-Blatt mehr
  const sicht = erfolgeUebersicht(), kopf = erfolgeKopfHtml(sicht, 12345), filter = erfolgeFilterHtml(sicht), top = erfolgeTopHtml(sicht), liste = erfolgeListeHtml(sicht), h = pages.erfolge, txt = text(h);
  ok(SEITEN.erfolge.own !== undefined && h.includes('data-erf-kopf-host') && h.includes('data-erf-liste') && txt.includes('Erfolge sammeln, Sterne verdienen'), 'Erfolge: echte Seite mit eigenem Kopf- und Listenteil (kein Vorschau-Blatt mehr)');
  ok(BADGES.length === 6 && BADGES.map((b) => b.name).join('|') === 'Erste Landung|Fünf Käfer besiegt|Geteilt und gewonnen|Frisch geflickt|Alle Arten getroffen|Volle Ausrüstung', 'Erfolge: die alten sechs Abzeichen stehen vorn');
  ok(sicht.length === 139 && liste.split('class="erf-item').length - 1 === 139 && count(liste, /role="progressbar"/g) === 139 && count(liste, /class="erf-rar"/g) === 139,
    `Erfolge: ${sicht.length} Einträge, jeder mit Fortschrittsbalken und Seltenheit`);
  ok(['Gewöhnlich', 'Ungewöhnlich', 'Selten', 'Episch', 'Legendär'].every((n) => liste.includes(n + ' ·')) && liste.includes('+1') && liste.includes('+3') && liste.includes('+5') && liste.includes('+10') && liste.includes('+20'), 'Erfolge: fünf Seltenheiten mit ihren Sternenwerten (1/3/5/10/20)');
  const cats = ['Alle', 'Allgemein', 'Kampf', 'Überleben', 'Evolution', 'Mutationsmeisterschaft', 'Charaktermeisterschaft', 'Planeten', 'Herausforderungen', 'Geheimnisse'];
  ok(cats.every((c) => filter.includes(c)) && count(filter, /data-erf-kat=/g) === 10 && ['Alle', 'In Arbeit', 'Geschafft', 'Eingelöst'].every((n) => filter.includes(n)) && count(filter, /data-erf-prog=/g) === 4 && !kopf.includes('data-erf-kat='),
    'Erfolge: Kategorien und Fortschritt als Leiste über der rechten Liste');
  ok(/data-erf-sterne[^>]*>12\.345/.test(kopf) && kopf.includes('Alle einlösen') && kopf.includes('geschafft') && kopf.includes('uneingelöst') && kopf.includes('offen') && !kopf.includes('warten') && kopf.includes('Deine Top 3') && count(top, /class="erf-top-item/g) === 3,
    'Erfolge: echtes Sternenkonto (12.345), Zähler geschafft/uneingelöst/offen, Top 3 links und „Alle einlösen“');
  ok(count(liste, /data-erf-pin=/g) === sicht.length && /data-erf-pin="[^"]+"[^>]*>☆</.test(liste), 'Erfolge: jeder Eintrag hat einen ☆-Knopf zum Anheften in die Top 3');
  const nurKampf = erfolgeListeHtml(sicht, 'kampf', 'alle');
  ok(count(nurKampf, /data-kat="kampf"/g) > 10 && !/data-kat="(planeten|evolution|mutation|geheimnisse|ueberleben|charakter|allgemein|herausforderungen)"/.test(nurKampf), 'Erfolge: Kategorie-Filter zeigt nur die gewählte Kategorie');
  const sicht2 = sicht.map((x, i) => ({ ...x, fertig: i === 0 ? true : x.fertig, eingeloest: i === 1 ? true : x.eingeloest }));
  const nurFertig = erfolgeListeHtml(sicht2, 'alle', 'fertig'), nurGeloest = erfolgeListeHtml(sicht2, 'alle', 'eingeloest'), nurOffen = erfolgeListeHtml(sicht2, 'alle', 'offen');
  ok(nurFertig.includes('data-erf="landung"') && nurFertig.includes('data-erf-claim="landung"') && !nurOffen.includes('data-erf="landung"') && nurGeloest.includes('data-erf="kills5"') && !nurGeloest.includes('data-erf="landung"'),
    'Erfolge: Fortschritts-Filter trennt offen, geschafft (mit Einlösen-Knopf) und eingelöst');
  ok(liste.includes('Mutationsmeisterschaft') && count(liste, /data-kat="mutation"/g) === 52 && count(liste, /data-kat="mutation"[\s\S]*?Meister I/gi) >= 16, 'Erfolge: Mutationsmeisterschaft mit je drei Stufen für alle 16 Mutationen');
  ok(sicht.every((s) => s.ziel >= 1 && s.wert >= 0 && s.wert <= s.ziel && s.anteil >= 0 && s.anteil <= 1 && s.def.sterne >= 1 && s.def.name.length > 0 && s.def.text.length > 0), 'Erfolge: jeder Eintrag hat Ziel, gekappten Fortschritt 0…Ziel, Sterne und Texte');
}
{
  const s = stageOf(pages.talente);
  const knots = count(s, /class="pg-knot/g), paths = count(s, /<path d="M[\d. L]+" style="--b:/g);
  ok(knots === 1 + BRANCHES.reduce((n, b) => n + b.knots.length, 0) && count(s, /pg-lockbadge/g) === knots && paths === BRANCHES.length, `Talentbaum: ${knots} gesperrte Knoten (Wurzel und drei Äste) mit ${paths} Linien`);
  const pts = [{ x: 50, y: 87 }, ...BRANCHES.flatMap((b) => b.knots.map(([x, y]) => ({ x, y })))];
  const near = pts.flatMap((a, i) => pts.slice(i + 1).map((b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.05))).filter((d) => d < 16);
  ok(pts.every((p) => p.x > 8 && p.x < 92 && p.y > 8 && p.y < 92) && near.length === 0, 'Talentbaum: alle Knoten liegen im Bild und keiner berührt den anderen');
  ok(/viewBox="0 0 100 100" preserveAspectRatio="none"/.test(s) && count(s, /<li style="--b:/g) === 3, 'Talentbaum: Linien in einem Bild von 100 × 100, drei Äste in der Zeile darunter erklärt');
}
{
  // Sternenshop: echte Seite mit zehn Werten, je zehn Rängen, Sternenpreisen und Kaufen-Knopf
  const stand = { version: 1 as const, raenge: { ...leereRaenge(), maxHp: 2, schaden: 1 } };
  const zeilen = shopZeilen(12, stand), kopf = shopKopfHtml(12, zeilen), liste = shopListeHtml(zeilen), h = pages.punkteshop, txt = text(h);
  ok(SEITEN.punkteshop.own !== undefined && h.includes('data-shp-kopf-host') && h.includes('data-shp-liste') && txt.includes('Sterne aus Erfolgen werden hier zu dauerhaften Werten'), 'Sternenshop: echte Seite mit eigenem Kopf- und Listenteil');
  ok(PUNKTE_ITEMS.length === 10 && ['Maximale HP', 'Physischer Schaden', 'Intelligenz', 'Beweglichkeit', 'Bewegungstempo', 'Mana', 'Kritische Trefferchance', 'Kritischer Schaden', 'Rüstung', 'Manaregeneration'].every((n) => PUNKTE_ITEMS.some((i) => i.name === n)), 'Sternenshop: alle zehn permanenten Grundwerte');
  ok(count(liste, /class="shp-item/g) === 10 && count(liste, /class="shp-pips"/g) === 10 && count(liste, /<i class=/g) === 100 && zeilen.every((z) => z.max === 10), 'Sternenshop: zehn Werte mit je zehn Rang-Pips');
  ok(/data-shp-sterne[^>]*>12</.test(kopf) && kopf.includes('Sterne') && kopf.includes('Ränge <b>3/100</b>'), 'Sternenshop: echtes Sternenkonto (12) und Rang-Übersicht (3/100)');
  ok(zeilen[0].rang === 2 && zeilen[0].kosten === 3 && zeilen[0].kaufbar && zeilen[1].rang === 1 && zeilen[1].kosten === 2 && zeilen[2].rang === 0 && zeilen[2].kosten === 1, 'Sternenshop: steigende Preise je Rang (Rang 3 kostet 3 ★, Rang 2 kostet 2 ★, Rang 1 kostet 1 ★)');
  ok(count(liste, /data-shp-kauf=/g) === 10 && liste.includes('data-shp-kauf="maxHp"') && shopZeileHtml(shopZeilen(0, { version: 1, raenge: { ...leereRaenge(), maxHp: 10 } })[0]).includes('Maximalrang') && shopZeileHtml(shopZeilen(0, stand)[2]).includes('disabled'),
    'Sternenshop: Kaufen-Knöpfe nur wo Sterne reichen, Maximalrang ohne Knopf');
  ok(['+5 HP pro Rang', '+0,5 Schaden pro Rang', '+0,5 Intelligenz pro Rang', '+0,5 Beweglichkeit pro Rang', '+1 Bewegungstempo pro Rang', '+3 Mana pro Rang', '+0,5 %-Punkte Krit pro Rang', '+1 %-Punkt Krit-Schaden pro Rang', '+0,5 Rüstung pro Rang', '+0,1 Mana/s pro Rang'].every((s) => kopf.includes(s) || liste.includes(s) || text(liste).includes(s)),
    'Sternenshop: jede Wirkung je Rang steht dran (+5 HP, +0,5 Schaden, +0,5 INT, +0,5 BEW, +1 Tempo, +3 Mana, +0,5 %-Pkt. Krit, +1 %-Pkt. Krit-Schaden, +0,5 Rüstung, +0,1 Mana/s)');
}
{
  const s = stageOf(pages.skinshop), t = text(s), n = text(pages.skinshop);
  ok(SKINS.length >= 3 && SKINS.length <= 4 && count(s, /class="pg-skin"/g) === SKINS.length && count(s, /src="hero\.png"/g) === SKINS.length && new Set(SKINS.map((k) => k.turn)).size === SKINS.length, `Skin-Shop: ${SKINS.length} Look-Karten, das Blob-Bild jeweils in anderer Farbe getönt`);
  ok(count(s, /<small>Kristalle<\/small>/g) === SKINS.length && SKINS.every((k) => Number.isInteger(k.crystals) && k.crystals > 0) && t.includes('Dein Stand: 8 Kristalle'), 'Skin-Shop: Preise in Kristallen, der echte Stand');
  ok(n.includes('Nur zum Ansehen') && !/<(button|a|input|form)\b/.test(pages.skinshop.replace(/<button[^>]*data-back[\s\S]*?<\/button>/g, '')), 'Skin-Shop: „Nur zum Ansehen“, keinerlei Knopf oder Feld außer dem Weg zurück');
}
{
  // a name from the player never becomes markup
  ok(SEITEN_IDS.every((id) => !pages[id].includes('<b>Zora <b>')) && pages.rangliste.includes('Zora &lt;b&gt; (du)'), 'Namen des Spielers kommen nur als Text auf die Seite');
}

// ---------------------------------------------------------------- lobbyseiten.css
const css = read('src/ui/lobbyseiten.css'), lobbyCss = read('src/ui/lobby.css'), style = read('src/ui/style.css');
const strip = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, '');
const stripped = strip(css);
ok([...stripped].reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0) === 0 && count(stripped, /\(/g) === count(stripped, /\)/g), 'lobbyseiten.css: Klammern gehen auf');
const defined = new Set([...(stripped + strip(lobbyCss) + strip(style)).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
const KEYWORDS = /^(infinite|alternate|alternate-reverse|reverse|normal|forwards|backwards|both|none|ease|ease-in|ease-out|ease-in-out|linear|steps|paused|running)$/;
const usedAnim = new Set<string>();
for (const m of stripped.matchAll(/(?:^|[;{\s])animation(?:-name)?\s*:\s*([^;}]+)/g)) {
  for (const part of m[1].split(/,(?![^(]*\))/)) {
    const name = part.trim().split(/\s+/).find((w) => /^[a-z][\w-]*$/i.test(w) && !KEYWORDS.test(w) && !/^[\d.]+m?s$/.test(w));
    if (name) usedAnim.add(name);
  }
}
const missingAnim = [...usedAnim].filter((a) => !defined.has(a));
ok(usedAnim.size >= 8 && missingAnim.length === 0, `lobbyseiten.css: alle ${usedAnim.size} benutzten Animationen sind definiert (die der Lobby)` + (missingAnim.length ? ` – fehlt: ${missingAnim.join(', ')}` : ''));
const setVars = new Set([...(stripped + strip(lobbyCss) + strip(style)).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
for (const v of ['--c', '--i', '--b', '--t', '--p', '--l', '--h', '--hd', '--hh', '--bw', '--bh', '--es', '--k']) setVars.add(v); // set by the pages through style attributes
const missingVars = [...new Set([...stripped.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))].filter((v) => !setVars.has(v));
ok(missingVars.length === 0, 'lobbyseiten.css: alle benutzten Variablen sind irgendwo gesetzt' + (missingVars.length ? ` – fehlt: ${missingVars.join(', ')}` : ''));
const looped = [...stripped.matchAll(/animation\s*:[^;}]*\binfinite\b[^;}]*/g)];
const MOVES = new Set(['transform', 'translate', 'scale', 'opacity']);
const loopNames = new Set(looped.flatMap((m) => [...m[0].matchAll(/\b(lob-[\w-]+)/g)].map((x) => x[1])));
const loopFrames = [...strip(lobbyCss).matchAll(/@keyframes\s+(lob-[\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)].filter((m) => loopNames.has(m[1]));
ok(looped.length > 0 && looped.length <= 8 && loopFrames.length === loopNames.size && loopFrames.every((m) => [...m[2].matchAll(/([\w-]+)\s*:/g)].every((p) => MOVES.has(p[1]))), `lobbyseiten.css: ${looped.length} Dauerschleifen (höchstens 8), alle nur über transform / translate / scale / opacity (${[...loopNames].join(', ')})`);
const rules = [...stripped.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const aimed = ['.pg-back', '.pg-down', '.pg-pill', '.pg-badge', '.pg-blob', '.pg-alien', '[data-ghost]'];
const restless = rules.filter((r) => /\binfinite\b/.test(r.body) && r.sel.split(',').some((x) => aimed.includes(x.trim().replace(/^\.overlay\.seite\s+/, ''))));
ok(rules.length > 100 && restless.length === 0, 'lobbyseiten.css: Knöpfe und tippbare Teile stehen still (nur Kopf-Symbol, LEDs, Strich und Lichtstreifen bewegen sich endlos)');
ok(/prefers-reduced-motion/.test(css) && /\.overlay\.seite\.leave \{[^}]*lob-fade-out/.test(stripped), 'lobbyseiten.css: wenig Bewegung wird respektiert, die Seite blendet beim Gehen aus');
ok(/@media \(hover: hover\) and \(pointer: fine\)\s*\{\s*\.pg-bg \{[^}]*backdrop-filter/.test(stripped) && !/\.pg-(?!bg)[\w-]*\s*\{[^}]*backdrop-filter/.test(stripped), 'lobbyseiten.css: Unschärfe nur hinter der Seite und nur für Maus und Schreibtisch');
const sources = ['src/ui/lobbyseiten.ts', ...EIGHT.map((id) => `src/ui/seiten/${id === 'talente' ? 'talente' : id}.ts`), 'src/ui/seiten/rahmen.ts'].map(read).join('\n');
const usedClasses = new Set([...sources.matchAll(/\bpg-[a-z][\w-]*/g)].map((m) => m[0]));
const styledClasses = new Set([...stripped.matchAll(/\.(pg-[a-z][\w-]*)/g)].map((m) => m[1]));
const unstyled = [...usedClasses].filter((c) => !styledClasses.has(c));
const dead = [...styledClasses].filter((c) => !usedClasses.has(c));
ok(unstyled.length === 0 && dead.length === 0, `lobbyseiten.css: ${usedClasses.size} Klassen im Code, alle gestaltet, keine tote Gestaltung` + (unstyled.length ? ` – ohne Stil: ${unstyled.join(', ')}` : '') + (dead.length ? ` – ohne Verwendung: ${dead.join(', ')}` : ''));
ok(/\.pg-top \{[^}]*position: sticky/.test(stripped) && /\.pg-body \{[^}]*overflow-y: auto/.test(stripped) && /@media \(min-width: 880px\) and \(min-height: 560px\)/.test(stripped) && /clamp\(9\.5px, min\(2\.67vw/.test(stripped), 'lobbyseiten.css: Handy-Hochformat scrollt, der Weg zurück bleibt oben haften, breite Bildschirme eine eigene Anordnung, Grundgröße wie die Lobby');

// ---------------------------------------------------------------- run for real: the lobby asks for the pages
const audio = {
  sfxOn: true, musicOn: false, context: null as null | { state: string }, unlocked: 0,
  played: [] as (string | number)[][],
  play(name: string, ...r: number[]) { this.played.push([name, ...r]); },
  setSfx() {}, setMusic() {}, unlock() { this.unlocked++; this.context = { state: 'running' }; },
};
const fxCalls: { name: string; args: unknown[] }[] = [];
const fx = new Proxy({}, { get: (_t, name: string) => (...args: unknown[]) => { fxCalls.push({ name, args }); } });
const asked: string[] = [];
const lobby = new Lobby({ audio: audio as never, fx: fx as never, art: art as never, hooks: { start() {}, gm: () => asked.push('gm'), settings() {}, help: () => asked.push('help'), page: (id) => asked.push(id) } });
const root = new FakeEl('div'); root.className = 'overlay lobby'; dom.body.appendChild(root);
const stopLobby = lobby.mount(root, true);
ok(TILES.every((t) => !root.querySelector(`[data-tile="${t.id}"]`)!.classList.contains('soon')) && root.querySelectorAll('.soon').length === 0, 'Lobby: keine Kachel trägt mehr „bald“');
for (const t of TILES) root.querySelector(`[data-tile="${t.id}"]`)!.click();
ok(TILES.length === 9 && asked.join() === [...TILES.map((t) => (t.id === 'hilfe' ? 'help' : t.id))].join(), 'Lobby: jede der neun Kacheln hat eine Aktion (acht Seiten, Hilfe), jede ruft ihre eigene, keine den Game Master');
ok(lobby.player.name === 'Blob' && lobby.player === (lobby as unknown as { state: unknown }).state, 'Lobby: die Seiten lesen Name und Stand aus dem Spieler der Lobby');
stopLobby(); clock.tick(100000);

// ---------------------------------------------------------------- run for real: the HUD around it
const app = new FakeEl('div'); dom.body.appendChild(app);
const hudRoot = new FakeEl('div'); app.appendChild(hudRoot);
const events: string[] = [];
const handlers = { start: () => events.push('start'), heal() {}, split() {}, command() {}, pause: (on: boolean) => events.push(`pause:${on}`), speed() {}, restart() {}, quality() {}, lobby() {} };
const hud = Object.create(Hud.prototype) as Record<string, unknown> & InstanceType<typeof Hud>;
const priv = hud as unknown as Record<string, unknown>;
Object.assign(priv, { root: hudRoot, fx, audio, art, h: handlers, overlay: null, unmount: null, sim: undefined, refs: {}, buildKey: '' });
priv.lobby = new Lobby({
  audio: audio as never, fx: fx as never, art: art as never,
  hooks: {
    start: () => { (hud as unknown as { close(r: boolean): void }).close(false); handlers.start(); },
    gm: () => (priv.gm as () => void).call(hud),
    settings: () => (priv.settings as (b: boolean) => void).call(hud, true),
    help: () => (priv.help as () => void).call(hud),
    page: (id) => (priv.page as (id: string) => void).call(hud, id),
  },
});
hud.lobby.setProfile({ name: 'Zora', level: 3 });
hud.lobby.setWallet({ punkte: 70, kristalle: 5 });
const live = () => app.children.filter((c) => c.classList.contains('overlay') && !c.classList.contains('leave'));
const lobbyOverlay = () => live().find((c) => c.classList.contains('lobby'));
const pageOverlay = () => live().find((c) => c.classList.contains('seite'));
const settle = () => clock.tick(4500);
const quiet = () => dom.windowListeners('keydown') === 1;

// the 3D preview of the Blobs page without a browser: a renderer and blobs that only count (src/ui/heldenwahl3d.ts)
const gl3 = { made: 0, renders: 0, disposed: 0, lost: 0, copies: [] as string[], bounces: [] as string[], fail: false };
usePreviewEnv({
  gl() {
    if (gl3.fail) throw new Error('kein WebGL im Test');
    gl3.made++;
    return { domElement: new FakeEl('canvas') as never, setPixelRatio() {}, setSize() {}, setClearColor() {}, render() { gl3.renders++; }, dispose() { gl3.disposed++; }, forceContextLoss() { gl3.lost++; } };
  },
  blob: (id) => ({ group: new THREE.Group(), update() {}, pop() {}, bounce() { gl3.bounces.push(id); }, poke() {}, surge() {}, dispose() {} }),
  copy(_from, to) { gl3.copies.push((to as unknown as FakeEl).dataset.pickGl ?? '?'); return true; },
});

hud.title(); settle();
ok(!!lobbyOverlay() && hud.lobby.isOpen && quiet(), 'HUD: die Lobby steht (eine Tastenbelegung)');
hud.lobby.setProfile({ name: 'Zora', level: 3 });

/** the ways back; each one starts a fresh visit */
const WAYS: [string, (p: FakeEl) => void][] = [
  ['Knopf oben', (p) => p.querySelector('.pg-back')!.click()],
  ['Knopf unten', (p) => p.querySelector('.pg-down')!.click()],
  ['Esc', () => dom.press('Escape')],
  ['Tippen daneben', (p) => p.querySelector('[data-body]')!.click()],
  ['Tippen auf den Rand der Seite', (p) => p.click()],
];
let visit = 0;
for (const id of SEITEN_IDS) {
  const tile = TILES.find((t) => t.id === id)!;
  const [way, go] = WAYS[visit++ % WAYS.length];
  events.length = 0; audio.played.length = 0;
  const from = lobbyOverlay()!;
  from.querySelector(`[data-tile="${id}"]`)!.click();
  const page = pageOverlay();
  ok(!!page && page.dataset.fromLobby === '1' && page.dataset.seite === id && page.classList.contains('overlay') && page.querySelector('h1')!.textContent === tile.name, `${tile.name}: Kachel öffnet ihre Seite über der Lobby (fromLobby)`);
  ok(!hud.lobby.isOpen && from.classList.contains('leave') && from.classList.contains('swap') && !events.includes('pause:true') && hud.blocked, `${tile.name}: die Lobby ist beendet (der 3D-Planet wird dort geparkt), das Spiel dahinter wird nicht angehalten`);
  ok(dom.windowListeners('keydown') === 1 && audio.played.some((p) => p[0] === 'reveal') && audio.played.some((p) => p[0] === 'tap'), `${tile.name}: nur die Seite lauscht auf Tasten, sie klingt mit vorhandenen Klängen (tap, reveal)`);
  ok(page!.querySelectorAll('[data-back]').length === 2 && page!.querySelectorAll('.pg-stage button').length === 0, `${tile.name}: zwei Wege zurück, im Ausblick kein Knopf`);
  clock.tick(400);
  ok(fxCalls.some((c) => c.name === 'trace' && c.args[5] === 'overlay') && fxCalls.some((c) => c.name === 'flare' && c.args[5] === 'overlay'), `${tile.name}: Lichtring und Aufleuchten hängen am Etikett „overlay“ (gehen mit der Seite)`);

  // a tap on a dimmed part only ticks and shakes; a tap on the head does nothing
  const ghostEl = page!.querySelector('[data-ghost]');
  if (ghostEl) {
    const n = audio.played.length;
    ghostEl.click();
    ok(audio.played.length === n + 1 && audio.played[n][0] === 'tap' && audio.played[n][2] === 0.62 && ghostEl.classList.contains('nope') && pageOverlay() === page, `${tile.name}: ein abgeblendeter Teil antwortet nur mit einem dumpfen Ticken und Wackeln, die Seite bleibt`);
  }
  page!.querySelector('h1')!.click(); page!.querySelector('.pg-head')!.click();
  ok(pageOverlay() === page && !lobbyOverlay(), `${tile.name}: ein Tipp auf den Kopf lässt die Seite stehen`);
  dom.press('Escape', new FakeEl('input'));
  dom.press('Enter');
  ok(pageOverlay() === page, `${tile.name}: Esc in einem fremden Feld (KI-Chat) und andere Tasten tun nichts`);

  go(page!);
  const back = lobbyOverlay();
  ok(!!back && back.classList.contains('quick') && hud.lobby.isOpen && !pageOverlay() && page!.classList.contains('leave') && !events.includes('start'), `${tile.name}: Weg zurück „${way}“ bringt die Lobby wieder (kurzer Aufbau), die Seite blendet aus`);
  ok(hud.lobby.planet.id === PLANETS[0].id, `${tile.name}: die Lobby steht wieder auf dem Planeten von vorher`);
  const n2 = audio.played.length;
  go(page!); dom.press('Escape');
  ok(audio.played.length === n2 && live().length === 1 && quiet(), `${tile.name}: ein zweites Zurück auf die schon abtretende Seite tut nichts (kein Doppelklang, nur eine Lobby)`);
  clock.tick(300);
  ok(!app.children.includes(page!), `${tile.name}: die Seite ist nach 260 ms aus dem Baum`);
  settle();
  ok(quiet() && clock.pending === 0, `${tile.name}: danach lauscht nur die Lobby, kein Zeitgeber offen`);
}

// ---------------------------------------------------------------- Blobs for real: click, key and swipe through the three blobs
{
  const stored: string[] = [];
  const ls = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage, keepSet = ls.setItem;
  ls.setItem = (k, v) => { stored.push(`${k}=${v}`); };
  // the stand-in answers every media query with "yes"; here only the mouse matches, so the page moves as usual (no "less movement")
  const g = globalThis as unknown as { matchMedia: (q: string) => { matches: boolean } }, keepMedia = g.matchMedia;
  g.matchMedia = (mq) => ({ matches: !mq.includes('reduced-motion') });
  const made0 = gl3.made, disposed0 = gl3.disposed, lost0 = gl3.lost;
  gl3.copies.length = 0; gl3.bounces.length = 0;
  lobbyOverlay()!.querySelector('[data-tile="blobs"]')!.click();
  const page = pageOverlay()!;
  const q = (sel: string) => page.querySelector(sel)!;
  const shown = () => q('[data-pick]').dataset.hero;
  const dotOn = () => page.querySelectorAll('[data-pick-to]').findIndex((d) => d.classList.contains('on'));
  /** chooser and profile both show blob `id`, and only it */
  const agree = (id: (typeof HERO_IDS)[number]) => {
    const c = heroCard(HEROES[id]), tt = text(q('[data-prof-traits]').innerHTML);
    return shown() === id && q('[data-pick-title]').textContent === c.name && q('[data-pick-role]').textContent === c.role && dotOn() === HERO_IDS.indexOf(id)
      && page.querySelectorAll('[aria-current="true"]').length === 1 && q(`[data-pick-gl="${id}"]`).classList.contains('on') && page.querySelectorAll('.pg-gl.on').length === 1
      && q('[data-pick-body]').children.length === c.eyes && q('[data-pick]').style.getPropertyValue('--h') === c.colour && q('[data-pick]').style.getPropertyValue('--bw') === String(c.width)
      && q('[data-prof-name]').textContent === c.name && q('[data-prof-text]').textContent === c.text && q('[data-prof]').style.getPropertyValue('--h') === c.colour
      && c.stats.every((r) => { const li = q(`[data-prof-stats] [data-stat="${r.key}"]`); return li.querySelector('b')!.textContent === r.text && li.querySelector('i')!.style.getPropertyValue('--k') === r.share.toFixed(3); })
      && tt.includes(`${c.primary.name} ${c.primary.range} ${c.primary.line}`) && tt.includes(`${c.special.name} ${c.special.line} ${c.special.cost}`) && (c.passive ? tt.includes(`Passiv ${c.passive}`) : !tt.includes('Passiv'))
      && (q('[data-pick-tags]').textContent!.includes('gewählt') === (id === 'uma'));
  };
  ok(gl3.made === made0 + 1 && q('[data-pick]').classList.contains('gl') && agree('uma') && gl3.copies.length > 0 && gl3.copies.every((c) => c === 'uma'),
    'Blobs live: startet auf dem gewählten Blob (UMA), ein WebGL-Kontext, nur der gezeigte Blob wird gezeichnet');
  ok(dom.windowListeners('keydown') === 1, 'Blobs live: die Seite lauscht weiter nur einmal auf Tasten (der Rahmen reicht ←/→ an den Wähler)');

  const next = () => q('[data-pick-go="1"]').click(), prev = () => q('[data-pick-go="-1"]').click();
  audio.played.length = 0; fxCalls.length = 0; gl3.copies.length = 0;
  next(); clock.tick(100);
  ok(agree('pip') && audio.played.some((p) => p[0] === 'tap') && audio.played.some((p) => p[0] === 'reveal' && Math.abs(Number(p[2]) - 1.01) < 1e-9)
    && fxCalls.some((c) => c.name === 'burst' && c.args[2] === HEROES.pip.look.skin && c.args[5] === 'overlay') && gl3.bounces.at(-1) === 'pip' && gl3.copies.length > 0 && gl3.copies.every((c) => c === 'pip'),
    'Blobs live: › zeigt PIP – Wähler, Punkt, Profil und Besonderheiten wechseln, Klang wie beim Planetenwechsel, Funken in PIPs Farbe, der 3D-Blob hüpft');
  ok(q('[data-prof]').classList.contains('swap') && q('[data-pick-name]').classList.contains('swap') && q('[data-pick-name]').style.getPropertyValue('--dir') === '1', 'Blobs live: Name und Profil gleiten von der Seite herein, aus der der Blob kommt');
  next();
  ok(agree('bork'), 'Blobs live: › › zeigt BORK mit „10 % weniger Schaden“ als Passiv');
  next();
  ok(agree('uma'), 'Blobs live: › nach BORK geht rundherum zu UMA');
  prev();
  ok(agree('bork') && q('[data-pick-name]').style.getPropertyValue('--dir') === '-1', 'Blobs live: ‹ vor UMA geht rundherum zu BORK');
  dom.press('ArrowRight');
  ok(agree('uma'), 'Blobs live: → zeigt den nächsten Blob');
  dom.press('ArrowLeft'); dom.press('ArrowLeft');
  ok(agree('pip'), 'Blobs live: ← ← zeigt die vorigen Blobs');
  dom.press('ArrowLeft', dom.body, { ctrlKey: true }); dom.press('ArrowRight', new FakeEl('input'));
  ok(agree('pip'), 'Blobs live: Pfeiltasten mit Strg und in einem fremden Feld (KI-Chat) tun nichts');
  page.querySelectorAll('[data-pick-to]')[2].click();
  ok(agree('bork'), 'Blobs live: Punkt 3 springt zu BORK');
  const n = audio.played.filter((p) => p[0] === 'reveal').length, hops = gl3.bounces.length;
  page.querySelectorAll('[data-pick-to]')[2].click();
  ok(agree('bork') && audio.played.filter((p) => p[0] === 'reveal').length === n && gl3.bounces.length === hops + 1, 'Blobs live: derselbe Punkt noch einmal wechselt nichts, der Blob hüpft nur');

  const pic = q('.pg-hero');
  const swipe = (on: FakeEl, dx: number, dy: number) => {
    on.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 7, pointerType: 'touch', clientX: 200, clientY: 100 }));
    on.dispatchEvent(new FakeEvent('pointerup', { pointerId: 7, pointerType: 'touch', clientX: 200 + dx, clientY: 100 + dy }));
  };
  swipe(pic, -120, 6);
  ok(agree('uma'), 'Blobs live: nach links wischen zeigt den nächsten Blob (BORK → UMA)');
  swipe(pic, 120, -4);
  ok(agree('bork'), 'Blobs live: nach rechts wischen zeigt den vorigen Blob (UMA → BORK)');
  swipe(pic, 12, 0); swipe(pic, -24, 160);
  ok(agree('bork'), 'Blobs live: ein kurzes Ziehen oder ein senkrechtes Wischen (Seite scrollen) wechselt nicht');
  const hops2 = gl3.bounces.length;
  swipe(pic, 0, 0);
  ok(agree('bork') && gl3.bounces.length === hops2 + 1, 'Blobs live: ein Tipp auf den Blob lässt ihn hüpfen');
  swipe(q('[data-pick-go="1"]'), -120, 0);
  ok(agree('bork'), 'Blobs live: ein Wisch, der auf einem Pfeil beginnt, ist nur der Klick des Pfeils');
  const nHover = audio.played.length;
  q('[data-pick-go="1"]').dispatchEvent(new FakeEvent('pointerover', { pointerType: 'mouse' }));
  ok(audio.played.length === nHover + 1 && audio.played[nHover][0] === 'tap' && fxCalls.at(-1)!.name === 'flash' && fxCalls.at(-1)!.args[4] === '#b8fff0', 'Blobs live: die Maus über einem Pfeil tickt leise und leuchtet (wie in der Lobby)');
  ok(stored.length === 0 && pageOverlay() === page && !events.includes('start'), 'Blobs live: Durchklicken wählt nichts für den Lauf und startet nichts (gewählt wird nach „Starten“)');

  const renders = gl3.renders;
  dom.press('Escape');
  ok(!!lobbyOverlay() && page.classList.contains('leave') && gl3.disposed === disposed0 + 1 && gl3.lost === lost0 + 1, 'Blobs live: Esc führt zurück, die 3D-Vorschau gibt Renderer und Kontext frei');
  settle();
  ok(gl3.renders === renders && quiet() && clock.pending === 0, 'Blobs live: danach wird nichts mehr gezeichnet, nichts lauscht, kein Zeitgeber offen');

  // without WebGL: the CSS blob, everything else works the same
  gl3.fail = true;
  const warned: string[] = [], keepWarn = console.warn;
  console.warn = (...a: unknown[]) => { warned.push(String(a[0])); };
  lobbyOverlay()!.querySelector('[data-tile="blobs"]')!.click();
  console.warn = keepWarn;
  const p2 = pageOverlay()!;
  ok(warned.length === 1 && !p2.querySelector('[data-pick]')!.classList.contains('gl') && p2.querySelector('[data-pick-body]')!.children.length === 1, 'Blobs ohne WebGL: der CSS-Blob steht (UMA mit einem Auge)');
  p2.querySelector('[data-pick-go="1"]')!.click();
  ok(p2.querySelector('[data-pick]')!.dataset.hero === 'pip' && p2.querySelector('[data-pick-body]')!.children.length === 2 && p2.querySelector('[data-pick-pic]')!.classList.contains('swap')
    && p2.querySelector('[data-prof-name]')!.textContent === 'PIP', 'Blobs ohne WebGL: › zeigt PIP als CSS-Blob (zwei Augen, schmaler), das Profil folgt');
  p2.querySelector('.pg-down')!.click(); settle();
  ok(quiet() && clock.pending === 0 && !!lobbyOverlay(), 'Blobs ohne WebGL: zurück in die Lobby, nichts bleibt offen');
  const lobby = lobbyOverlay()!;
  ok(!lobby.querySelector('[data-go]') && !lobby.querySelector('.lob-route') && !!lobby.querySelector('[data-lob="planet"]'), 'Nach der Blob-Vorschau: die Lobby steht in der Planetenübersicht ohne Stationen');
  lobby.querySelector('.lob-planet')!.click();
  ok(lobby.dataset.view === 'planet' && !!lobby.querySelector('.lob-route') && lobby.querySelectorAll('[data-lob="station"]').length === 7, 'Planet geöffnet: Stationen auf dem Ring erscheinen');
  lobby.querySelector('[data-go]')!.click();
  ok(!!lobby.querySelector('.sw-sheet') && !lobby.querySelector('.hw-sheet') && !events.includes('start'), 'Nach der Blob-Vorschau öffnet Starten zuerst die Stationsauswahl');
  dom.press('Escape');
  ok(!lobby.querySelector('.sw-sheet') && lobbyOverlay() === lobby && quiet() && !events.includes('start'), 'Esc kehrt zur selben Lobby zurück, ohne den Lauf zu starten');
  gl3.fail = false;
  ls.setItem = keepSet;
  g.matchMedia = keepMedia;
}

// the wallet and the name on the pages are the player's own
hud.lobby.setProfile({ name: 'Zora', level: 3 });
// the Sternenshop reads the star wallet (freischalt.punkte) directly
gibSterne(70);
lobbyOverlay()!.querySelector('[data-tile="punkteshop"]')!.click();
ok(text(pageOverlay()!.querySelector('[data-shp-kopf-host]')!.innerHTML ?? '').includes('70') && text(pageOverlay()!.querySelector('[data-shp-kopf-host]')!.innerHTML).includes('Sterne'), 'Sternenshop über das HUD: das Sternenkonto der Lobby (70 Sterne)');
// kaufen im echten Shop: ein Rang kostet 1 Stern
pageOverlay()!.querySelector('[data-shp-kauf="maxHp"]')!.click();
ok(text(pageOverlay()!.querySelector('[data-shp-kopf-host]')!.innerHTML).includes('69') && pageOverlay()!.querySelector('[data-shop="maxHp"]')!.dataset.rang === '1', 'Sternenshop live: Kauf Rang 1 (Maximale HP) kostet 1 Stern (70 → 69), Rang wird 1/10');
pageOverlay()!.querySelector('.pg-back')!.click(); settle();
lobbyOverlay()!.querySelector('[data-tile="skinshop"]')!.click();
ok(text(pageOverlay()!.querySelector('.pg-stage')!.innerHTML ?? '').includes('Dein Stand: 5 Kristalle'), 'Skin-Shop über das HUD: der Stand der Lobby (5 Kristalle)');

// the lobby's own tiles still do what they did; "Starten" from a page is not possible (no such button)
ok(!pageOverlay()!.querySelector('[data-go]') && !pageOverlay()!.querySelector('[data-sw-go]') && !pageOverlay()!.querySelector('[data-hw-go]'), 'auf den Seiten gibt es weder Starten noch Weiter oder Los für einen Lauf');
pageOverlay()!.querySelector('.pg-down')!.click(); settle();
lobbyOverlay()!.querySelector('[data-tile="hilfe"]')!.click();
ok(!!live().find((c) => c.classList.contains('sheet')) && !pageOverlay(), 'Hilfe öffnet weiter ihr Blatt, nicht eine Vorschau-Seite');
live().find((c) => c.classList.contains('sheet'))!.querySelector('[data-x]')!.click(); settle();
ok(!lobbyOverlay()!.querySelector('[data-tile="werkstatt"]') && !lobbyOverlay()!.querySelector('[data-werk]'), 'die Lobby hat keine Werkstatt-Kachel mehr (nur der Game Master kommt hin)');

// a page replaced by something else (not the way back) ends cleanly; the lobby does not come back by itself
lobbyOverlay()!.querySelector('[data-tile="talente"]')!.click();
const pg = pageOverlay()!;
(priv.settings as (b: boolean) => void).call(hud, false);
ok(pg.classList.contains('swap') && pg.classList.contains('leave') && dom.windowListeners('keydown') === 0, 'eine Seite, die ein anderes Blatt verdrängt, wird sauber beendet (keine Tastenbelegung bleibt)');
live().find((c) => c.classList.contains('sheet'))!.querySelector('[data-x]')!.click();
clock.tick(1000);
ok(live().length === 0 && dom.windowListeners('keydown') === 0 && clock.pending === 0, 'am Ende ist nichts offen, nichts lauscht, nichts läuft');

// the page on its own: the way back runs once, however it is asked
{
  let backs = 0;
  const box = new FakeEl('div'); dom.body.appendChild(box);
  const { mountSeite } = await import('../src/ui/lobbyseiten.ts');
  const stop = mountSeite(box, 'erfolge', { audio: audio as never, fx: fx as never, art: art as never, state, back: () => { backs++; } });
  box.querySelector('.pg-back')!.click(); box.querySelector('.pg-down')!.click(); dom.press('Escape');
  ok(backs === 1, 'mountSeite: das Zurück läuft nur einmal, auch bei mehreren Wegen kurz nacheinander');
  box.querySelector('.erf-chip')!.dispatchEvent(new FakeEvent('pointerover', { pointerType: 'mouse' }));
  stop();
  ok(dom.windowListeners('keydown') === 0 && clock.pending === 0, 'mountSeite: stop() räumt Tastenbelegung und Zeitgeber weg');
}

console.log(bad ? `\n${bad} Prüfung(en) nicht bestanden` : '\nSeiten: alles in Ordnung');
process.exit(bad ? 1 : 0);
