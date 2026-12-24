/** The game master's page "Charakter" (Gespräch 1, step 4): the player's blob, built on the phone. Counts from the next run.
 *
 * The way in: lobby → hold the brand → code → game master's area → tile "Charakter" (`Hud.gmCharacter`). "Zurück", Esc and a tap beside the
 * page go back to the area (`fromLobby = 'gm'`, like "Begegnungen"). Players never see it.
 *
 * At the top a turning 3D preview of the blob (its own small three renderer, only while the page is open; everything it made is freed when
 * the page closes). It shows every change at once: colours, gloss, eyes, size, wobble and the start parts. A tap on it makes it wobble.
 * Where WebGL cannot be had (an old phone, the checks in Node) a short line says so and the page works as before.
 * Below, cards that open and close:
 *  1. "Aussehen": body colour (palettes + an own colour), heart colour (+ own), gloss, eyes (1–5), eye size, body size, wobble.
 *  2. "Körperteile": the parts the blob starts with and their level (Tackle always, 1–3; the others off or 1–3).
 *  3. "Mutationen": the level-up values it starts with (0–5 each) and the workshop's mutations that also work on the blob (on/off).
 *  4. "Werte": life, damage bonus, attack speed, walking speed, crit, defence – and "So startet dein Blob": the real numbers of a fresh run
 *     (a headless `Sim` built with this profile), next to the factory's.
 *  5. "Fähigkeiten": Heilen / Teilen on/off, their waits, how much Heilen gives back, how long Teilen lasts.
 * Store: "Werkseinstellung" / "geändert", back to the factory (asks first), export / import as text (always through `sanitizeBlob`).
 *
 * Controls (Gespräch 1, „Regler und Auswahllisten“, the shared parts of src/ui/gmregler.ts): every number is a REGLER (rail + number field
 * + plus/minus, factory mark, double tap = factory; key = the field, e.g. `look.size`, `stat.krit`, `ab.healCd`, `perk.leben`) – limits,
 * steps and factory values from `LOOK_FIELDS` / `STAT_FIELDS` / `ABILITY_FIELDS` / `PERK_MAX`. While dragging or holding, every step is saved
 * and the 3D preview follows at once; the page is built again on letting go. What picks exactly one is a LIST: body colour (`body`), heart
 * colour (`heart`) – an own colour beside it – and each part's start level (`part|<id>`). On/off stays a switch (mutations, Heilen/Teilen).
 * Every change goes through `updateBlob` (= `sanitizeBlob`), so what is stored is always valid. Look: gmbegegnungen.css (the shared glass
 * cards, switches) + gmregler.css + src/ui/gmcharakter.css.
 * Checked by tools/blobprofile-check.mts. */
import * as THREE from 'three';
import type { Portraits } from './icons.ts';
import { ICON } from './icons.ts';
import { chevron } from './lobbyicons.ts';
import { MUTATION_SLOT_NAMES, PARTS, PERKS, type PartId, type PerkId } from '../game/data.ts';
import {
  ABILITY_FIELDS, BLOB_MOD_IDS, BODY_PALETTES, HEART_COLOURS, LOOK_FIELDS, PART_IDS, PART_MAX, PERK_IDS, PERK_MAX, STAT_FIELDS,
  blobModInfo, currentBlob, deepFor, exportBlob, factoryBlob, importBlob, isFactoryBlob, lookSize, onBlob, resetBlob, sameBlob, startParts,
  updateBlob, type BlobModId, type BlobProfile, type FieldDef,
} from '../game/blobprofile.ts';
import { Sim, type Fighter } from '../game/sim.ts';
import { BlobView } from '../creatures/blob.ts';
import { SHARED } from '../gfx/shared.ts';
import { centre, consoleLine, frame, nope, type GmDeps } from './gm.ts';
import { auswahl, auswahlSteuerung, regler, reglerSteuerung, reglerText, type AuswahlEintrag, type ReglerWert } from './gmregler.ts';
import './gmbegegnungen.css';
import './gmcharakter.css';

export interface GmCharDeps extends GmDeps {
  /** the part pictures (the HUD's portraits); without them a coloured dot stands in */
  art?: Pick<Portraits, 'part'>;
}
type Tone = '' | 'good' | 'bad' | 'warn';
type Section = 'look' | 'parts' | 'mods' | 'stats' | 'abil';

const GREEN = '#6affa0';
const MINT = '#7affd8';
/** the cards open on the last visit (kept while the browser tab lives) */
let lastOpen: Section[] = ['look'];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const de = (n: number, digits = 2) => n.toLocaleString('de-DE', { maximumFractionDigits: digits });
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** what the perks do when the blob starts with them (one level = one pick at a level-up) */
const PERK_START: Record<PerkId, string> = {
  leben: 'Je Stufe +35 Leben.', kraft: 'Je Stufe +2 Schaden für alle Teile.', krit: 'Je Stufe +10 % Krit-Chance.', tempo: 'Je Stufe +15 % Angriffstempo.',
};

// ---------------------------------------------------------------- the numbers the page can step: `look.*`, `stat.*`, `ab.*`, `perk.*`
const perkField = (p: PerkId): FieldDef => ({ label: PERKS[p].name, min: 0, max: PERK_MAX, step: 1, def: 0, digits: 0, why: PERK_START[p] });
function fieldOf(key: string): FieldDef | null {
  const [g, k] = key.split('.');
  if (g === 'look' && k in LOOK_FIELDS) return LOOK_FIELDS[k as keyof typeof LOOK_FIELDS];
  if (g === 'stat' && k in STAT_FIELDS) return STAT_FIELDS[k as keyof typeof STAT_FIELDS];
  if (g === 'ab' && k in ABILITY_FIELDS) return ABILITY_FIELDS[k as keyof typeof ABILITY_FIELDS];
  if (g === 'perk' && (PERK_IDS as string[]).includes(k)) return perkField(k as PerkId);
  return null;
}
function valueOf(p: BlobProfile, key: string): number | null {
  const [g, k] = key.split('.');
  const box = (g === 'look' ? p.look : g === 'stat' ? p.stats : g === 'ab' ? p.abilities : g === 'perk' ? p.perks : null) as Record<string, unknown> | null;
  const v = box?.[k];
  return typeof v === 'number' ? v : null;
}
function setValue(p: BlobProfile, key: string, v: number) {
  const [g, k] = key.split('.');
  const box = (g === 'look' ? p.look : g === 'stat' ? p.stats : g === 'ab' ? p.abilities : g === 'perk' ? p.perks : null) as Record<string, unknown> | null;
  if (box && typeof box[k] === 'number') box[k] = v;
}
/** how a regler shows a value (limits, step and factory value come from the field): ×, %, s, a word for special values */
const SHOW: Record<string, Partial<ReglerWert>> = {
  'look.gloss': { vor: '×' }, 'look.eyeSize': { vor: '×' }, 'look.size': { vor: '×' }, 'look.wobble': { vor: '×' },
  'stat.atk': { vor: '×' }, 'stat.move': { vor: '×' },
  'stat.dmg': { wort: (v) => (v > 0 ? 'stärker' : v < 0 ? 'schwächer' : '') },
  'stat.krit': { vor: '+', mal: 100, einheit: '%' },
  'stat.def': { vor: '+' },
  'ab.healAmount': { einheit: 'Leben' }, 'ab.healCd': { einheit: 's' }, 'ab.splitCd': { einheit: 's' }, 'ab.splitTime': { einheit: 's' },
};
/** an ability's numbers are locked while it is off */
const lockedIn = (p: BlobProfile, key: string) => key.startsWith('ab.split') && !p.abilities.split;
/** the regler value of a number now (null: not one of ours) */
function wertOf(p: BlobProfile, key: string): ReglerWert | null {
  const f = fieldOf(key), v = valueOf(p, key);
  if (!f || v === null) return null;
  const perk = key.startsWith('perk.') ? { wort: (x: number) => (x <= 0 ? 'keine' : '') } : {};
  return { v, lo: f.min, hi: f.max, s: f.step, werk: f.def, aus: lockedIn(p, key), ...perk, ...SHOW[key] };
}

// ---------------------------------------------------------------- the 3D preview
interface Preview { show(p: BlobProfile): void; poke(): void; stop(): void }
/** A small renderer of its own on `host`: the blob turns slowly. null when WebGL cannot be had (nothing is left behind then). */
function makePreview(host: HTMLElement, first: BlobProfile): Preview | null {
  let renderer: THREE.WebGLRenderer;
  const canvas = document.createElement('canvas');
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch { return null; }
  canvas.className = 'gc-canvas';
  renderer.setClearColor(0x000000, 0);
  host.appendChild(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  // a soft shadow under it
  const groundGeo = new THREE.CircleGeometry(1, 40);
  const groundMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; void main() { float r = length(vUv); gl_FragColor = vec4(0.08, 0.0, 0.14, smoothstep(1.0, 0.2, r) * 0.55); }',
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.01;
  scene.add(ground);

  const fake = { id: 1, main: true, x: 0, z: 0, yaw: 0, r: 0.72, hp: 1, max: 1, alive: true, body: null, overlays: [] } as unknown as Fighter;
  let view: BlobView | null = null, partsKey = '', flying = false, k = 1;
  let t = 0, last = 0, raf = 0, alive = true, w = 0, h = 0;

  const fit = () => {
    const r = host.getBoundingClientRect?.();
    const nw = Math.max(1, Math.round(r?.width || host.clientWidth || 300)), nh = Math.max(1, Math.round(r?.height || host.clientHeight || 260));
    if (nw === w && nh === h) return;
    w = nw; h = nh;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const aim = () => {
    // a bigger blob (or one that hovers on its wings) moves the camera back a little
    const d = 6.4 * Math.max(1, k) + (flying ? 0.8 : 0);
    camera.position.set(0, 1.7 * Math.max(1, k), d);
    camera.lookAt(0, 0.85 * k + (flying ? 0.35 : 0), 0);
    ground.scale.setScalar(1.25 * k);
  };
  const show = (p: BlobProfile) => {
    const key = startParts(p).map(([id, l]) => `${id}${l}`).join();
    k = lookSize(p);
    flying = p.parts.fluegel > 0;
    if (!view || key !== partsKey) {
      // a part that goes away cannot be taken off a living blob: a new one grows
      const turn = view?.group.rotation.y ?? 0;
      if (view) { scene.remove(view.group); view.dispose(); }
      view = new BlobView(p);
      view.group.rotation.y = turn;
      view.setParts(new Map(startParts(p)));
      view.pop(0.6);
      scene.add(view.group);
      partsKey = key;
    } else view.setLook(p);
    aim();
  };
  const step = (now: number) => {
    raf = 0;
    if (!alive || !view) return;
    const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60;
    last = now;
    t += dt;
    fit();
    // the world's clock is borrowed for this picture only (the game's own time stays as it was)
    const keep = SHARED.uTime.value;
    SHARED.uTime.value = t;
    view.update(dt, fake, flying, null, 0);
    view.group.rotation.y += dt * 0.55;
    renderer.render(scene, camera);
    SHARED.uTime.value = keep;
    raf = requestAnimationFrame(step);
  };
  show(first);
  raf = requestAnimationFrame(step);
  const onResize = () => { w = h = 0; };
  window.addEventListener('resize', onResize);
  return {
    show,
    poke() {
      if (!view) return;
      const a = Math.random() * Math.PI * 2;
      view.poke(Math.sin(a), 0.4, Math.cos(a), 0.35);
      view.bounce(3);
      view.surge();
    },
    stop() {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      if (view) { scene.remove(view.group); view.dispose(); view = null; }
      groundGeo.dispose(); groundMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

// ---------------------------------------------------------------- the page
export function mountGmCharakter(root: HTMLElement, d: GmCharDeps): () => void {
  const { audio, fx } = d;
  const ui = { open: new Set<Section>(lastOpen), confirm: null as string | null, io: '' };

  // ------------------------------------------------------------ markup
  const chev = `<span class="gb-chev" aria-hidden="true">${chevron('right')}</span>`;
  /** one number as a regler (src/ui/gmregler.ts, key = the field) with its line in everyday German; a changed one names the factory value */
  const numRow = (key: string, p: BlobProfile) => {
    const f = fieldOf(key)!, w = wertOf(p, key)!;
    const changed = w.v !== f.def;
    return regler(key, w, { label: esc(f.label), sub: `${esc(f.why)}${changed ? ` <em>Werk: ${esc(reglerText(w, f.def))}</em>` : ''}`, cls: 'gc-rg' });
  };
  /** a list that picks exactly one (key `<what>` or `part|<id>`) */
  const pick = (key: string, now: string, entries: AuswahlEintrag[], label: string) => auswahl(key, now, entries, { label });
  const sw = (on: boolean, act: string, v: string, label: string, sub = '', colour = '') =>
    `<button type="button" class="gb-switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-act="${act}" data-v="${esc(v)}"${colour ? ` style="--m:${colour}"` : ''}><i aria-hidden="true"></i><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
  const ask = (key: string, question: string, yes: string) => ui.confirm === key
    ? `<div class="gb-ask" role="alertdialog" aria-label="${esc(question)}"><p>${question}</p><div class="gb-row"><button type="button" class="gb-btn gb-danger" data-act="yes" data-v="${esc(key)}">${yes}</button><button type="button" class="gb-btn" data-act="no">Nein, behalten</button></div></div>` : '';
  const card = (id: Section, icon: string, title: string, sub: string, colour: string, inner: () => string) => {
    const open = ui.open.has(id);
    const head = `<button type="button" class="gb-head" data-act="toggle" data-v="${id}" aria-expanded="${open}"><span class="gb-badge" aria-hidden="true">${icon}</span><span class="gb-htxt"><b>${title}</b><small>${sub}</small></span>${chev}</button>`;
    return `<article class="gb-card gc-card${open ? ' open' : ''}" style="--c:${colour}" data-card="${id}">${head}${open ? `<div class="gb-in">${inner()}</div>` : ''}</article>`;
  };
  const partPic = (id: PartId) => {
    const url = d.art?.part?.[id];
    return url ? `<img class="gc-pic" src="${esc(url)}" alt="" style="--c:${PARTS[id].colour}">` : `<i class="gc-pic gc-nopic" style="--c:${PARTS[id].colour}" aria-hidden="true"></i>`;
  };
  /** a little round picture of a body colour: the skin over its shade */
  const blobDot = (skin: string, deep: string) => `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${deep}"/><circle cx="10.5" cy="10" r="8" fill="${skin}"/><circle cx="8" cy="7.5" r="2.2" fill="#fff" opacity="0.8"/></svg>`;
  const hex = (c: string) => c.toUpperCase();
  /** an own colour beside the list: the browser's picker */
  const ownColour = (what: 'skin' | 'heart', c: string, on: boolean, label: string) =>
    `<label class="gc-own${on ? ' sel' : ''}" style="--a:${c}"><input type="color" data-color="${what}" value="${c}" aria-label="${label}"><i aria-hidden="true"></i><span>Eigene</span></label>`;

  const lookHtml = (p: BlobProfile) => {
    const l = p.look;
    const bodyOn = BODY_PALETTES.findIndex((b) => b.skin === l.skin && b.deep === l.deep);
    const heartOn = HEART_COLOURS.findIndex((c) => c.c === l.heart);
    const bodies: AuswahlEintrag[] = BODY_PALETTES.map((b, i) => ({ v: String(i), name: b.name, text: `${i === 0 ? 'Werk · ' : ''}Haut ${hex(b.skin)}, Schatten ${hex(b.deep)}`, symbol: blobDot(b.skin, b.deep), farbe: b.skin }));
    if (bodyOn < 0) bodies.push({ v: 'own', name: 'Eigene Farbe', text: `Haut ${hex(l.skin)}, Schatten passend dazu`, symbol: blobDot(l.skin, l.deep), farbe: l.skin });
    const hearts: AuswahlEintrag[] = HEART_COLOURS.map((c, i) => ({ v: String(i), name: c.name, text: `${i === 0 ? 'Werk · ' : ''}Herz und Leuchten ${hex(c.c)}`, farbe: c.c }));
    if (heartOn < 0) hearts.push({ v: 'own', name: 'Eigene Farbe', text: `Herz und Leuchten ${hex(l.heart)}`, farbe: l.heart });
    return `<h5 class="gc-h">Körperfarbe</h5>
      <div class="gc-pick">${pick('body', bodyOn < 0 ? 'own' : String(bodyOn), bodies, 'Körperfarbe')}${ownColour('skin', l.skin, bodyOn < 0, 'Eigene Körperfarbe')}</div>
      <h5 class="gc-h">Herz und Leuchten</h5>
      <div class="gc-pick">${pick('heart', heartOn < 0 ? 'own' : String(heartOn), hearts, 'Herzfarbe')}${ownColour('heart', l.heart, heartOn < 0, 'Eigene Herzfarbe')}</div>
      <div class="gc-nums">${(Object.keys(LOOK_FIELDS) as (keyof typeof LOOK_FIELDS)[]).map((k) => numRow(`look.${k}`, p)).join('')}</div>`;
  };

  /** a level in a part's list: its number in a dot of the part's colour */
  const lvDot = (v: number) => `<svg viewBox="0 0 24 24"><text x="12" y="17.5" text-anchor="middle" font-size="17" font-weight="700" fill="#fff">${v}</text></svg>`;
  const partsHtml = (p: BlobProfile) => `<p class="gb-hint">Damit beginnt jeder Lauf. Beim Level-up kommen neue Teile dazu oder werden stärker (höchstens Stufe ${PART_MAX}).</p>
    <div class="gc-parts">${PART_IDS.map((id) => {
      const lv = p.parts[id], def = PARTS[id];
      const lvls = id === 'tackle' ? [1, 2, 3] : [0, 1, 2, 3];
      const now = lv === 0 ? 'Fehlt am Start.' : lv === 1 ? def.intro : `${def.intro} Stufe ${lv}: ${def.up.slice(0, lv - 1).join(' · ')}`;
      const entries: AuswahlEintrag[] = lvls.map((v) => v === 0
        ? { v: '0', name: 'Aus', text: 'Fehlt am Start – kommt vielleicht beim Level-up.', farbe: '#7a6a8a' }
        : { v: String(v), name: `Stufe ${v}`, text: esc(v === 1 ? def.intro : def.up[v - 2] ?? ''), symbol: lvDot(v), farbe: def.colour });
      const platz = def.slot ? MUTATION_SLOT_NAMES[def.slot] : 'Primärangriff';
      return `<div class="gc-part${lv ? ' on' : ''}" style="--c:${def.colour}">${partPic(id)}<div class="gc-ptxt"><b>${def.name} <small>${platz}</small></b><small>${esc(now)}${def.wert && lv > 0 ? ` · ${esc(def.wert(lv))}` : ''}</small></div>
        ${pick(`part|${id}`, String(lv), entries, `${def.name}: Stufe`)}</div>`;
    }).join('')}</div>`;

  const modsHtml = (p: BlobProfile) => `<h5 class="gc-h">Startwerte vom Level-up</h5><p class="gb-hint">Zählen wie beim Level-up gewählt (höchstens ${PERK_MAX} je Wert).</p>
    <div class="gc-nums">${PERK_IDS.map((k) => numRow(`perk.${k}`, p)).join('')}</div>
    <h5 class="gc-h">Mutationen</h5><p class="gb-hint">Aus der Alien-Werkstatt – nur die, die auch an deinem Blob wirken. Sichtbar ist davon nur Riesenwuchs (größer).</p>
    <div class="gc-mods">${BLOB_MOD_IDS.map((id) => { const m = blobModInfo(id); return sw(p.mods.includes(id), 'mod', id, m.name, m.text, m.colour); }).join('')}</div>`;

  /** "So startet dein Blob": a fresh run with this profile, without a picture, next to the factory's */
  const startOf = (p: BlobProfile) => {
    try {
      // Runde 3: blows per second of the chosen hero's primary (its interval ÷ attack tempo), not the old Tackle's wait
      const sim = new Sim(1, { blob: p }), s = sim.stats();
      return { leben: s.leben, schaden: s.schaden, schlag: 1 / Math.max(0.05, sim.cooldownOf('tackle')), vert: s.vert, krit: s.krit, bew: s.bew };
    } catch { return null; }
  };
  let factoryStart: ReturnType<typeof startOf> | undefined;
  const statsHtml = (p: BlobProfile) => {
    const now = startOf(p);
    factoryStart ??= startOf(factoryBlob());
    const f = factoryStart;
    const row = (icon: string, label: string, v: number, w: number, txt: (n: number) => string) =>
      `<div class="gc-sum-i${Math.abs(v - w) > 1e-6 ? (v > w ? ' up' : ' down') : ''}">${icon}<span><small>${label}</small><b>${txt(v)}</b>${Math.abs(v - w) > 1e-6 ? `<em>Werk ${txt(w)}</em>` : ''}</span></div>`;
    const sum = now && f ? `<div class="gc-sum" aria-label="So startet dein Blob">
        ${row(ICON.heart(), 'Leben', now.leben, f.leben, (n) => String(Math.round(n)))}
        ${row(ICON.sword(), 'Schaden', now.schaden, f.schaden, (n) => de(n, 1))}
        ${row(ICON.haste(), 'Schläge/s', now.schlag, f.schlag, (n) => de(n, 2))}
        ${row(ICON.shield(), 'Verteidigung', now.vert, f.vert, (n) => String(Math.round(n)))}
        ${row(ICON.crit(), 'Krit', now.krit, f.krit, (n) => `${Math.round(n * 100)} %`)}
        ${row(ICON.boot(), 'Lauftempo', now.bew, f.bew, (n) => de(n, 2))}
      </div>` : '';
    return `<h5 class="gc-h">So startet dein Blob</h5>${sum}<p class="gb-hint">Mit allem zusammen: Werte, Teile, Startwerte vom Level-up und Mutationen.</p>
      <div class="gc-nums">${(Object.keys(STAT_FIELDS) as (keyof typeof STAT_FIELDS)[]).map((k) => numRow(`stat.${k}`, p)).join('')}</div>`;
  };

  const abilHtml = (p: BlobProfile) => {
    const a = p.abilities;
    return `<div class="gc-abil"><div><b>Heilung</b> – immer da, für jeden Helden: füllt Leben auf und stillt Gift und Blutung.</div>
        <div class="gc-nums">${numRow('ab.healAmount', p)}${numRow('ab.healCd', p)}</div></div>
      <div class="gc-abil">${sw(a.split, 'ab', 'split', 'Teilen', a.split ? 'An: der Knopf „Teilung“ macht drei kleine Blobs, die zugleich jagen.' : 'Aus: im Lauf gibt es keinen Teil-Knopf.')}
        <div class="gc-nums">${numRow('ab.splitCd', p)}${numRow('ab.splitTime', p)}</div></div>`;
  };

  const toolsHtml = () => {
    const fac = isFactoryBlob();
    return `<h3>Speichern und teilen</h3>
      <p class="gb-state${fac ? '' : ' changed'}" data-state><i aria-hidden="true"></i>${fac ? 'Werkseinstellung' : 'Geändert – gilt ab dem nächsten Lauf'}</p>
      <p class="gb-hint">Jede Änderung ist sofort gespeichert (nur in diesem Browser) und wird dabei geprüft: Unbekanntes fällt weg, Zahlen bleiben in ihren Grenzen.</p>
      <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset"${fac ? ' disabled' : ''}>Zurücksetzen auf Werk</button>
      ${ask('reset', 'Deinen Blob ganz auf die Werkseinstellung zurücksetzen (Aussehen, Teile, Mutationen, Werte, Fähigkeiten)?', 'Ja, zurücksetzen')}
      <h4>Als Text</h4>
      <div class="gb-row gb-tools-row"><button type="button" class="gb-btn" data-act="export">Text zeigen</button><button type="button" class="gb-btn" data-act="copy">Kopieren</button><button type="button" class="gb-btn" data-act="import">Text übernehmen</button></div>
      <textarea class="gb-io" data-io rows="6" spellcheck="false" autocomplete="off" aria-label="Blob als Text" placeholder="Hier erscheint der Text – oder füge einen ein und tippe „Text übernehmen“.">${esc(ui.io)}</textarea>`;
  };

  const back = (cls: string) => `<button class="${cls}" type="button" data-back aria-label="Zurück zum Game Master"><span class="gm-back-ico">${chevron('left')}</span><span class="gm-back-txt">Zurück zum Game Master</span><kbd class="gm-key" aria-hidden="true">Esc</kbd></button>`;
  root.innerHTML = `<div class="gm-bg" aria-hidden="true"></div>
    <div class="gm-body gb-body" data-body role="main" aria-labelledby="gc-title">
      <div class="gm-top">${back('gm-back')}</div>
      <div class="gm-col gb-col gc-col first">
        <section class="gm-card">
          ${consoleLine('Game Master · Charakter')}
          <header class="gm-head">
            <span class="gm-symbol" aria-hidden="true">${ICON.heart()}</span>
            <div class="gm-title"><h1 id="gc-title">Charakter</h1><p>Baue deinen Blob: Aussehen, Teile, Mutationen, Werte und Fähigkeiten. Gilt ab dem nächsten Lauf.</p></div>
          </header>
        </section>
        <div class="gc-layout">
          <section class="gb-card gc-hero" aria-label="Vorschau">
            <div class="gc-stage" data-stage role="button" tabindex="0" aria-label="Vorschau deines Blobs – antippen zum Wackeln"></div>
            <p class="gc-cap" data-cap>Dreht sich und zeigt jede Änderung sofort. Antippen zum Wackeln.</p>
          </section>
          <div class="gb-pane gc-pane" data-pane></div>
        </div>
        <section class="gb-card gb-store" data-tools aria-label="Speichern und teilen"></section>
        ${back('gm-down')}
      </div>
    </div>
    <p class="gb-toast" role="status" aria-live="polite" data-toast></p>`;
  const f = frame(root, d);
  const pane = root.querySelector<HTMLElement>('[data-pane]')!;
  const tools = root.querySelector<HTMLElement>('[data-tools]')!;
  const toast = root.querySelector<HTMLElement>('[data-toast]')!;
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  let stopped = false, own = false, toastN = 0;

  let preview: Preview | null = null;
  try { preview = makePreview(stage, currentBlob()); } catch { preview = null; }
  if (!preview) {
    stage.classList.add('gc-nogl');
    root.querySelector<HTMLElement>('[data-cap]')!.textContent = 'Die 3D-Vorschau geht auf diesem Gerät nicht (kein WebGL). Alles andere funktioniert, im Lauf siehst du deinen Blob.';
  }

  const say = (text: string, tone: Tone = '') => {
    toast.textContent = text; toast.dataset.tone = tone; toast.classList.add('show');
    const n = ++toastN;
    f.later(2600, () => { if (n === toastN) toast.classList.remove('show'); });
  };
  const refuse = (text: string, el: Element) => { nope(el); audio.play('crack', 0.4, 0.7); say(text, 'bad'); };

  const render = () => {
    const p = currentBlob();
    pane.innerHTML = card('look', ICON.heart(), 'Aussehen', 'Farbe, Glanz, Augen, Größe, Wackeln', '#ff9ac0', () => lookHtml(p))
      + card('parts', ICON.tackle(), 'Körperteile', `${startParts(p).map(([id, l]) => `${PARTS[id].name} ${l}`).join(' · ')}`, '#ffb21e', () => partsHtml(p))
      + card('mods', ICON.dna(), 'Mutationen', `${PERK_IDS.reduce((n, k) => n + p.perks[k], 0)} Startwerte · ${p.mods.length} Mutationen`, '#c89aff', () => modsHtml(p))
      + card('stats', ICON.kraft(), 'Werte', 'Leben, Schaden, Tempo, Krit, Verteidigung', '#ffd35a', () => statsHtml(p))
      + card('abil', ICON.heal(), 'Fähigkeiten', `Heilen ${p.abilities.healAmount} Leben alle ${p.abilities.healCd} s · Teilen ${p.abilities.split ? `alle ${p.abilities.splitCd} s` : 'aus'}`, GREEN, () => abilHtml(p));
    tools.innerHTML = toolsHtml();
  };
  /** change a copy, clean and save it, show it in the preview; false when nothing changed */
  const commit = (fn: (dr: BlobProfile) => void, draw = true): boolean => {
    const before = currentBlob();
    own = true;
    const after = updateBlob(fn);
    own = false;
    if (sameBlob(before, after)) return false;
    preview?.show(after);
    if (draw) render();
    return true;
  };

  // ------------------------------------------------------------ the numbers: regler (src/ui/gmregler.ts), key = the field (`look.size`, `ab.healCd` …)
  // while a finger drags or holds, every step is saved at once and the 3D preview follows (as the held steppers did); the page is built
  // again only when the use is over (let go, Enter, a key, the double tap): then the summary, the heads and "Werk: …" follow
  const rg = reglerSteuerung(root, {
    wert: (key) => wertOf(currentBlob(), key),
    setze: (key, v) => (stopped || f.leaving ? false : commit((dr) => setValue(dr, key, v), false)),
    fertig: () => { if (!stopped) render(); },
    hinweis: (text, _el, ton) => say(text, ton === 'gut' ? 'good' : 'warn'),
  }, { audio });
  // ------------------------------------------------------------ the lists: `body`, `heart`, `part|<id>`
  const al = auswahlSteuerung(root, {
    waehle(key, v, el) {
      if (stopped || f.leaving) return;
      if (key === 'body' || key === 'heart') { if (v !== 'own') pickColour(key, Number(v), el); return; }
      const [a, id] = key.split('|');
      if (a === 'part') setPart(id as PartId, Number(v), el);
    },
  }, { audio });
  /** regler and lists handle their own taps and keys */
  const ownCtl = (t: Element) => !!t.closest?.('[data-rg], [data-al], [data-al-lage]');

  // ------------------------------------------------------------ taps
  const flashAt = (el: Element, colour = GREEN) => { const [x, y] = centre(el); fx.burst(x, y, colour, 14, 240); };
  const onClick = (ev: Event) => {
    const t0 = ev.target as Element;
    if (f.besideClick(t0)) return;
    const backBtn = t0.closest?.('[data-back]');
    if (backBtn) { f.leave(backBtn); return; }
    if (f.leaving || stopped) return;
    if (t0.closest?.('[data-stage]')) { audio.play('pop', 0.5, 1 + Math.random() * 0.2); preview?.poke(); return; }
    if (ownCtl(t0)) return;
    const b = t0.closest?.<HTMLElement>('[data-act]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    act(b);
  };

  /** a body or heart colour from the list (index into its palette) */
  const pickColour = (what: 'body' | 'heart', i: number, el: Element) => {
    if (what === 'body') {
      const pal = BODY_PALETTES[i];
      if (!pal) return;
      audio.play('pick', 0.6, 1.1);
      if (commit((dr) => { dr.look.skin = pal.skin; dr.look.deep = pal.deep; })) flashAt(el, pal.skin);
      return;
    }
    const c = HEART_COLOURS[i];
    if (!c) return;
    audio.play('pick', 0.6, 1.2);
    if (commit((dr) => { dr.look.heart = c.c; })) { flashAt(el, c.c); preview?.poke(); }
  };
  /** a part's start level from its list (the Tackle never goes below 1: `sanitizeBlob`) */
  const setPart = (id: PartId, lv: number, el: Element) => {
    if (!(PART_IDS as string[]).includes(id) || !Number.isFinite(lv)) return;
    audio.play(lv > (currentBlob().parts[id] ?? 0) ? 'grow' : 'tap', 0.55, 1.1);
    // Auftrag 004: one mutation per slot – a new part in the same slot takes the old one off
    if (commit((dr) => {
      if (lv > 0) { const slot = PARTS[id].slot; if (slot) for (const q of PART_IDS) if (q !== id && PARTS[q].slot === slot) dr.parts[q] = 0; }
      dr.parts[id] = lv;
    })) flashAt(el, PARTS[id].colour);
  };

  const act = (b: HTMLElement) => {
    const a = b.dataset.act!, v = b.dataset.v ?? '';
    switch (a) {
      case 'toggle': {
        const s = v as Section;
        audio.play('tap', 0.6, ui.open.has(s) ? 0.9 : 1.1);
        if (ui.open.has(s)) ui.open.delete(s); else ui.open.add(s);
        lastOpen = [...ui.open];
        ui.confirm = null;
        render();
        return;
      }
      case 'mod': {
        const id = v as BlobModId;
        if (!(BLOB_MOD_IDS as string[]).includes(id)) return;
        const on = currentBlob().mods.includes(id);
        audio.play('tap', 0.7, on ? 0.9 : 1.15);
        if (commit((dr) => { dr.mods = on ? dr.mods.filter((m) => m !== id) : [...dr.mods, id]; }) && !on) flashAt(b, blobModInfo(id).colour);
        return;
      }
      case 'ab': {
        if (v !== 'split') return;
        const on = currentBlob().abilities.split;
        audio.play(on ? 'tap' : v, 0.6, on ? 0.9 : 1.1);
        commit((dr) => { dr.abilities.split = !on; });
        return;
      }
      case 'ask':
        audio.play('tap', 0.7, 0.9);
        ui.confirm = ui.confirm === v ? null : v;
        render();
        return;
      case 'no':
        audio.play('tap', 0.6, 0.9);
        ui.confirm = null;
        render();
        return;
      case 'yes':
        if (v !== 'reset') return;
        ui.confirm = null;
        audio.play('reveal', 0.5, 0.9);
        { const [x, y] = centre(b); fx.flash(x, y, 120, 50, MINT, 0.8, 0.5); }
        own = true; resetBlob(); own = false;
        preview?.show(currentBlob());
        say('Zurück auf der Werkseinstellung.', 'good');
        render();
        return;
      case 'export':
        audio.play('tap', 0.7);
        ui.io = exportBlob();
        render();
        say('Der Text steht im Feld – kopieren und aufheben oder weitergeben.', 'good');
        return;
      case 'copy': {
        audio.play('tap', 0.7);
        ui.io = exportBlob();
        render();
        const clip = (globalThis.navigator as Navigator | undefined)?.clipboard;
        if (!clip?.writeText) { say('Kopieren geht hier nicht – der Text steht im Feld zum Markieren.', 'warn'); return; }
        clip.writeText(ui.io).then(() => { if (!stopped) say('Kopiert.', 'good'); }, () => { if (!stopped) say('Kopieren ging nicht – der Text steht im Feld zum Markieren.', 'warn'); });
        return;
      }
      case 'import': return doImport(b);
    }
  };

  const doImport = (b: Element) => {
    const area = tools.querySelector<HTMLTextAreaElement>('[data-io]');
    const text = ui.io.trim();
    if (!text) { refuse('Erst einen Text ins Feld einfügen.', area ?? b); return; }
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { refuse('Das ist kein gültiger Blob-Text – nichts geändert.', area ?? b); return; }
    if (!isObj(parsed) || !['look', 'parts', 'perks', 'mods', 'stats', 'abilities'].some((k) => k in parsed)) { refuse('Darin steht kein Blob – nichts geändert.', area ?? b); return; }
    own = true;
    const clean = importBlob(text);
    own = false;
    preview?.show(clean);
    audio.play('reveal', 0.5, 1.1);
    ui.io = exportBlob();
    const same = sameBlob(parsed, clean);
    say(same ? 'Übernommen.' : 'Übernommen und bereinigt: Unbekanntes fiel weg, Zahlen wurden in ihre Grenzen gesetzt.', same ? 'good' : 'warn');
    render();
  };

  // ------------------------------------------------------------ typing and colour fields
  const onInput = (ev: Event) => {
    const el = ev.target as HTMLInputElement;
    if (el.matches?.('[data-io]')) { ui.io = el.value; return; }
    // an own colour: the preview follows while the picker is open; the page is built again when it closes (`change`)
    if (el.matches?.('input[data-color]')) {
      const c = el.value;
      commit((dr) => { if (el.dataset.color === 'skin') { dr.look.skin = c; dr.look.deep = deepFor(c); } else dr.look.heart = c; }, false);
      const own = el.closest<HTMLElement>('.gc-own');
      if (own) { own.style.setProperty('--a', c); own.classList.add('sel'); }
    }
  };
  const onChange = (ev: Event) => {
    const el = ev.target as HTMLInputElement;
    if (el.matches?.('input[data-color]')) { audio.play('pick', 0.6, 1.1); render(); }
  };
  const onKey = (ev: Event) => {
    const k = ev as KeyboardEvent, el = k.target as HTMLElement;
    // regler and lists handle their own keys (Esc in a number field or an open list stays there)
    if (ownCtl(el) || k.defaultPrevented) return;
    if ((k.key === 'Enter' || k.key === ' ') && el.matches?.('[data-stage]')) { k.preventDefault(); audio.play('pop', 0.5); preview?.poke(); return; }
    // Esc first closes an open question; only then the page
    if (k.key === 'Escape' && ui.confirm) { k.preventDefault(); ui.confirm = null; render(); }
  };
  // another part of the game changed the profile (nothing does today but this page): show it
  const stopListen = onBlob(() => { if (!own && !stopped) { preview?.show(currentBlob()); render(); } });

  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', onKey);

  render();
  audio.play('reveal', 0.22, 1.1);
  f.later(380, () => {
    const c = root.querySelector('.gm-card'), sym = root.querySelector('.gm-head .gm-symbol');
    if (c) fx.trace(c, GREEN, 0.8, 0.5, 0, 'overlay');
    if (sym) { const [x, y] = centre(sym); fx.flare(x, y, 120, GREEN, 0.6, 'overlay'); }
  });
  f.later(1200, () => root.querySelector('.gc-col')?.classList.remove('first'));
  (root.querySelector('.gm-back') as HTMLElement | null)?.focus?.({ preventScroll: true });

  return () => {
    if (stopped) return;
    stopped = true;
    // a regler under the finger stops counting, an open list closes
    rg.stop();
    al.stop();
    f.stop();
    stopListen();
    preview?.stop();
    preview = null;
    root.removeEventListener('click', onClick);
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onChange);
    root.removeEventListener('keydown', onKey);
  };
}

