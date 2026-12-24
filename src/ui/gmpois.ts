/** Orts-Kreaturen im GM-Bereich. Die Auswahl hält nur die stabile ID. */
import { hasVariants, modDef, MODS_BY_SLOT, SLOT_IDS, SLOT_NAMES, SPECIES_IDS, VARIANTS } from '../game/aliens.ts';
import { BASE_SPECIES } from '../game/data.ts';
import { EDGE, freeSpot, freshId, LANDING_GAP, LIMITS } from '../game/encounters.ts';
import { WERK_LAYOUT } from '../game/layout.ts';
import { currentPois, FACTORY_POIS, POI_LIMIT, resetPois, updatePois, type PoiDef } from '../game/pois.ts';
import type { GmDeps } from './gm.ts';
import { chev, de, esc, liste, regler, round2, seite, sw, textField, type AuswahlEintrag, type ReglerWert, type Seite } from './gmseite.ts';
import { ICON } from './icons.ts';
import { PLANETS } from './lobbydata.ts';
import './gmpois.css';

const planets = [{ v: '*', name: 'Alle Planeten' }, ...PLANETS.map(p => ({ v: p.id, name: p.name }))];
const species = SPECIES_IDS.map(v => ({ v, name: BASE_SPECIES[v].name, farbe: BASE_SPECIES[v].colour }));
const variants = (['standard', 'hypnose', 'blutung', 'elite'] as const).map(v => ({
  v, name: VARIANTS[v].name, farbe: VARIANTS[v].colour, text: VARIANTS[v].text,
}));

const labels = {
  count: 'Anzahl', level: 'Level', hpMul: 'Leben', dmgMul: 'Schaden', sizeMul: 'Größe', xpMul: 'EP',
  aggroRadius: 'Bemerkt dich ab', leashRadius: 'Verfolgt dich bis',
};
type Key = keyof typeof labels;
function value(p: PoiDef, k: Key): ReglerWert {
  const v = p[k];
  switch (k) {
    case 'count': return { v, lo: 1, hi: 3, s: 1 };
    case 'level': return { v, lo: 1, hi: 10, s: 1 };
    case 'aggroRadius': return { v, lo: 2, hi: 10, s: 0.5, fein: 0.01, farbe: '#ffd35a' };
    case 'leashRadius': return { v, lo: p.aggroRadius, hi: 15, s: 0.5, fein: 0.01, farbe: '#80ebff' };
    default: return { v, lo: LIMITS.mul[0], hi: LIMITS.mul[1], s: 0.05, fein: 0.01, vor: '×', werk: 1 };
  }
}

// Die Vorschau bleibt beim Werksgelände, auch wenn gerade eine eigene Karte geladen ist.
const { halfX, halfZ, landing, pond, caterpillar, meteors, plants, stalks, boulders } = WERK_LAYOUT;
const W = halfX * 2, H = halfZ * 2;
function terrain() {
  const dot = (cls: string, x: number, z: number, r: number) =>
    `<circle class="gb-m-${cls}" cx="${x}" cy="${z}" r="${round2(r)}"/>`;
  const caption = (x: number, z: number, name: string) => `<text class="gb-m-label" x="${x}" y="${z}">${name}</text>`;
  const c = caterpillar!, p = pond!;
  return `<rect class="gb-m-ground" x="${-halfX}" y="${-halfZ}" width="${W}" height="${H}" rx="1.6"/>
    <rect class="gb-m-edge" x="${EDGE-halfX}" y="${EDGE-halfZ}" width="${W-2*EDGE}" height="${H-2*EDGE}" rx="0.8"/>
    ${dot('pond', p.x, p.z, p.r)}${caption(p.x, p.z + 0.5, 'Teich')}
    ${stalks.map(([x,z,s]) => dot('stalk', x, z, Math.max(0.3, s * 0.22))).join('')}
    ${boulders.map(([x,z,s]) => dot('rock', x, z, s * 0.85)).join('')}
    ${plants.map(o => dot('plant', o.x, o.z, o.r)).join('')}
    ${[[-2.6,0.5,1.5],[-0.4,-0.4,2],[2.2,-0.9,1.9],[4.6,-0.6,1.4]].map(([x,z,r]) => dot('cat', c.x+x, c.z+z, r)).join('')}
    ${caption(c.x+1, c.z+3.2, 'Raupe')}
    ${meteors.map(m => dot('met', m.x, m.z, 0.85)).join('')}
    ${dot('land', landing.x, landing.z, LANDING_GAP)}${dot('blob', landing.x, landing.z, 0.8)}
    ${caption(landing.x, landing.z+LANDING_GAP+1.5, 'Landung')}`;
}
const ground = terrain();

function mapHtml(p: PoiDef) {
  const circle = (cls: string, r: number) => `<circle class="poi-${cls}" cx="${p.x}" cy="${p.z}" r="${r}"/>`;
  return `<h5>Position · X ${de(p.x)} / Z ${de(p.z)}</h5>
    <p class="gb-hint">Tippe auf die Werkskarte. Ist die Stelle belegt, rückt der Punkt auf freien Boden.</p>
    <svg class="gb-map live" data-map role="img" aria-label="Werkskarte mit Position und Reichweiten" viewBox="${-halfX} ${-halfZ} ${W} ${H}">
      ${ground}${circle('aggro', p.aggroRadius)}${circle('leash', p.leashRadius)}${circle('point', 0.95)}
    </svg>
    <div class="poi-arrows" role="group" aria-label="Position in halben Schritten ändern">
      ${['←','↑','↓','→'].map((a,i) => `<button type="button" class="gb-btn" data-act="move" data-v="${i}" aria-label="Nach ${['links','oben','unten','rechts'][i]}">${a}</button>`).join('')}
    </div>
    <p class="gb-hint"><b>Gelb</b> · Bemerken &nbsp; <b>Blau gestrichelt</b> · Verfolgen</p>`;
}

function mapPoint(svg: SVGElement, x: number, y: number) {
  const r = svg.getBoundingClientRect(), scale = Math.min(r.width / W, r.height / H);
  if (!(scale > 0)) return null;
  const at = { x: round2((x - r.left - r.width / 2) / scale), z: round2((y - r.top - r.height / 2) / scale) };
  return Math.abs(at.x) <= halfX && Math.abs(at.z) <= halfZ ? at : null;
}

function editor(p: PoiDef) {
  const num = (key: Key) => regler(key, value(p, key), { label: labels[key] });
  const pick = (label: string, key: string, now: string, choices: AuswahlEintrag[]) =>
    `<div class="gb-field"><span>${label}</span>${liste('pick', key, now, choices, label)}</div>`;
  const mods = SLOT_IDS.map(slot => pick(SLOT_NAMES[slot], slot, p.mods.find(id => modDef(id)?.slot === slot) ?? '', [
    { v: '', name: 'Keine eigene', text: 'Übernimmt den Platz der Art.' },
    ...MODS_BY_SLOT[slot].map(m => ({ v: m.id, name: m.name, text: m.text, farbe: m.colour })),
  ])).join('');
  return `<div class="poi-grid">
    <section class="gb-card gb-fields poi-block">
      <h5>Ort und Kreatur</h5>
      ${textField('name', p.name, 'Name des Ortes', LIMITS.name)}
      ${pick('Planet', 'planet', p.planet, planets)}
      ${pick('Art', 'species', p.species, species)}
      ${textField('displayName', p.displayName ?? '', 'Anzeigename · leer für Artname', LIMITS.name, BASE_SPECIES[p.species].name)}
      ${hasVariants(p.species) ? pick('Variante', 'variant', p.variant ?? 'standard', variants) : ''}
      ${num('count')}${num('level')}
    </section>
    <section class="gb-card gb-fields poi-block">${mapHtml(p)}${num('aggroRadius')}${num('leashRadius')}</section>
    <section class="gb-card gb-fields poi-block"><h5>Mutationen · eine je Platz</h5>${mods}</section>
    <section class="gb-card gb-fields poi-block"><h5>Faktoren</h5>${num('hpMul')}${num('dmgMul')}${num('sizeMul')}${num('xpMul')}</section>
  </div>`;
}

function newPlace(list: PoiDef[]) {
  // Verteile neue Orte, damit die Wächter beim Start nicht alle übereinanderstehen.
  const id = freshId(list.map(p => p.id), 'ort');
  let spot = freeSpot(0, -6);
  for (let i = 0; i < 36; i++) {
    if (list.every(p => Math.hypot(p.x - spot.x, p.z - spot.z) >= 2)) break;
    spot = freeSpot((i % 6 - 2.5) * 6, (Math.floor(i / 6) - 2.5) * 7);
  }
  return { ...FACTORY_POIS[0], ...spot, id, name: 'Neuer Ort', displayName: undefined, mods: [], level: 1 };
}

export function mountGmPois(root: HTMLElement, deps: GmDeps) {
  let selected: string | null = null;
  let page: Seite;
  const active = () => currentPois().find(p => p.id === selected);
  const edit = (id: string, patch: Partial<PoiDef>) => updatePois(list => {
    const p = list.find(o => o.id === id);
    if (p) Object.assign(p, patch);
  }).find(p => p.id === id);
  const toggle = (p: PoiDef) => sw(p.enabled, 'enabled', p.id, p.enabled ? 'An' : 'Aus');
  const remove = (p: PoiDef, last: boolean) => {
    const key = 'delete-' + p.id;
    return `<button type="button" class="gb-btn gb-danger" data-act="ask" data-v="${key}">Löschen</button>
      ${page?.ask(key, `Ort „${esc(p.name)}“ löschen?${last ? ' Das ist der letzte Ort. Danach startet kein Ortswächter mehr.' : ''}`, 'Ja, löschen') ?? ''}`;
  };
  const draw = () => {
    const list = currentPois(), p = list.find(o => o.id === selected);
    if (p) return `<div class="gb-row gb-tools-row">
        <button type="button" class="gb-btn" data-act="list">Alle Orte</button>${toggle(p)}
        ${remove(p, list.length === 1)}
      </div>${editor(p)}<button type="button" class="gb-btn" data-act="list">Alle Orte</button>`;
    return `<div class="gb-row gb-tools-row">
      ${list.length < POI_LIMIT ? `<button type="button" class="gb-btn gb-add" data-act="new">+ Neu · ${list.length}/${POI_LIMIT}</button>`
        : `<p class="gb-warn">Alle ${POI_LIMIT} Plätze sind belegt. Lösche zuerst einen Ort.</p>`}
      <button type="button" class="gb-btn gb-danger" data-act="ask" data-v="reset">Zurücksetzen auf Werk</button>
      ${page?.ask('reset', 'Alle eigenen Orte und Änderungen verwerfen und den Leuchtteich wiederherstellen?', 'Ja, zurücksetzen') ?? ''}
    </div>
    ${!list.length ? '<p class="gb-hint">Noch keine Orte. Tippe auf „Neu“ oder stelle das Werk wieder her.</p>' : ''}
    <div class="poi-grid">${list.map(o => `<section class="gb-card poi-card" style="--c:${BASE_SPECIES[o.species].colour}">
      <button type="button" class="gb-head" data-act="open" data-t="${o.id}" aria-label="${esc(o.name)} bearbeiten">
        <span class="gb-htxt"><b>${esc(o.name)}</b><small>${planets.find(v => v.v === o.planet)?.name}</small>
        <small>${o.count} × ${BASE_SPECIES[o.species].name} · Level ${o.level}</small></span>${chev()}
      </button>
      <div class="gb-row gb-tools-row">${toggle(o)}${remove(o, list.length === 1)}</div>
    </section>`).join('')}</div>`;
  };
  const show = (id: string | null) => {
    selected = id;
    page.confirm = null;
    page.render();
    page.body.scrollTop = 0;
    root.querySelector<HTMLElement>(id ? '[data-act="list"]' : '[data-act="new"], [data-v="reset"]')?.focus?.({ preventScroll: true });
  };
  const position = (p: PoiDef, at: { x: number; z: number }) => {
    const saved = edit(p.id, at);
    if (saved && (saved.x !== at.x || saved.z !== at.z)) page.say('Auf freien Boden verschoben.');
    page.render();
  };
  const text = (el: HTMLInputElement | HTMLTextAreaElement, commit: boolean) => {
    const k = el.dataset.text, p = active();
    if (!p || (k !== 'name' && k !== 'displayName')) return;
    const saved = (p[k] ?? '') === el.value ? p : edit(p.id, { [k]: el.value });
    if (commit) el.value = saved?.[k] ?? '';
  };
  page = seite(root, deps, {
    colour: '#67eadb', icon: ICON.sprout(), title: 'Orte', line: 'Game Master · Points of Interest',
    lead: 'Hier legst du fest, wer welchen Ort bewacht. Jede Änderung gilt ab dem nächsten Lauf. Dein Spielfortschritt bleibt erhalten.',
  }, {
    draw,
    input: el => text(el, false),
    change: el => text(el, true),
    wert(key) {
      const p = active();
      return p && Object.hasOwn(labels, key) ? value(p, key as Key) : null;
    },
    setze(key, v) {
      const p = active();
      if (!p || !Object.hasOwn(labels, key) || p[key as Key] === v) return false;
      edit(p.id, { [key]: v });
      return true;
    },
    map(svg, x, y) {
      const at = mapPoint(svg, x, y), p = active();
      if (at && p) position(p, at);
    },
    act(action, el) {
      const { t, v } = el.dataset;
      if (action === 'list') return show(null);
      if (action === 'open' && t) return show(t);
      if (action === 'new') {
        const list = currentPois();
        if (list.length >= POI_LIMIT) return page.refuse('Alle Plätze sind belegt.');
        const p = newPlace(list);
        updatePois(draft => { draft.push(p); });
        return show(p.id);
      }
      if (action === 'enabled') {
        const p = currentPois().find(o => o.id === t);
        if (p) edit(p.id, { enabled: !p.enabled });
        page.render();
        return;
      }
      const p = active();
      if (!p || v === undefined) return;
      if (action === 'move') {
        const [dx, dz] = [[-1,0],[0,-1],[0,1],[1,0]][Number(v)];
        return position(p, { x: round2(p.x + dx / 2), z: round2(p.z + dz / 2) });
      }
      if (action !== 'pick') return;
      if (t === 'planet' && planets.some(o => o.v === v)) edit(p.id, { planet: v });
      else if (t === 'species') {
        const sp = SPECIES_IDS.find(s => s === v);
        // Alle Arten teilen die Plätze. sanitizePois prüft Mods und Variante für die neue Art.
        if (sp) edit(p.id, { species: sp });
      } else if (t === 'variant' && hasVariants(p.species)) {
        const choice = variants.find(o => o.v === v)?.v;
        if (choice) edit(p.id, { variant: choice === 'standard' ? null : choice });
      } else {
        const slot = SLOT_IDS.find(s => s === t);
        if (!slot) return;
        const mods = p.mods.filter(id => modDef(id)?.slot !== slot);
        const mod = MODS_BY_SLOT[slot].find(m => m.id === v);
        if (mod) mods.push(mod.id);
        else if (v) return;
        edit(p.id, { mods });
      }
      page.render();
    },
    answer(key) {
      if (key === 'reset') resetPois();
      else if (key.startsWith('delete-')) updatePois(list => list.filter(p => 'delete-' + p.id !== key));
      else return;
      selected = null;
      page.say(key === 'reset' ? 'Werk wiederhergestellt.' : 'Ort gelöscht.', 'good');
    },
  });
  return () => page.stop();
}
