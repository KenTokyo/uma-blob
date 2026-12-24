/** Die Heldenwahl und die drei Helden-Blobs ohne Browser (src/ui/heldenwahl.ts, src/ui/heldenwahl3d.ts, src/creatures/blob.ts):
 *  - Inhalte: drei Karten mit Name, Rolle, sieben Werten (Balken am Höchstwert), Angriff, Spezial, Passiv – alles aus src/game/helden.ts
 *  - WahlLogik: Wählen, Tasten (←/→ rundherum, 1–3, Enter, Esc), „Los“ speichert genau einmal, nach dem Ende tut sie nichts mehr
 *  - das Blatt in der Lobby: „Weiter“ öffnet es, Karte antippen wählt, „Los“ speichert und startet, „Zurück“ lässt die Lobby stehen;
 *    ohne WebGL bleiben die CSS-Blobs; keine Tasten-Handler bleiben am Fenster hängen
 *  - die 3D-Blobs: jeder Held läuft, holt aus, stößt, schießt, schirmt – ohne NaN; PIP hat Beinchen und einen Mündungspunkt vorn oben,
 *    BORK ist breiter als PIP; wenige Draw-Calls; ein eigenes Aussehen aus dem GM-Editor bleibt ohne Held (null)
 *  - die Shader gehen durch glslang, wenn es da ist
 * Wie es aussieht, beurteilt der Besitzer am Bildschirm. */
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { FakeEl, installDom } from './minidom.mts';
import { validate, glslangAvailable } from './glsl-pruefen.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const dom = installDom({ fine: true, storage: true });

const { HEROES, HERO_IDS, currentHero, setHero } = await import('../src/game/helden.ts');
const { STAT_DEFS, statRows, heroCard, wahlHtml, WahlLogik, openHeldenwahl } = await import('../src/ui/heldenwahl.ts');
const { usePreviewEnv } = await import('../src/ui/heldenwahl3d.ts');
const { BlobView, playerHero } = await import('../src/creatures/blob.ts');
const { factoryBlob } = await import('../src/game/blobprofile.ts');
type HeroId = (typeof HERO_IDS)[number];

// ---------------------------------------------------------------- contents
ok(HERO_IDS.join() === 'uma,pip,bork', 'drei Helden: UMA, PIP, BORK');
for (const id of HERO_IDS) {
  const h = HEROES[id], c = heroCard(h), rows = statRows(h);
  ok(rows.length === 7 && rows.every((r, i) => r.key === STAT_DEFS[i].key && r.share > 0 && r.share <= 1 && Number.isFinite(r.value)),
    `${h.name}: sieben Werte, jeder mit Balken zwischen 0 und 1`);
  ok(c.name === h.name && c.colour === h.look.skin && c.primary.name === h.primary.name && c.special.name === h.special.name
    && (c.primary.range === 'Nah') === (h.primary.kind === 'melee') && c.special.cost.includes(String(h.special.mana)),
    `${h.name}: Karte zeigt Name, Farbe, Angriff (${c.primary.range}), Spezial mit ${h.special.mana} Mana – aus helden.ts`);
  ok((c.passive !== null) === (h.reduction > 0), `${h.name}: Passiv nur bei Schadensminderung (${c.passive ?? 'keins'})`);
}
for (const d of STAT_DEFS) {
  const top = Math.max(...HERO_IDS.map((id) => statRows(HEROES[id]).find((r) => r.key === d.key)!.share));
  ok(top === 1, `Wert ${d.label}: der Beste der drei hat den vollen Balken`);
}
const html = wahlHtml('pip');
const count = (re: RegExp) => (html.match(re) ?? []).length;
ok(count(/data-hero="/g) === 3 && count(/aria-checked="true"/g) === 1 && /data-hero="pip"[^>]*>/.test(html) && html.includes('mit PIP'),
  'Blatt: drei Karten als Radio-Knöpfe, genau eine gewählt, „Los“ nennt den Helden');
const cardsHtml = (html.match(/<button class="hw-card[\s\S]*?<\/button>/g) ?? []);
ok(cardsHtml.length === 3 && cardsHtml.every((c) => !/<(div|p|ul|li|h\d)\b/.test(c)),'Blatt: in den Karten-Knöpfen stehen nur Inline-Elemente');

// ---------------------------------------------------------------- the logic
{
  const log: string[] = [], saved: string[] = [];
  const l = new WahlLogik('quatsch', { picked: (id) => log.push(`p:${id}`), go: (id) => log.push(`go:${id}`), closed: () => log.push('x'), save: (id) => saved.push(id) });
  ok(l.picked === 'uma', 'Logik: Unbekanntes als Start wird UMA');
  l.key('ArrowLeft');
  ok(l.picked === 'bork', 'Logik: ← von UMA geht rundherum zu BORK');
  l.key('ArrowRight'); l.key('ArrowRight');
  ok(l.picked === 'pip', 'Logik: → → geht über UMA zu PIP');
  l.key('3'); ok(l.picked === 'bork', 'Logik: Taste 3 wählt BORK');
  ok(!l.pick('nippel') && l.picked === 'bork', 'Logik: kein Held, keine Wahl');
  ok(!l.key('x'), 'Logik: fremde Tasten tun nichts');
  l.key('Enter'); l.key('Enter'); l.go(); l.key('1'); l.close();
  ok(saved.join() === 'bork' && log.filter((s) => s.startsWith('go')).length === 1 && !log.includes('x') && l.picked === 'bork' && l.state === 'done',
    'Logik: „Los“ speichert und startet genau einmal, danach tut sie nichts mehr');
  const l2 = new WahlLogik('pip', { picked() {}, go: () => saved.push('FALSCH'), closed: () => log.push('zu') });
  l2.key('Escape'); l2.key('Enter');
  ok(l2.state === 'closed' && log.at(-1) === 'zu' && !saved.includes('FALSCH'), 'Logik: Esc schließt ohne Start, Enter danach startet nichts');
}

// ---------------------------------------------------------------- the sheet in a page (no WebGL: CSS blobs)
{
  const warn = console.warn; console.warn = () => {}; // the expected "kein WebGL" note
  usePreviewEnv({ gl() { throw new Error('kein WebGL im Test'); }, blob() { throw new Error('nie'); }, copy: () => false });
  setHero('pip');
  ok(currentHero() === 'pip', 'Speicher: setHero/currentHero merken die Wahl');
  const audio = { played: [] as string[], play(n: string) { this.played.push(n); } };
  const fx = new Proxy({}, { get: () => () => {} });
  const host = new FakeEl('div'); dom.body.appendChild(host);
  const lobbyPart = new FakeEl('div'); host.appendChild(lobbyPart);
  const went: string[] = []; let closed = 0;
  const keysBefore = dom.windowListeners('keydown');
  const w = openHeldenwahl(host as never, { audio: audio as never, fx: fx as never, go: (_x, _y, id) => went.push(id), closed: () => closed++ });
  const sheet = host.querySelector('.hw-sheet')!;
  ok(!!sheet && w.picked === 'pip' && sheet.querySelector('[data-hero="pip"]')!.getAttribute('aria-checked') === 'true', 'Blatt: öffnet mit dem gemerkten Helden vorgewählt');
  ok(sheet.classList.contains('flat') && lobbyPart.hasAttribute('inert'), 'Blatt: ohne WebGL bleiben die CSS-Blobs; die Lobby dahinter ist stumm');
  ok(dom.windowListeners('keydown') === keysBefore + 1, 'Blatt: hört auf Tasten');
  sheet.querySelector('[data-hero="bork"] .hw-name')!.click();
  ok(w.picked === 'bork' && sheet.querySelector('[data-hero="bork"]')!.classList.contains('on') && !sheet.querySelector('[data-hero="pip"]')!.classList.contains('on')
    && sheet.querySelector('[data-hw-goname]')!.textContent === 'mit BORK', 'Blatt: Antippen einer Karte wählt sie, „Los“ zeigt den Namen');
  dom.press('ArrowRight');
  ok(w.picked === 'uma', 'Blatt: → wechselt (rundherum zu UMA)');
  sheet.querySelector('[data-hw-go]')!.click();
  sheet.querySelector('[data-hw-go]')!.click();
  ok(went.join() === 'uma' && currentHero() === 'uma' && closed === 0, 'Blatt: „Los“ speichert UMA und startet genau einmal');
  ok(dom.windowListeners('keydown') === keysBefore && !lobbyPart.hasAttribute('inert'), 'Blatt: nach „Los“ hängen keine Tasten-Handler mehr, die Lobby ist wieder frei');

  const w2 = openHeldenwahl(host as never, { audio: audio as never, fx: fx as never, go: () => went.push('FALSCH'), closed: () => closed++ });
  ok(host.querySelectorAll('.hw-sheet').length === 1 && w2.picked === 'uma', 'Blatt: ein neues ersetzt das alte, UMA vorgewählt');
  dom.press('2'); dom.press('Escape');
  ok(closed === 1 && !went.includes('FALSCH') && currentHero() === 'uma' && !host.querySelector('.hw-sheet') && dom.windowListeners('keydown') === keysBefore,
    'Blatt: Esc schließt ohne Start und ohne zu speichern, nichts bleibt hängen');
  const { openStartwahl } = await import('../src/ui/startwahl.ts');
  const { PLANETS } = await import('../src/ui/lobbydata.ts');
  const { nimmStart } = await import('../src/game/spielmodi.ts');
  openStartwahl(host as never, {
    planet: PLANETS[0], audio, from: lobbyPart as never, closed: () => closed++,
    weiter: () => openHeldenwahl(host as never, { audio, fx: fx as never, go: () => went.push('FALSCH'), closed: () => closed++ }),
  });
  host.querySelector('[data-sw-go]')!.click();
  ok(!host.querySelector('.sw-sheet') && host.querySelectorAll('[data-hero]').length === 3 && dom.windowListeners('keydown') === keysBefore + 1,
    'Weiter ersetzt die Stationsauswahl durch die drei Helden, nur die Heldenwahl hört auf Tasten');
  host.querySelector('[data-hw-back]')!.click();
  ok(closed === 2 && went.join() === 'uma' && dom.windowListeners('keydown') === keysBefore && !lobbyPart.hasAttribute('inert'),
    'Zurück nach der Stationsauswahl gibt die Lobby ohne Start frei');
  nimmStart();
  usePreviewEnv(null);
  console.warn = warn;
}

// ---------------------------------------------------------------- the 3D blobs
const finite = (n: number) => Number.isFinite(n);
const sizes: Record<string, THREE.Vector3> = {};
for (const hero of [null, ...HERO_IDS] as (HeroId | null)[]) {
  const name = hero ?? 'ohne Held';
  const v = new BlobView(factoryBlob(), hero);
  const f = { id: 1, main: true, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, r: 0.72, hp: 50, max: 100, alive: true, body: null, overlays: [] } as never as { x: number; z: number };
  let nan = '';
  for (let i = 0; i < 420; i++) {
    if (i > 100 && i < 250) f.x += 0.05;
    if (i === 260) v.windup(1);
    if (i === 280) v.lunge(1);
    if (i === 300) { v.shoot(1); v.shield(1); }
    if (i === 330) { v.bounce(-2); v.poke(1, 1, 0, 0.4); v.flash('#ffffff', 1); v.surge(); }
    if (i === 360) v.shield(0);
    v.update(1 / 60, f as never, i > 400, i % 50 < 25 ? { x: 3, z: 2 } : null, 0);
    v.group.updateMatrixWorld(true);
    v.group.traverse((o) => { for (const n of [o.position.x, o.position.y, o.position.z, o.scale.x, o.scale.y, o.scale.z, o.rotation.x, o.rotation.z]) if (!finite(n)) nan = `${o.type} @${i}`; });
  }
  let draws = 0; v.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible && o.layers.mask & 1) draws++; });
  const m = v.muzzle(), c = v.group.position;
  ok(!nan && [m.x, m.y, m.z].every(finite), `${name}: läuft, holt aus, stößt, schießt, schirmt – keine NaN${nan ? ` (${nan})` : ''}`);
  ok(draws <= 16, `${name}: ${draws} Draw-Calls (höchstens 16)`);
  ok(m.y > c.y + 0.3, `${name}: Mündungspunkt über dem Boden (${m.y.toFixed(2)})`);
  const e = v as unknown as { eyes: unknown[]; legs: unknown[] };
  if (hero) ok(e.eyes.length === HEROES[hero].look.eyes, `${name}: ${HEROES[hero].look.eyes} Auge(n)`);
  if (hero === 'pip') ok(e.legs.length >= 2, `PIP: ${e.legs.length} Beinchen`);
  if (hero && hero !== 'pip') ok(e.legs.length === 0, `${name}: ohne Beinchen`);
  if (hero) { const fresh = new BlobView(factoryBlob(), hero); fresh.update(1 / 60, { ...(f as object), x: 0, z: 0 } as never, false, null, 0); fresh.group.updateMatrixWorld(true); sizes[hero] = new THREE.Box3().setFromObject(fresh.group).getSize(new THREE.Vector3()); fresh.dispose(); }
  v.dispose();
}
ok(sizes.bork.x > sizes.pip.x && sizes.pip.y / sizes.pip.x > sizes.bork.y / sizes.bork.x, 'Formen: BORK breiter als PIP, PIP schlanker/höher als BORK');
ok(playerHero(factoryBlob()) === 'uma', 'Spiel: der Werks-Blob trägt den gewählten Helden');
{ const p = factoryBlob(); p.look.skin = '#123456'; ok(playerHero(p) === null, 'Spiel: ein eigenes Aussehen aus dem GM-Editor bleibt ohne Held'); }

if (glslangAvailable()) {
  for (const hero of HERO_IDS) {
    const v = new BlobView(factoryBlob(), hero); v.shield(1);
    const mats = new Set<THREE.ShaderMaterial>(); v.group.traverse((o) => { const mt = (o as THREE.Mesh).material as THREE.ShaderMaterial; if (mt?.isShaderMaterial) mats.add(mt); });
    let i = 0, fail = '';
    for (const mt of mats) { const r = validate(`${hero}${i++}`, mt.vertexShader, mt.fragmentShader); if (!r.ok) fail += r.vertex.log + r.fragment.log; }
    ok(!fail, `${HEROES[hero].name}: ${mats.size} Shader gehen durch glslang${fail ? `\n${fail}` : ''}`);
    v.dispose();
  }
} else console.log('· glslang fehlt: Shader nicht übersetzt');

console.log(bad ? `\n${bad} Prüfung(en) fehlgeschlagen` : '\nHeldenwahl und Helden-Blobs: alles in Ordnung');
process.exit(bad ? 1 : 0);
