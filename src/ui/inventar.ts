/** Runde 4 (Gespräch 10): das Charakterinventar im Lauf – reine Übersicht/Analyse, ändert nichts am Kampf.
 *
 * Geöffnet über das runde Porträt unten links (src/ui/hud.ts) oder Taste C: dunkler Schleier, zentriertes Fenster (ca. 85–90 % der
 * verfügbaren Fläche, X oben rechts), pausiert das ganze Spiel. Reiter: Übersicht (immer zuerst), Upgrades, Effekte, Statistik.
 * Tooltips für Mutationsslots und Attribute: Maus-Hover am Rechner, Antippen am Handy (auch Tastatur-Fokus); Esc schließt zuerst den
 * Tooltip, dann das Fenster. Alle Zahlen kommen aus src/game/charakter.ts (echte Sim-Werte). */
import './inventar.css';
import type { Sim } from '../game/sim.ts';
import { MAX_LEVEL, PARTS, MUTATION_SLOT_NAMES, type MutationSlot, type PartId, type PerkId } from '../game/data.ts';
import type { AttrId as HeldenAttrId } from '../game/helden.ts';
import type { Portraits } from './icons.ts';
import { ICON } from './icons.ts';
import {
  attribute, attrDiffKlasse, attrDiffText, attrWertText, MAX_MUT_STUFE, charKopf, effekte, getragene, mutDetail, slotDetail, slotMoeglichGrade, slotsOf,
  statistik, upgrades, type AttrInfo, type AttrKey, type MutDetail, type SlotDetail, type UpgradeDaten, type EffektDaten, type StatDaten, type UpgradeZeile, type EffektZeile,
} from '../game/charakter.ts';
import { GRAD_INFO, GRAD_REIHE } from '../game/augment.ts';
import { OVERNIGHT_SET_BONI, OVERNIGHT_SETS } from '../game/overnightInhalte.ts';

export interface InventarOpts {
  sim: Sim;
  art: Portraits;
  audio?: { play(name: string, gain?: number, rate?: number): void } | null;
  close(): void;
}

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const z = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 0 });
const z1 = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const pct = (k: number) => (k <= 0 ? '0 %' : k < 0.005 ? '<1 %' : `${Math.round(k * 100)} %`);
const restText = (s: number) => (s >= 9.95 ? `${Math.round(s)} s` : `${z1(Math.max(0, Math.round(s * 10) / 10))} s`);

/** dieselben Bereichszeichen wie im Spiel (src/ui/hud.ts SHAPES) */
const SLOT_SVG: Record<MutationSlot, string> = {
  kopf: '<circle cx="12" cy="12" r="8"/>',
  koerper: '<ellipse cx="12" cy="12" rx="9.5" ry="7"/>',
  hand: '<path d="M12 3l9 9-9 9-9-9Z"/>',
  ruecken: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z"/>',
  fuesse: '<path d="M12 4l9 16H3Z"/>',
  spezial: '<path d="M12 2.5l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17.3 5.9 20.9l1.5-6.8L2.2 9.5l6.9-.7Z"/>',
};
const slotShape = (slot: MutationSlot) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2.6 2.6" stroke-linejoin="round">${SLOT_SVG[slot]}</svg>`;

const UP_ICON: Record<HeldenAttrId, () => string> = { str: ICON.kraft, int: ICON.helix, hp: ICON.leben, agi: ICON.haste, mana: ICON.zeit, speed: ICON.boot, crit: ICON.krit };

function slotHtml(d: SlotDetail, art: Portraits): string {
  const p = d.parts[0] ?? null;
  const mehr = d.parts.length > 1 ? `+${d.parts.length - 1}` : '';
  const rar = p ? p.gradeFarbe : 'rgba(255, 236, 248, 0.28)';
  const col = p ? p.farbe : '#ffffff';
  const label = p
    ? `${d.name}: ${d.parts.map((x) => `${x.name}, Stufe ${x.level}, Grad ${x.gradeName}`).join(' und ')} – Details`
    : `${d.name}: frei – welche Mutation passt`;
  return `<button type="button" class="inv-slot ${p ? 'belegt' : 'leer'}" data-inv="slot" data-slot="${d.slot}" data-grad="${p ? p.grade : ''}" aria-expanded="false" aria-label="${esc(label)}" style="--rar:${rar};--c:${col}">
    <span class="inv-slot-ico">${p ? `<img src="${art.part[p.part]}" alt="" draggable="false">` : slotShape(d.slot)}${p ? `<b class="inv-slot-lvl" aria-label="Mutationsrang ${p.level} von ${MAX_MUT_STUFE}">${p.level}${mehr ? ` ${mehr}` : ''}</b>` : ''}</span>
    <span class="inv-slot-bereich">${esc(d.name)}</span>
    <span class="inv-slot-mut">${p ? esc(p.name) + (d.parts.length > 1 ? ` ${mehr}` : '') : 'frei'}</span>
    ${p ? `<span class="inv-slot-grad">${esc(p.gradeName)}</span>` : ''}
  </button>`;
}

/** die sechs Grade als kleine, immer sichtbare Legende unter den Attributen */
function gradeLegendeHtml(): string {
  const label = GRAD_REIHE.map((g) => `${GRAD_INFO[g].name} (${GRAD_INFO[g].text})`).join(', ');
  return `<div class="inv-grade-legende" aria-label="Grad der Augmentierung: ${esc(label)}">
    <b>Grad der Augmentierung</b>
    <div class="inv-grade-chips">${GRAD_REIHE.map((g) => `<span style="--g:${GRAD_INFO[g].farbe}"><i aria-hidden="true"></i>${esc(GRAD_INFO[g].name)}</span>`).join('')}</div>
    <small>Jede Augmentierungsstufe (2 und 3) hebt den Grad um eine Stufe. Mythisch (rot) ist sehr selten.</small>
  </div>`;
}

function attrHtml(a: AttrInfo): string {
  const diff = attrDiffText(a), cls = attrDiffKlasse(a);
  const label = `${a.lang}: ${attrWertText(a)}${diff ? ` ${diff}` : ''} – Details`;
  return `<button type="button" class="inv-attr" data-inv="attr" data-attr="${a.key}" aria-expanded="false" aria-label="${esc(label)}">
    <span class="inv-attr-name">${esc(a.label)}</span>
    <span class="inv-attr-wert">${esc(attrWertText(a))}</span>
    ${diff ? `<small class="inv-attr-diff ${cls}">${esc(diff)}</small>` : ''}
  </button>`;
}

function uebersichtHtml(sim: Sim, art: Portraits, heldBild: string): string {
  const k = charKopf(sim), sl = slotsOf(sim), at = attribute(sim);
  const slots = [...sl.links, ...sl.rechts];
  const belegt = slots.filter(s => s.parts.length).length;
  const hpK = k.hpMax > 0 ? Math.min(1, Math.max(0, k.hp / k.hpMax)) : 0;
  const mpK = k.manaMax > 0 ? Math.min(1, Math.max(0, k.mana / k.manaMax)) : 0;
  const maxLevel = k.level >= MAX_LEVEL;
  const xpK = maxLevel ? 1 : k.xpNeed > 0 ? Math.min(1, Math.max(0, k.xp / k.xpNeed)) : 0;
  const skin = sim.hero.look.skin;
  return `
  <div class="inv-info">
    <div class="inv-tile inv-tile-held" style="--c:${skin}"><small>Held</small><b>${esc(k.name)}</b><span>Level ${k.level} · ${esc(k.role)}</span></div>
    <div class="inv-tile"><small>Erfahrung (XP)</small><b>${maxLevel ? z(k.xp) + ' EP · Max.' : z(k.xp) + ' / ' + z(k.xpNeed) + ' EP'}</b><span class="inv-bar xp" role="progressbar" aria-label="Erfahrung" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(xpK * 100)}"><i style="--k:${xpK.toFixed(3)}"></i></span></div>
    <div class="inv-tile"><small>Leben</small><b>${z(Math.ceil(k.hp))} / ${z(k.hpMax)}</b><span class="inv-bar hp" role="progressbar" aria-label="Leben" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(hpK * 100)}"><i style="--k:${hpK.toFixed(3)}"></i></span></div>
    <div class="inv-tile"><small>Mana</small><b>${z(Math.floor(k.mana))} / ${z(k.manaMax)}</b><span class="inv-bar mana" role="progressbar" aria-label="Mana" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(mpK * 100)}"><i style="--k:${mpK.toFixed(3)}"></i></span></div>
    <div class="inv-tile"><small>Aktueller Planet</small><b>${esc(k.planet)}</b><span>Planet ${sim.stufen.planet}</span></div>
    <div class="inv-tile"><small>Aktuelle Station</small><b>${esc(k.stufe)}</b><span>${esc(k.stufeName || '—')}</span></div>
  </div>
  <div class="inv-fortschritt">
    <span>Verfügbare Punkte <b>${k.punkte}</b> · Level-up</span>
    <span>Belegte Slots <b>${belegt}/${slots.length}</b></span>
    <span>Höchster Mutationsrang <b>${belegt ? Math.max(...slots.flatMap(s => s.parts.map(p => p.level))) + '/' + MAX_MUT_STUFE : '–'}</b></span>
  </div>
  <div class="inv-mitte">
    <div class="inv-slots links" aria-label="Mutationsslots links">${sl.links.map((d) => slotHtml(d, art)).join('')}</div>
    <div class="inv-blob" style="--c:${skin}">
      <div class="inv-blob-schein" aria-hidden="true"></div>
      <img class="inv-blob-bild" src="${heldBild}" alt="${esc(k.name)} mit sichtbaren Mutationen" draggable="false">
      <span class="inv-blob-name">${esc(k.name)}</span>
    </div>
    <div class="inv-slots rechts" aria-label="Mutationsslots rechts">${sl.rechts.map((d) => slotHtml(d, art)).join('')}</div>
  </div>
  <div class="inv-attrs">
    <div class="inv-sec-kopf"><h3>Attribute</h3><small>Klammer = Änderung zur Heldenbasis · Wert antippen</small></div>
    <div class="inv-attr-grid">${at.map(attrHtml).join('')}</div>
  </div>
  ${gradeLegendeHtml()}`;
}

function leerHtml(text: string): string { return `<p class="inv-leer">${esc(text)}</p>`; }

function gruppeHtml(titel: string, zeilen: UpgradeZeile[], icon: (z: UpgradeZeile) => string, leer: string): string {
  if (!zeilen.length) return `<section class="inv-gruppe"><h3>${esc(titel)}</h3>${leerHtml(leer)}</section>`;
  return `<section class="inv-gruppe"><h3>${esc(titel)} <em>${zeilen.reduce((s, x) => s + x.anzahl, 0)}</em></h3>
    <div class="inv-liste">${zeilen.map((r, i) => `<div class="inv-zeile" style="--c:${r.farbe ?? '#ffb0d8'};--i:${i}">
      <span class="inv-zeile-ico">${icon(r)}</span><div><b>${esc(r.titel)}</b><small>${esc(r.text)}</small></div><em class="inv-anzahl" aria-label="${r.anzahl} mal">×${r.anzahl}</em></div>`).join('')}</div></section>`;
}

/** Overnight 01: die 15 Mutations-Sets mit 0/2 · 1/2 · 2/2, Quelle und Setbonus (oben: eigenes Set/aktueller Planet und Getragenes) */
function setUebersichtHtml(sim: Sim): string {
  const zeilen = OVERNIGHT_SETS.map((st) => {
    const haben = st.mutationen.map((m) => sim.parts.has(m.id as PartId));
    const n = haben.filter(Boolean).length;
    const boni = OVERNIGHT_SET_BONI[st.planet];
    const li = st.mutationen.map((m, i) => `<li class="${haben[i] ? 'da' : ''}">${haben[i] ? '✓' : '–'} <b>${esc(m.name)}</b> <small>Quelle: ${esc(m.quelle)} (${esc(st.quellenStationen[i])})</small></li>`).join('');
    return `<article class="inv-set${n === 2 ? ' voll' : n === 1 ? ' halb' : ''}" data-inv-set="${esc(st.planet)}" data-set-count="${n}">
      <header class="inv-set-kopf"><b>${esc(st.name)}</b><small>${esc(st.planet)}</small><em aria-label="${n} von 2 Teilen">${n}/2</em></header>
      <ul>${li}</ul>
      ${n === 2 && boni ? `<p class="inv-set-bonus">Setbonus aktiv: ${esc(boni.ersatz)}</p>` : `<p class="inv-set-bonus off">Setbonus: ${esc(st.bonus)}${boni ? ` – im Kampf: ${esc(boni.ersatz)}` : ''}</p>`}
    </article>`;
  });
  const planet = sim.station?.planet ?? sim.planet.id;
  const vorn = zeilen.filter((_, i) => { const st = OVERNIGHT_SETS[i]; return st.planet === planet || st.mutationen.some((m) => sim.parts.has(m.id as PartId)); });
  const rest = zeilen.filter((z) => !vorn.includes(z));
  const voll = OVERNIGHT_SETS.filter((st) => st.mutationen.every((m) => sim.parts.has(m.id as PartId))).length;
  return `<section class="inv-gruppe inv-sets" data-inv-sets><h3>Overnight-01-Sets <em>${voll}/${OVERNIGHT_SETS.length} komplett</em></h3>
    <p class="inv-leer">Beide Teile eines Sets findest du auf seinen beiden Quellenstationen (Station 2 und 3 des Planeten).</p>
    <div class="inv-set-list">${vorn.join('') || leerHtml('Noch kein Setteil dabei.')}</div>
    ${rest.length ? `<details class="inv-set-rest"><summary>Alle 15 Sets anzeigen</summary><div class="inv-set-list">${rest.join('')}</div></details>` : ''}
  </section>`;
}

function upgradesHtml(sim: Sim, art: Portraits): string {
  const u: UpgradeDaten = upgrades(sim);
  const iconAttr = (r: UpgradeZeile) => (r.attrId ? UP_ICON[r.attrId]() : ICON.kraft());
  const iconPart = (r: UpgradeZeile) => r.part ? `<img src="${art.part[r.part]}" alt="" draggable="false">` : ICON.kraft();
  const iconPerk = () => ICON.leben();
  const iconArt = (r: UpgradeZeile) => r.artefakt ? ICON[r.artefakt]() : ICON.sterne();
  const leer = !u.attr.length && !u.parts.length && !u.perks.length && !u.artefakte.length;
  const level = `<p class="inv-summe"><b>Levelaufstiege in diesem Lauf:</b> ${u.levelAufstiege} (jetzt Level ${sim.level})</p>`;
  return `${leer ? '<div class="inv-gruppe"><h3>Verbesserungen</h3>' + leerHtml('Noch keine Verbesserungen in diesem Lauf. Wähle Level-ups und Mutationen, dann stehen sie hier.') + '</div>' : ''}
    ${level}
    ${gruppeHtml('Wert-Verbesserungen', u.attr, iconAttr, 'Noch keine Werte gewählt.')}
    ${gruppeHtml('Mutationen', u.parts, iconPart, 'Noch keine Mutation im Lauf erhalten.')}
    ${gruppeHtml('Verstärkungen', u.perks, iconPerk, 'Keine Verstärkungen im Lauf erhalten.')}
    ${gruppeHtml('Artefakte', u.artefakte, iconArt, 'Kein Artefakt im Lauf gefunden.')}
    ${setUebersichtHtml(sim)}`;
}

function effektIco(e: EffektZeile, art: Portraits): string {
  if (e.icon && (e.icon in PARTS)) return `<img src="${art.part[e.icon as PartId]}" alt="" draggable="false">`;
  if (e.icon === 'sterne' || e.icon === 'glut' || e.icon === 'zeit') return ICON[e.icon]();
  if (e.icon === 'schild') return ICON.shield();
  if (e.icon === 'teilen') return ICON.split();
  const map: Record<string, () => string> = { buff: ICON.shield, debuff: ICON.crit, synergie: ICON.kraft, passiv: ICON.sprout };
  return (map[e.art] ?? ICON.kraft)();
}

function effektZeilen(liste: EffektZeile[], art: Portraits, leer: string): string {
  if (!liste.length) return leerHtml(leer);
  return `<div class="inv-liste">${liste.map((e, i) => `<div class="inv-zeile inv-effekt ${e.art}" style="--c:${e.farbe ?? '#ffb0d8'};--i:${i}">
    <span class="inv-zeile-ico">${effektIco(e, art)}</span>
    <div><b>${esc(e.name)}</b><small>${esc(e.text)}</small></div>
    <em class="inv-rest">${e.rest !== undefined ? `noch ${restText(e.rest)}` : e.dauerhaft ? 'dauerhaft' : ''}</em></div>`).join('')}</div>`;
}

function effekteHtml(sim: Sim, art: Portraits): string {
  const e: EffektDaten = effekte(sim);
  return `<section class="inv-gruppe"><h3>Aktive Zustände <em>${e.zustaende.length}</em></h3>${effektZeilen(e.zustaende, art, 'Keine aktiven Buffs oder Debuffs.')}</section>
    <section class="inv-gruppe"><h3>Synergien <em>${e.synergien.length}</em></h3>${effektZeilen(e.synergien, art, 'Keine aktive Synergie.')}</section>
    <section class="inv-gruppe"><h3>Passive Fähigkeiten <em>${e.passiv.length}</em></h3>${effektZeilen(e.passiv, art, 'Keine passiven Fähigkeiten.')}</section>`;
}

function statIco(r: StatDaten['zeilen'][number], art: Portraits, heldBild: string): string {
  if (r.bild === 'artefakt' && r.artefakt) return ICON[r.artefakt]();
  if (r.bild === 'part' && r.part) return `<img src="${art.part[r.part]}" alt="" draggable="false">`;
  return `<img src="${heldBild}" alt="" draggable="false">`;
}

function statistikHtml(sim: Sim, art: Portraits, heldBild: string): string {
  const s: StatDaten = statistik(sim);
  const kacheln = [
    { label: 'Verursachter Schaden', wert: z(Math.round(s.gesamt)), farbe: '#ffb0d8' },
    { label: 'Erlittener Schaden', wert: z(Math.round(s.erlitten)), farbe: '#ff8a9a' },
    { label: 'Heilung', wert: z(Math.round(s.heilung)), farbe: '#8affb0' },
    { label: 'Besiegte Gegner', wert: z(s.kills), farbe: '#ffd76a' },
    ...(s.schild > 0.5 ? [{ label: 'Schild aufgefangen', wert: z(Math.round(s.schild)), farbe: '#8fd8ff' }] : []),
    { label: 'Zeit im Lauf', wert: `${String(Math.floor(s.zeit / 60)).padStart(2, '0')}:${String(Math.floor(s.zeit % 60)).padStart(2, '0')}`, farbe: '#c8b8ff' },
  ];
  const top = s.topHit ? `<p class="inv-summe"><b>Stärkster Treffer:</b> ${z(s.topHit.dmg)} · ${esc(s.topHit.label)}${s.topHit.crit ? ' · Krit!' : ''}</p>` : '';
  const anteile = s.zeilen.length
    ? `<div class="inv-liste inv-stat-liste">${s.zeilen.map((r, i) => `<div class="inv-stat-zeile" style="--c:${r.farbe};--k:${r.anteil.toFixed(3)};--i:${i}">
        <span class="inv-stat-ico">${statIco(r, art, heldBild)}</span>
        <span class="inv-stat-name">${esc(r.label)}</span>
        <span class="inv-stat-bar" aria-hidden="true"><i></i></span>
        <b>${z(Math.round(r.wert))}</b><em>${pct(r.anteil)}</em></div>`).join('')}</div>`
    : leerHtml('Noch kein Schaden in diesem Lauf. Sobald dein Blob kämpft, stehen hier die Anteile.');
  return `<div class="inv-stat-kacheln">${kacheln.map((x, i) => `<div class="inv-stat-kachel" style="--c:${x.farbe};--i:${i}"><small>${esc(x.label)}</small><b>${esc(x.wert)}</b></div>`).join('')}</div>
    ${top}
    <section class="inv-gruppe"><h3>Schadensanteile <em>${z(Math.round(s.gesamt))}</em></h3>${anteile}</section>`;
}

function tooltipSlot(sim: Sim, slot: MutationSlot): { html: string; farbe: string; titel: string } {
  const d = slotDetail(sim, slot);
  if (!d.parts.length) {
    return {
      farbe: GRAD_INFO.gewoehnlich.farbe, titel: MUTATION_SLOT_NAMES[slot],
      html: `<div class="inv-tip-kopf"><b>${esc(MUTATION_SLOT_NAMES[slot])} – frei</b><span class="inv-tip-rar">leer</span></div>
        <p class="inv-tip-text">In diesem Bereich ist noch nichts ausgerüstet. Hier kann eine Mutation für <b>${esc(MUTATION_SLOT_NAMES[slot])}</b> Platz nehmen.</p>
        <p class="inv-tip-next"><b>Mögliche Mutationen:</b><span>${slotMoeglichGrade(slot).map((x) => `${esc(x.name)} <em class="inv-tip-gradnext" style="--g:${x.grad.farbe}">${esc(x.grad.name)}</em>`).join(' · ')}</span></p>
        <p class="inv-tip-hinweis">Mutationen erhältst du im Lauf über Level-up-Karten. Im Inventar kannst du sie nur ansehen – nicht ausrüsten, tauschen oder entfernen.</p>`,
    };
  }
  const details = d.parts.map((p) => mutDetail(sim, p.part));
  return {
    farbe: details[0].gradeFarbe, titel: details[0].name,
    html: details.map((m) => mutTooltipHtml(m)).join('<hr class="inv-tip-trenner">'),
  };
}

function mutTooltipHtml(m: MutDetail): string {
  const werte = m.werte.map((w) => `<div><dt>${esc(w.label)}</dt><dd>${esc(w.wert)}</dd></div>`).join('');
  const extras = m.extras.length ? `<p class="inv-tip-chips">${m.extras.map((e) => `<span>${esc(e)}</span>`).join('')}</p>` : '';
  const gradPfeil = m.nextGradeName
    ? ` <em class="inv-tip-gradnext" style="--g:${m.nextGradeFarbe ?? m.gradeFarbe}">→ Grad ${esc(m.nextGradeName)}</em>`
    : '';
  const next = m.next
    ? `<p class="inv-tip-next"><b>Nächstes Upgrade${m.next.delta ? `: ${esc(m.next.delta)}` : ''}</b><span>${esc(m.next.text)}${gradPfeil}</span></p>`
    : '<p class="inv-tip-next"><b>Nächstes Upgrade:</b><span>Maximalstufe erreicht</span></p>';
  const syn = m.synergies.length
    ? `<p class="inv-tip-syn"><b>Aktive Synergien:</b><span>${m.synergies.map((s) => `${esc(s.name)} – ${esc(s.text)}`).join(' ')}</span></p>`
    : '<p class="inv-tip-syn"><b>Aktive Synergien:</b><span>Keine</span></p>';
  const pips = GRAD_REIHE.map((g) => `<i class="${g === m.grade ? 'an' : ''}" style="--g:${GRAD_INFO[g].farbe}" title="${esc(GRAD_INFO[g].name)}"></i>`).join('');
  return `<div class="inv-tip-mut" style="--tc:${m.gradeFarbe}">
    <div class="inv-tip-kopf"><b>${esc(m.name)}</b><span class="inv-tip-rar">${esc(m.gradeName)}</span></div>
    <div class="inv-tip-grade" aria-hidden="true"><span>Grad der Augmentierung</span><div class="inv-tip-grade-pips">${pips}</div></div>
    <p class="inv-tip-meta"><span>Grad der Augmentierung: <b style="color:${m.gradeFarbe}">${esc(m.gradeName)}</b></span><span>Körperbereich: <b>${esc(m.slotName)}</b></span><span>Mutationslevel: <b>${m.level}/${m.maxLevel}</b></span><span>Herkunft: <b>${esc(m.origin)}</b></span><span>Element: <b>${esc(m.elementName)}</b></span></p>
    <p class="inv-tip-faehig"><em>Fähigkeit:</em> ${esc(m.ability)}</p>
    ${werte ? `<dl class="inv-tip-werte">${werte}</dl>` : ''}
    ${extras}${next}${syn}
    <p class="inv-tip-hinweis">Grundgrad ${esc(m.basisGradeName)} · jede weitere Augmentierungsstufe hebt den Grad um eine Stufe (bis Mythisch).</p></div>`;
}

function tooltipAttr(a: AttrInfo): { html: string; farbe: string; titel: string } {
  const wert = attrWertText(a), diff = attrDiffText(a), cls = attrDiffKlasse(a);
  const anzeige: Record<string, string> = {
    Evolution: 'Skilltree · Evolution', 'Level-ups': 'Run-Upgrades · Level-ups',
    Stufenaufstieg: 'Run-Upgrades · Stufenaufstieg', Verstärkungen: 'Run-Upgrades · Verstärkungen',
  };
  const zahl = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 5 });
  const liste = (posten: AttrInfo['posten'], gesamt: string, krit = false) => {
    const zeilen = posten.map(p => {
      const basis = p.label === 'Basiswert';
      const einheit = krit ? (basis ? ' %' : ' Pp.') : '';
      const txt = (!basis && p.wert > 0 ? '+' : '') + zahl(p.wert) + einheit;
      const faktor = p.prozent === undefined ? '' : ' · ' + (p.prozent > 0 ? '+' : '') + zahl(p.prozent) + ' %';
      const quelle = p.quelle ? ' · ' + p.quelle : '';
      return `<div data-quelle="${esc(p.label)}"><dt>${esc((anzeige[p.label] ?? p.label) + quelle + faktor)}</dt><dd>${esc(txt)}</dd></div>`;
    }).join('');
    return `<dl class="inv-tip-werte inv-tip-posten">${zeilen}<div class="summe"><dt>Gesamtwert</dt><dd>${esc(gesamt)}</dd></div></dl>`;
  };
  const details = (a.details ?? []).map(d => `<b>${esc(d.titel)}</b>${liste(d.posten, d.gesamt)}`).join('');
  const investTxt = a.investId ? `${a.invest}${a.zufall ? ` <small>(+ ${a.zufall} Zufallsgaben)</small>` : ''}` : '0';
  return {
    farbe: cls === 'minus' ? '#ff8a9a' : cls === 'plus' ? '#8affb0' : '#ffd0e8', titel: a.lang,
    html: `<div class="inv-tip-attr">
      <div class="inv-tip-kopf"><b>${esc(a.lang.toUpperCase())}${diff ? ` – ${esc(wert)} ${esc(diff)}` : ` – ${esc(wert)}`}</b></div>
      ${liste(a.posten, wert, a.key === 'crit')}
      <p class="inv-tip-invest"><b>Level-up-Investitionen:</b> ${investTxt}</p>
      <p class="inv-tip-erklaerung">${esc(a.erklaerung)}</p>
      ${a.extra ? `<p class="inv-tip-extra">${esc(a.extra)}</p>` : ''}
      ${details}
      <p class="inv-tip-hinweis">Die rechte Spalte zeigt die Beiträge in Werteinheiten. Nur die Anzeige ist gerundet.</p>
    </div>`,
  };
}

/** das Inventar in ein geöffnetes Overlay (`overlay inventar`, pausiert) hängen; gibt die Aufräum-Funktion zurück */
export function mountInventar(o: HTMLElement, opts: InventarOpts): () => void {
  const { sim, art } = opts;
  const heldBild = art.heroLook?.(sim.hero.id, sim.parts) ?? art.heroes?.[sim.hero.id] ?? art.hero;
  const skin = sim.hero.look.skin;
  o.style.setProperty('--hc', skin);
  o.innerHTML = `<div class="inv-fenster" role="dialog" aria-modal="true" aria-label="Charakterinventar" style="--hc:${skin}">
    <header class="inv-kopf">
      <div class="inv-titel">
        <span class="inv-held" style="--c:${skin}">${esc(sim.hero.name)}</span>
        <span class="inv-unter">Charakterinventar · ${esc(sim.hero.role)}</span>
      </div>
      <div class="inv-kopf-level"><small>Level</small><b>${sim.level}</b></div>
      <button type="button" class="inv-x" data-inv="close" aria-label="Charakterinventar schließen" title="Schließen (Esc)"><span aria-hidden="true">×</span></button>
    </header>
    <nav class="inv-tabs" role="tablist" aria-label="Bereiche des Charakterinventars">
      <button type="button" role="tab" class="inv-tab an" data-inv="tab" data-tab="uebersicht" id="inv-tab-uebersicht" aria-selected="true" aria-controls="inv-pane-uebersicht">Übersicht</button>
      <button type="button" role="tab" class="inv-tab" data-inv="tab" data-tab="upgrades" id="inv-tab-upgrades" aria-selected="false" aria-controls="inv-pane-upgrades">Upgrades</button>
      <button type="button" role="tab" class="inv-tab" data-inv="tab" data-tab="effekte" id="inv-tab-effekte" aria-selected="false" aria-controls="inv-pane-effekte">Effekte</button>
      <button type="button" role="tab" class="inv-tab" data-inv="tab" data-tab="statistik" id="inv-tab-statistik" aria-selected="false" aria-controls="inv-pane-statistik">Statistik</button>
    </nav>
    <div class="inv-inhalt" data-inv="inhalt">
      <section class="inv-pane" role="tabpanel" id="inv-pane-uebersicht" data-pane="uebersicht" aria-labelledby="inv-tab-uebersicht">${uebersichtHtml(sim, art, heldBild)}</section>
      <section class="inv-pane" role="tabpanel" id="inv-pane-upgrades" data-pane="upgrades" aria-labelledby="inv-tab-upgrades" hidden>${upgradesHtml(sim, art)}</section>
      <section class="inv-pane" role="tabpanel" id="inv-pane-effekte" data-pane="effekte" aria-labelledby="inv-tab-effekte" hidden>${effekteHtml(sim, art)}</section>
      <section class="inv-pane" role="tabpanel" id="inv-pane-statistik" data-pane="statistik" aria-labelledby="inv-tab-statistik" hidden>${statistikHtml(sim, art, heldBild)}</section>
    </div>
    <div class="inv-tip" data-inv="tip" role="tooltip" hidden></div>
  </div>`;

  const tip = o.querySelector<HTMLElement>('[data-inv="tip"]')!;
  const tabBtns = [...o.querySelectorAll<HTMLElement>('[data-inv="tab"]')];
  const panes = [...o.querySelectorAll<HTMLElement>('[data-pane]')];

  let current: HTMLElement | null = null;
  let pinned: HTMLElement | null = null;
  let hovered: HTMLElement | null = null;
  let zu = false;

  const tapSound = (rate = 1) => { try { opts.audio?.play('tap', 0.7, rate); } catch { /* Ton ist Zugabe */ } };

  /** markiert den offenen Slot/das Attribut für Screenreader */
  const marks = () => {
    for (const b of o.querySelectorAll<HTMLElement>('[data-inv="slot"], [data-inv="attr"]')) b.setAttribute('aria-expanded', String(b === current));
  };

  const place = (anchor: HTMLElement) => {
    const iw = window.innerWidth || 360, ih = window.innerHeight || 640;
    const tw = tip.offsetWidth || 300, th = tip.offsetHeight || 220;
    const r = anchor.getBoundingClientRect();
    let left = r.left + r.width / 2 - tw / 2;
    let top = r.bottom + 8;
    const slotCol = anchor.closest('.inv-slots');
    if (slotCol && iw >= 720) {
      const rechts = slotCol.classList.contains('rechts');
      left = rechts ? r.left - tw - 12 : r.right + 12;
      top = r.top + r.height / 2 - th / 2;
    } else if (anchor.classList.contains('inv-attr')) {
      top = r.top - th - 8;
      if (top < 8) top = r.bottom + 8;
    }
    left = Math.max(8, Math.min(iw - tw - 8, left));
    top = Math.max(8, Math.min(ih - th - 8, top));
    tip.style.setProperty('left', `${Math.round(left)}px`);
    tip.style.setProperty('top', `${Math.round(top)}px`);
  };

  const zeige = (anchor: HTMLElement) => {
    const kind = anchor.dataset.inv;
    let info: { html: string; farbe: string; titel: string };
    if (kind === 'slot') info = tooltipSlot(sim, anchor.dataset.slot as MutationSlot);
    else {
      const a = attribute(sim).find((x) => x.key === anchor.dataset.attr);
      if (!a) return;
      info = tooltipAttr(a);
    }
    tip.innerHTML = info.html;
    tip.scrollTop = 0;
    tip.style.setProperty('--tc', info.farbe);
    tip.removeAttribute('hidden');
    place(anchor);
    current = anchor;
    marks();
  };

  const verstecke = () => {
    if (!tip.hasAttribute('hidden')) tip.setAttribute('hidden', '');
    current = null;
    marks();
  };

  const klare = () => { pinned = null; hovered = null; verstecke(); };

  const setTab = (id: string, sound = true) => {
    for (const p of panes) {
      const an = p.dataset.pane === id;
      if (an) p.removeAttribute('hidden'); else p.setAttribute('hidden', '');
    }
    for (const b of tabBtns) {
      const an = b.dataset.tab === id;
      b.classList.toggle('an', an);
      b.setAttribute('aria-selected', String(an));
    }
    klare();
    if (sound) tapSound(1.06);
  };

  const findeAnker = (t: Element | null): HTMLElement | null => {
    const e = t?.closest?.<HTMLElement>('[data-inv="slot"], [data-inv="attr"]');
    return e && o.contains(e) ? e : null;
  };

  const onClick = (ev: Event) => {
    const t = ev.target as Element | null;
    if (t === o || t?.classList?.contains('overlay')) { opts.close(); return; }
    const closeBtn = t?.closest?.('[data-inv="close"]');
    if (closeBtn) { tapSound(0.9); opts.close(); return; }
    const tab = t?.closest?.<HTMLElement>('[data-inv="tab"]');
    if (tab) { setTab(tab.dataset.tab!); return; }
    const anchor = findeAnker(t);
    if (anchor) {
      tapSound(1.05);
      if (pinned === anchor) { pinned = null; hovered = null; verstecke(); return; }
      pinned = anchor; hovered = null;
      if (current !== anchor) zeige(anchor); else marks();
      return;
    }
    // Klick in den Tooltip lässt ihn offen (scrollen am Handy); irgendwo sonst schließt er
    if (t?.closest?.('[data-inv="tip"]')) return;
    if (pinned || current) klare();
  };

  const onOver = (ev: Event) => {
    const t = ev.target as Element | null;
    const anchor = findeAnker(t);
    if (!anchor) return;
    if (pinned && pinned !== anchor) return;
    hovered = anchor;
    if (!pinned && current !== anchor) zeige(anchor);
  };
  const onOut = (ev: Event) => {
    if (pinned || !hovered) return;
    const t = ev.target as Element | null;
    const from = findeAnker(t);
    if (from !== hovered) return;
    const rel = (ev as MouseEvent).relatedTarget as Element | null;
    if (rel && hovered.contains(rel)) return;
    hovered = null;
    verstecke();
  };
  const onFocusIn = (ev: Event) => {
    const anchor = findeAnker(ev.target as Element | null);
    if (anchor && !pinned && current !== anchor) { hovered = anchor; zeige(anchor); }
  };
  const onFocusOut = (ev: Event) => {
    if (pinned) return;
    const anchor = findeAnker(ev.target as Element | null);
    if (anchor && anchor === hovered) { hovered = null; verstecke(); }
  };
  const onKey = (ev: KeyboardEvent) => {
    if (zu || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key !== 'Escape' && ev.key !== 'x' && ev.key !== 'X') return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.key === 'Escape' && (pinned || current)) klare(); else { tapSound(0.9); opts.close(); }
  };
  const onResize = () => { if (current) place(current); };

  o.addEventListener('click', onClick);
  o.addEventListener('mouseover', onOver);
  o.addEventListener('mouseout', onOut);
  o.addEventListener('focusin', onFocusIn);
  o.addEventListener('focusout', onFocusOut);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);

  return () => {
    zu = true;
    o.removeEventListener('click', onClick);
    o.removeEventListener('mouseover', onOver);
    o.removeEventListener('mouseout', onOut);
    o.removeEventListener('focusin', onFocusIn);
    o.removeEventListener('focusout', onFocusOut);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    if (current) { current = null; marks(); }

  };
}
