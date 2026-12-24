/** Die GM-Seite „Namensliste“ (Gespräch 5): Lowkeys 30 Namen für kommende Aliens als Plätze – Nummer, Name, Klang-Charakter, „vergeben an …“
 * oder „frei“ – und die Konzeptkarte eines Namens mit Konzept (zuerst der Gwobbler).
 *
 * Der Weg hinein: Lobby → Schriftzug halten → Code → GM-Bereich → Kachel „Namensliste“. Der Bereich baut die Seite in sein eigenes Blatt (wie den
 * Bosseditor) und kommt beim „Zurück“ von selbst wieder. Nur der Game Master sieht diese Seite; der UMA-Dex der Spieler zeigt die freien Plätze nur
 * verdeckt als „???“.
 *
 * Daten: src/game/namen.ts (die Liste, nachreichen dort), src/game/konzepte.ts (die Konzepte). Die Namen der Arten im Spiel kommen aus `SPECIES`
 * (data.ts), die Bilder aus den Porträts der HUD (`art.species`); ohne sie steht ein Farbpunkt da. Freie Plätze zeigen eine Silhouette in der
 * Farbe ihres Klangs. Die Teile eines Konzepts werden beim Zeichnen in der Werkstatt gesucht (src/game/aliens.ts `MODS`, nur gelesen): gibt es
 * eins mit dem Namen schon, steht „in der Werkstatt“ und sein echter Text da.
 *
 * Handy zuerst: am Handy eine Spalte (Bild links, Name, Klang, Status), am Rechner ein Raster aus Karten. Ein Tipp auf einen Platz öffnet seine
 * Karte (Esc oder „Zur Namensliste“ schließt sie wieder). Gebaut mit dem Baukasten (src/ui/gmseite.ts), Look: gmnamen.css (Präfix gn-). */
import type { Portraits } from './icons.ts';
import { SPECIES, type Species, type SpeciesDef } from '../game/data.ts';
import { MODS, SLOT_NAMES } from '../game/aliens.ts';
import { NAMEN, NAMEN_AUSSER, freiePlaetze, platz, type NamenForm, type NamenPlatz } from '../game/namen.ts';
import { konzept, type Konzept, type KonzeptWerte, type SkizzenFarben } from '../game/konzepte.ts';
import type { GmDeps } from './gm.ts';
import { chev, choice, de, esc, seite, type Seite } from './gmseite.ts';
import './gmnamen.css';

export interface GmNamenDeps extends GmDeps {
  /** die Bilder der Arten (die Porträts der HUD); ohne sie steht ein Farbpunkt da */
  art?: Pick<Portraits, 'species'>;
}

export const NAMEN_FARBE = '#d89aff';
type Filter = 'alle' | 'frei' | 'vergeben';
const FILTER: readonly (readonly [Filter, string])[] = [['alle', 'Alle'], ['frei', 'Frei'], ['vergeben', 'Vergeben']];
/** solange das Spiel offen ist: der Filter des letzten Besuchs */
let lastFilter: Filter = 'alle';

// ---------------------------------------------------------------- Silhouetten der freien Plätze (64 × 64)
const RUMPF = '#1a0b2e';
const stachelKranz = (cx: number, cy: number, n: number, ro: number, ri: number) => {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? ri : ro;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
};
/** je Form: der Leib (Pfad), Linien darauf, die Augen [x, y, r] */
const FORMEN: Record<NamenForm, { leib: string; linien?: string; augen: readonly (readonly [number, number, number])[] }> = {
  wabbel: {
    leib: 'M14 53C7 52 8 44 12 39C13 27 21 17 32 15C43 17 51 27 52 39C56 44 57 52 50 53C47 56 44 52 41 55C38 57 35 52 32 55C29 57 26 52 23 55C20 56 17 54 14 53Z',
    linien: 'M30 15C30 10 34 8 36 11',
    augen: [[26, 32, 4.2], [38.5, 30, 3]],
  },
  panzer: {
    leib: 'M7 46C7 29 18 17 32 17C46 17 57 29 57 46ZM23 46H41V50A9 9 0 0 1 23 50Z',
    linien: 'M19 22L23 46M32 17V46M45 22L41 46M10 36H54',
    augen: [[28, 50, 2.2], [36, 50, 2.2]],
  },
  schweber: {
    leib: 'M32 11A15 15 0 1 1 31.9 11Z',
    linien: 'M22 39C19 46 25 50 20 58M32 41C31 48 36 52 32 60M42 39C45 46 39 50 44 58M9 26C14 20 50 20 55 26',
    augen: [[26.5, 25, 3.4], [37.5, 25, 3.4]],
  },
  massig: {
    leib: 'M11 55C5 40 9 23 21 16C27 12 37 12 43 16C55 23 59 40 53 55ZM11 34C2 38 2 50 7 55H13ZM53 34C62 38 62 50 57 55H51Z',
    linien: 'M21 26L28 29M43 26L36 29',
    augen: [[25, 32, 2.6], [39, 32, 2.6]],
  },
  krabbler: {
    leib: 'M32 25C42 25 49 31 49 37C49 43 42 48 32 48C22 48 15 43 15 37C15 31 22 25 32 25Z',
    linien: 'M18 32L6 26L3 34M17 39L5 41L3 49M21 45L13 53L15 59M46 32L58 26L61 34M47 39L59 41L61 49M43 45L51 53L49 59M27 26L24 17M37 26L40 17',
    augen: [[24, 16, 3.2], [40, 16, 3.2]],
  },
  klein: {
    leib: 'M32 28A13 13 0 1 1 31.9 28Z',
    linien: 'M27 30L22 18M37 30L42 18',
    augen: [[27, 40, 4.6], [37, 40, 4.6], [22, 17, 2.2], [42, 17, 2.2]],
  },
  kantig: {
    leib: 'M32 7L51 21L55 45L41 57H23L9 45L13 21Z',
    linien: 'M32 7L30 28L13 21M30 28L51 21M30 28L23 57M30 28L41 57',
    augen: [[24, 36, 2.4], [39, 35, 2.4]],
  },
  stachel: {
    leib: stachelKranz(32, 35, 11, 27, 15),
    augen: [[27, 34, 3.2], [37, 34, 3.2]],
  },
  geist: {
    leib: 'M15 57V30C15 17 23 9 32 9C41 9 49 17 49 30V57L43.5 51L38 57L32 51L26 57L20.5 51Z',
    linien: 'M15 30C20 25 26 24 32 26C38 24 44 25 49 30',
    augen: [[26, 35, 2.4], [38, 35, 2.4]],
  },
  blitz: {
    leib: 'M32 24A13 13 0 1 1 31.9 24Z',
    linien: 'M25 26L20 16L26 17L21 5M39 26L44 16L38 17L43 5M45 41L55 44L50 48L60 52M19 41L9 44L14 48L4 52',
    augen: [[27, 37, 3], [37.5, 36, 3]],
  },
};
/** die Silhouette eines freien Platzes: dunkler Leib mit Rand und Augen in der Farbe des Klangs */
export function silhouette(form: NamenForm, farbe: string, cls = 'gn-sil'): string {
  const f = FORMEN[form];
  return `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" style="--k:${farbe}">
    <ellipse cx="32" cy="59" rx="20" ry="3.4" fill="rgba(0,0,0,0.35)"/>
    <path d="${f.leib}" fill="${RUMPF}" stroke="${farbe}" stroke-width="2" stroke-linejoin="round"/>
    ${f.linien ? `<path d="${f.linien}" fill="none" stroke="${farbe}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity="0.75"/>` : ''}
    ${f.augen.map(([x, y, r]) => `<circle class="gn-eye" cx="${x}" cy="${y}" r="${r}" fill="${farbe}"/>`).join('')}
  </svg>`;
}
/** das Zeichen der Seite und ihrer Kachel im GM-Bereich: ein Wabbel-Schatten in Lila */
export const namenIcon = (cls = 'ico') => silhouette('wabbel', NAMEN_FARBE, cls);

// ---------------------------------------------------------------- die Skizze des Gwobblers (gezeichnet, im Look des Spiels: dicke dunkle Ränder, Glanz)
const RAND = '#2a0c38';
export function gwobblerSkizze(c: SkizzenFarben, label = 'Skizze: Gwobbler'): string {
  const v = `--gb:${c.body};--gl:${c.light};--gc:${c.core};--ge:${c.eye};--gm:${c.mouth}`;
  const leib = 'M44 184C30 172 34 150 42 136C50 106 70 86 92 78C96 62 108 52 120 54C134 52 144 62 146 76C176 86 198 112 202 140C206 158 204 176 194 184Q186 194 176 186Q166 195 156 186Q144 196 132 186Q120 195 108 186Q96 195 86 186Q74 194 64 186Q54 192 44 184Z';
  const extra = c.extra === 'steine'
    ? `<path d="M84 150l12-8 13 5-2 14-15 4-9-7Z" fill="#8a7a66" stroke="${RAND}" stroke-width="2.5" stroke-linejoin="round"/><path d="M148 156l10-6 10 6-3 11-12 1Z" fill="#a08c72" stroke="${RAND}" stroke-width="2.5" stroke-linejoin="round"/><path d="M110 164l8-4 8 5-3 8h-10Z" fill="#7a6a58" stroke="${RAND}" stroke-width="2.5" stroke-linejoin="round"/>`
    : c.extra === 'gift'
      ? `<circle cx="92" cy="156" r="7" fill="#d8ff4a" opacity="0.9"/><circle cx="156" cy="152" r="9" fill="#d8ff4a" opacity="0.85"/><circle cx="104" cy="170" r="4.5" fill="#f0ff9a"/><circle cx="150" cy="148" r="3" fill="#fff"/>`
      : c.extra === 'krone'
        ? `<path d="M106 120l4-16 8 10 6-14 6 14 8-10 4 16Z" fill="#ffd84a" stroke="${RAND}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="124" cy="113" r="2.6" fill="#ff4a7a"/>`
        : `<ellipse cx="92" cy="160" rx="7" ry="5" fill="#8f86a0" stroke="${RAND}" stroke-width="2"/><ellipse cx="104" cy="168" rx="4.5" ry="3.5" fill="#a69cb6" stroke="${RAND}" stroke-width="2"/><path d="M146 158c4-9 16-9 18 0Z" fill="#ffb4a0" stroke="${RAND}" stroke-width="2"/><rect x="152" y="158" width="6" height="8" rx="2" fill="#fff0e0" stroke="${RAND}" stroke-width="2"/><circle cx="160" cy="140" r="6" fill="none" stroke="#fff" stroke-width="2" opacity="0.7"/>`;
  return `<svg class="gn-skizze" viewBox="0 0 240 214" role="img" aria-label="${esc(label)}" style="${v}">
    <defs>
      <radialGradient id="gn-gw-g" cx="44%" cy="38%" r="70%"><stop offset="0" style="stop-color:var(--gl)"/><stop offset="0.55" style="stop-color:var(--gb)"/><stop offset="1" style="stop-color:var(--gb)"/></radialGradient>
      <linearGradient id="gn-gw-s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="${RAND}" stop-opacity="0"/><stop offset="1" stop-color="${RAND}" stop-opacity="0.42"/></linearGradient>
      <radialGradient id="gn-gw-k" cx="38%" cy="34%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity="0.35"/><stop offset="0.35" style="stop-color:var(--gc)"/><stop offset="1" style="stop-color:var(--gc)"/></radialGradient>
    </defs>
    <ellipse cx="122" cy="192" rx="86" ry="11" fill="rgba(8,2,20,0.45)"/>
    <ellipse cx="34" cy="195" rx="30" ry="4.5" style="fill:var(--gl)" opacity="0.35"/>
    <ellipse cx="14" cy="196" rx="8" ry="2.5" style="fill:var(--gl)" opacity="0.25"/>
    <g class="gn-wob">
      <path d="M44 132C26 128 18 146 30 153C38 157 46 151 48 145" style="fill:var(--gb)" stroke="${RAND}" stroke-width="4.5" stroke-linejoin="round"/>
      <path d="M198 128C216 122 226 140 214 148C206 153 198 147 196 140" style="fill:var(--gb)" stroke="${RAND}" stroke-width="4.5" stroke-linejoin="round"/>
      <path d="${leib}" fill="url(#gn-gw-g)" fill-opacity="0.9" stroke="${RAND}" stroke-width="5" stroke-linejoin="round"/>
      <path d="${leib}" fill="url(#gn-gw-s)"/>
      <g opacity="0.8">
        <circle cx="124" cy="142" r="22" fill="url(#gn-gw-k)"/>
        <circle cx="117" cy="135" r="5" fill="#fff" opacity="0.35"/>
        ${extra}
      </g>
      <circle cx="170" cy="92" r="10" style="fill:var(--gl)" stroke="${RAND}" stroke-width="3.5"/><circle cx="167" cy="89" r="3" fill="#fff"/>
      <circle cx="186" cy="110" r="7.5" style="fill:var(--gl)" stroke="${RAND}" stroke-width="3.5"/><circle cx="184" cy="108" r="2.2" fill="#fff"/>
      <circle cx="158" cy="78" r="5.5" style="fill:var(--gl)" stroke="${RAND}" stroke-width="3"/>
      <path d="M108 64L92 38M132 60L146 42" stroke="${RAND}" stroke-width="13" stroke-linecap="round"/>
      <path d="M108 64L92 38M132 60L146 42" style="stroke:var(--gb)" stroke-width="7" stroke-linecap="round"/>
      <circle cx="90" cy="32" r="17" style="fill:var(--ge)" stroke="${RAND}" stroke-width="4.5"/>
      <circle cx="95" cy="35" r="7.5" fill="#1a0a20"/><circle cx="86" cy="26" r="3.6" fill="#fff"/>
      <circle cx="148" cy="38" r="12" style="fill:var(--ge)" stroke="${RAND}" stroke-width="4"/>
      <circle cx="143" cy="41" r="5" fill="#1a0a20"/><circle cx="145" cy="33" r="2.4" fill="#fff"/>
      <path d="M96 106C108 126 142 128 158 102C146 110 112 114 96 106Z" style="fill:var(--gm)" stroke="${RAND}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M114 112l4 7 4-6" fill="#fff" stroke="${RAND}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M144 116C146 126 141 132 144 140" fill="none" style="stroke:var(--gl)" stroke-width="3" stroke-linecap="round" opacity="0.9"/>
      <circle cx="144" cy="143" r="3.6" style="fill:var(--gl)" opacity="0.9"/>
      <ellipse cx="86" cy="100" rx="8" ry="4.5" fill="#ff8ac0" opacity="0.45"/><ellipse cx="166" cy="98" rx="7" ry="4" fill="#ff8ac0" opacity="0.45"/>
      <path d="M66 118C70 102 80 90 92 85" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round" opacity="0.65"/>
      <circle cx="62" cy="132" r="3.4" fill="#fff" opacity="0.6"/>
      <path d="M110 46C116 41 126 41 132 46" fill="none" style="stroke:var(--gl)" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
      <path d="M104 40C114 32 128 32 138 40" fill="none" style="stroke:var(--gl)" stroke-width="2.5" stroke-linecap="round" opacity="0.4"/>
    </g>
    <circle cx="214" cy="178" r="4" style="fill:var(--gl)" opacity="0.7"/><circle cx="224" cy="170" r="2.5" style="fill:var(--gl)" opacity="0.5"/>
  </svg>`;
}

// ---------------------------------------------------------------- die Seite
/** Baut die Seite in `root` (das Blatt des GM-Bereichs) und gibt zurück, was alles beendet, was sie begonnen hat. */
export function mountGmNamen(root: HTMLElement, d: GmNamenDeps): () => void {
  const ui = {
    filter: lastFilter,
    /** die offene Karte: die Nummer des Platzes (null: die Liste) */
    offen: null as number | null,
    /** die Variante in der Skizze (-1: Standard) */
    variante: -1,
    /** der Scrollstand der Liste, solange eine Karte offen ist */
    listTop: 0,
  };
  let S: Seite | null = null;
  root.classList.add('gm-beg', 'gm-namen');

  const spName = (sp: Species) => (SPECIES[sp] as SpeciesDef | undefined)?.name ?? sp;
  const spColour = (sp: Species) => (SPECIES[sp] as SpeciesDef | undefined)?.colour ?? NAMEN_FARBE;
  const pic = (sp: Species, cls = 'gn-face') => {
    const url = d.art?.species?.[sp];
    return url ? `<img class="gb-face ${cls}" src="${esc(url)}" alt="" style="--c:${spColour(sp)}">` : `<i class="gb-face gb-nopic ${cls}" style="--c:${spColour(sp)}" aria-hidden="true"></i>`;
  };
  const bild = (p: NamenPlatz, cls = 'gn-face') => (p.art ? pic(p.art, cls) : `<span class="gn-silbox ${cls}" style="--k:${p.farbe}">${silhouette(p.form, p.farbe)}</span>`);
  /** heißt die Art im Spiel schon so? */
  const imSpiel = (name: string, sp: Species) => {
    const jetzt = spName(sp);
    return jetzt === name ? '<small class="gn-ok">im Spiel so benannt</small>' : `<small class="gn-alt">im Spiel noch „${esc(jetzt)}“</small>`;
  };

  /** die Werkstatt-Mutationen, deren Pate dieser Name ist (src/game/aliens.ts `MODS[].pate`, nur gelesen) */
  const paten = (p: NamenPlatz) => MODS.filter((m) => (m as { pate?: string }).pate === p.name);
  const pateChip = (p: NamenPlatz) => { const ms = paten(p); return ms.length ? `<span class="gn-pate">Pate für ${ms.map((m) => esc(m.name)).join(', ')}</span>` : ''; };

  // ------------------------------------------------------------ die Liste
  const slot = (p: NamenPlatz) => {
    const k = konzept(p.konzept), fest = !!p.art;
    const status = fest ? `<span class="gn-st on"><i aria-hidden="true"></i>vergeben an ${esc(spName(p.art!))}</span>` : '<span class="gn-st"><i aria-hidden="true"></i>frei</span>';
    return `<li><button type="button" class="gn-slot${fest ? ' fest' : ''}${k ? ' konzept' : ''}" data-act="platz" data-v="${p.nr}" style="--k:${fest ? spColour(p.art!) : p.farbe}" aria-label="Platz ${p.nr}: ${esc(p.name)}, ${esc(p.klang)}, ${fest ? `vergeben an ${esc(spName(p.art!))}` : 'frei'}${k ? ', Konzept öffnen' : ''}">
      <span class="gn-nr" aria-hidden="true">${p.nr}</span>
      ${bild(p)}
      <span class="gn-txt"><b>${esc(p.name)}</b><small>${esc(p.klang)}</small>${status}${pateChip(p)}</span>
      ${k ? '<em class="gn-tag">Konzept</em>' : ''}${chev()}
    </button></li>`;
  };
  const liste = () => {
    const frei = freiePlaetze().length, alle = NAMEN.length, konz = NAMEN.filter((p) => konzept(p.konzept)).length;
    const zeigen = NAMEN.filter((p) => (ui.filter === 'frei' ? !p.art : ui.filter === 'vergeben' ? !!p.art : true));
    return `<section class="gb-card gn-card"><div class="gb-in">
        <div class="gn-sum">
          <span><b>${alle}</b><small>Namen</small></span><span class="on"><b>${alle - frei}</b><small>vergeben</small></span>
          <span><b>${frei}</b><small>frei</small></span><span class="kz"><b>${konz}</b><small>Konzept${konz === 1 ? '' : 'e'}</small></span>
        </div>
        <p class="gb-hint">Lowkeys Namen für kommende Aliens, nach dem Klang. Tippe einen Platz an: seine Karte. Spieler sehen im UMA-Dex nur verdeckte „???“-Plätze.</p>
      </div></section>
      <section class="gb-card gn-card"><div class="gb-in"><div class="gb-sec">
        <h4>Schon vergeben <small>außerhalb der Liste</small></h4>
        <ul class="gn-extra">${NAMEN_AUSSER.map((n) => `<li style="--k:${spColour(n.art)}">${pic(n.art)}<span class="gn-txt"><b>${esc(n.name)}</b>${imSpiel(n.name, n.art)}</span></li>`).join('')}</ul>
      </div></div></section>
      ${choice('filter', 'filter', ui.filter, FILTER, 'Welche Plätze', 'gn-filter')}
      ${zeigen.length ? `<ul class="gn-grid" aria-label="Namensliste">${zeigen.map(slot).join('')}</ul>` : '<p class="gb-hint gn-leer">Hier ist gerade nichts.</p>'}
      <p class="gn-note">Neue Namen reicht Lowkey nach: eine Zeile in <code>src/game/namen.ts</code>. Wird ein Name vergeben, zeigt der Platz das Bild der Art.</p>`;
  };

  // ------------------------------------------------------------ eine Karte
  const zurueck = '<button type="button" class="gb-btn gn-back" data-act="zu"><span aria-hidden="true">‹</span> Zur Namensliste</button>';
  const karte = (p: NamenPlatz) => {
    const k = konzept(p.konzept);
    if (k) return konzeptKarte(p, k);
    const fest = !!p.art;
    const sp = p.art ? (SPECIES[p.art] as SpeciesDef | undefined) : undefined;
    return `${zurueck}
      <section class="gb-card gn-card gn-one" style="--k:${fest ? spColour(p.art!) : p.farbe}"><div class="gb-in">
        <div class="gn-hero">${fest ? pic(p.art!, 'gn-big') : `<span class="gn-silbox gn-big" style="--k:${p.farbe}">${silhouette(p.form, p.farbe)}</span>`}
          <div class="gn-htxt"><span class="gn-nrbig">#${p.nr}</span><b>${esc(p.name)}</b><small>${esc(p.klang)}</small>
            ${fest ? `<span class="gn-st on"><i aria-hidden="true"></i>vergeben an ${esc(spName(p.art!))}</span>` : '<span class="gn-st"><i aria-hidden="true"></i>frei</span>'}</div></div>
        ${sp ? `<div class="gn-vals">${wertChip('Leben', de(sp.hp, 0))}${wertChip('Schaden', de(sp.dmg, 0))}${wertChip('Tempo', de(sp.speed))}${wertChip('Reichweite', de(sp.range))}</div>
          <p class="gb-hint">Die Werte im Spiel jetzt; ändern im Monster-Regler.</p>`
          : '<p class="gn-note">Noch kein Konzept. Lowkey kann sich eins wünschen – die Silhouette zeigt nur die Richtung, die der Klang verspricht.</p>'}
        ${paten(p).map((m) => `<div class="gn-part da" style="--k:${m.colour}"><span class="gn-slotname">Pate für die Mutation · ${esc(SLOT_NAMES[m.slot])}</span><span class="gn-pname"><b>${esc(m.name)}</b><em class="gn-in">in der Werkstatt</em></span><span class="gn-ptext">${esc(m.text)}</span></div>`).join('')}
      </div></section>`;
  };
  const wertChip = (label: string, wert: string) => `<span class="gn-val"><small>${label}</small><b>${wert}</b></span>`;

  /** ein Wert des Konzepts gegen die Arten im Spiel: eine Schiene mit allen, darunter alle Zahlen der Reihe nach */
  const vergleich = (label: string, key: keyof KonzeptWerte, w: KonzeptWerte, digits: number) => {
    const arten = (Object.keys(SPECIES) as Species[]).map((sp) => ({ name: spName(sp), v: SPECIES[sp][key as keyof SpeciesDef] as number, c: spColour(sp), ich: false }));
    const alle = [...arten, { name: 'Gwobbler', v: w[key], c: NAMEN_FARBE, ich: true }].filter((a) => Number.isFinite(a.v)).sort((a, b) => a.v - b.v);
    const max = Math.max(...alle.map((a) => a.v)) * 1.08 || 1;
    const x = (v: number) => `${((v / max) * 100).toFixed(1)}%`;
    return `<div class="gn-cmp"><div class="gn-cmph"><span>${label}</span><b>${de(w[key], digits)}</b></div>
      <div class="gn-rail" aria-hidden="true">${alle.map((a) => `<i class="${a.ich ? 'ich' : ''}" style="left:${x(a.v)};--k:${a.c}"></i>`).join('')}</div>
      <p class="gn-order">${alle.map((a) => (a.ich ? `<b>${esc(a.name)} ${de(a.v, digits)}</b>` : `${esc(a.name)} ${de(a.v, digits)}`)).join(' · ')}</p></div>`;
  };
  const konzeptKarte = (p: NamenPlatz, k: Konzept) => {
    const farben = ui.variante >= 0 ? k.varianten[ui.variante]?.farben ?? k.skizze : k.skizze;
    const varOpts: (readonly [string, string])[] = [['-1', 'Standard'], ...k.varianten.map((v, i) => [String(i), v.name.replace(`-${k.name}`, '')] as const)];
    const varName = ui.variante >= 0 ? k.varianten[ui.variante]?.name ?? k.name : k.name;
    const teil = (t: Konzept['teile'][number]) => {
      const m = MODS.find((x) => x.name.toLowerCase() === t.name.toLowerCase());
      return `<li class="gn-part${m ? ' da' : ''}" style="--k:${m?.colour ?? NAMEN_FARBE}">
        <span class="gn-slotname">${esc(SLOT_NAMES[t.slot])}</span>
        <span class="gn-pname"><b>${esc(t.name)}</b>${m ? '<em class="gn-in">in der Werkstatt</em>' : '<em>Vorschlag</em>'}</span>
        <span class="gn-ptext">${esc(m ? m.text : t.text)}</span>
        ${!m && t.von ? `<small class="gn-pvor">${esc(t.von)}</small>` : ''}
      </li>`;
    };
    return `${zurueck}
      <section class="gb-card gn-card gn-konzept" style="--k:${NAMEN_FARBE}"><div class="gb-in">
        <div class="gn-khead">
          <button type="button" class="gn-stage" data-act="wob" aria-label="Skizze anstupsen">${gwobblerSkizze(farben, `Skizze: ${varName}`)}<span class="gn-skl">Skizze · ${esc(varName)}</span></button>
          <div class="gn-ktxt">
            <span class="gn-nrbig">#${p.nr} · ${esc(k.typ)}</span>
            <h2>${esc(k.name)}</h2>
            <small class="gn-klang">${esc(k.klang)}</small>
            <span class="gn-st"><i aria-hidden="true"></i>frei · erstes Konzept, noch nicht im Spiel</span>
            <p>${esc(k.kurz)}</p>
            ${choice('var', 'var', String(ui.variante), varOpts, 'Variante in der Skizze', 'gn-varsel')}
          </div>
        </div>
      </div></section>

      <section class="gb-card gn-card"><div class="gb-in"><div class="gb-sec">
        <h4>Aussehen</h4>
        <p class="gn-p">${esc(k.silhouette)}</p>
        <ul class="gn-swatches">${k.farben.map((f) => `<li><i style="--k:${f.hex}" aria-hidden="true"></i>${esc(f.name)}</li>`).join('')}</ul>
        <ul class="gn-bul">${k.merkmale.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
      </div></div></section>

      <section class="gb-card gn-card"><div class="gb-in"><div class="gb-sec">
        <h4>Bewegungen</h4>
        <ul class="gn-moves">${k.bewegungen.map((b) => `<li><b>${esc(b.name)}</b><span>${esc(b.text)}</span></li>`).join('')}</ul>
      </div></div></section>

      <section class="gb-card gn-card"><div class="gb-in"><div class="gb-sec">
        <h4>Kampfrolle <small>und Zahlen-Vorschlag</small></h4>
        <p class="gn-p">${esc(k.rolle)}</p>
        <div class="gn-vals">${wertChip('Leben', de(k.werte.hp, 0))}${wertChip('Schaden', de(k.werte.dmg, 0))}${wertChip('Tempo', de(k.werte.speed))}${wertChip('Reichweite', de(k.werte.range))}${wertChip('Angriffspause', `${de(k.werte.cd, 1)} s`)}${wertChip('Größe', de(k.werte.r))}${wertChip('Erfahrung', de(k.werte.xp, 0))}</div>
        <div class="gn-cmps">${vergleich('Leben', 'hp', k.werte, 0)}${vergleich('Schaden', 'dmg', k.werte, 0)}${vergleich('Tempo', 'speed', k.werte, 2)}${vergleich('Reichweite', 'range', k.werte, 2)}</div>
        <ul class="gn-bul">${k.werteWarum.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
        <p class="gn-p"><b>Beute:</b> ${esc(k.beute)}</p>
      </div></div></section>

      <section class="gb-card gn-card gn-spezial"><div class="gb-in"><div class="gb-sec">
        <h4>Spezial: ${esc(k.spezial.name)}</h4>
        <p class="gn-p">${esc(k.spezial.text)}</p>
        <p class="gn-zahlen">${esc(k.spezial.zahlen)}</p>
      </div></div></section>

      <section class="gb-card gn-card"><div class="gb-in"><div class="gb-sec">
        <h4>Sechs Eigenschaften <small>Teile für die Werkstatt</small></h4>
        <ul class="gn-parts">${k.teile.map(teil).join('')}</ul>
      </div></div></section>

      <section class="gb-card gn-card"><div class="gb-in"><div class="gb-sec">
        <h4>Varianten</h4>
        <ul class="gn-vars">${k.varianten.map((v, i) => `<li><button type="button" class="gn-var${ui.variante === i ? ' sel' : ''}" data-act="var" data-v="${i}" aria-pressed="${ui.variante === i}" style="--k:${v.farben.body}"><i aria-hidden="true"></i><span><b>${esc(v.name)}</b><small>${esc(v.text)}</small></span></button></li>`).join('')}</ul>
        <p class="gn-p">${esc(k.gebiete)}</p>
        <p class="gn-p"><b>Klänge:</b> ${esc(k.klaenge)}</p>
      </div></div></section>
      <p class="gn-note">Ausführlich: <code>docs/aufgaben/kreaturen/${esc(k.id)}.md</code>. Noch spielt nichts davon mit – erst wenn Lowkey Ja sagt, wird der ${esc(k.name)} gebaut.</p>
      ${zurueck}`;
  };

  const wob = () => {
    const g = root.querySelector('.gn-skizze');
    if (!g) return;
    g.classList.remove('wob');
    void (g as unknown as HTMLElement).getBoundingClientRect?.();
    g.classList.add('wob');
  };
  const oeffne = (nr: number, el: Element) => {
    const p = platz(nr);
    if (!p || !S) return;
    ui.listTop = S.body.scrollTop;
    ui.offen = nr;
    ui.variante = -1;
    d.audio.play('reveal', 0.35, konzept(p.konzept) ? 1.0 : 1.2);
    S.spark(el, p.art ? spColour(p.art) : p.farbe);
    S.render();
    S.body.scrollTop = 0;
    (root.querySelector('.gn-back') as HTMLElement | null)?.focus?.({ preventScroll: true });
    if (konzept(p.konzept)) S.later(60, wob);
  };
  const schliesse = () => {
    if (!S || ui.offen === null) return;
    const nr = ui.offen;
    ui.offen = null;
    S.render();
    S.body.scrollTop = ui.listTop;
    (root.querySelector(`[data-act="platz"][data-v="${nr}"]`) as HTMLElement | null)?.focus?.({ preventScroll: true });
  };

  S = seite(root, d, {
    colour: NAMEN_FARBE,
    icon: namenIcon('ico gn-ico'),
    title: 'Namensliste',
    lead: 'Lowkeys Namen für kommende Aliens: welcher Platz vergeben ist, welcher frei – und die ersten Konzepte.',
    line: `Namensliste · ${NAMEN.length} Plätze · ${freiePlaetze().length} frei`,
  }, {
    draw() {
      const p = ui.offen !== null ? platz(ui.offen) : undefined;
      return p ? karte(p) : liste();
    },
    act(a, el) {
      switch (a) {
        case 'platz': oeffne(Number(el.dataset.v), el); return;
        case 'zu': d.audio.play('tap', 0.6, 0.9); schliesse(); return;
        case 'filter': {
          const v = (el.dataset.v ?? 'alle') as Filter;
          if (v === ui.filter) return;
          d.audio.play('tap', 0.6, 1.05);
          ui.filter = lastFilter = v;
          S?.render();
          return;
        }
        case 'var': {
          const v = Number(el.dataset.v);
          const next = ui.variante === v && v >= 0 ? -1 : v;
          if (next === ui.variante) return;
          ui.variante = next;
          d.audio.play('tap', 0.65, 0.8 + (next + 1) * 0.12);
          S?.render();
          wob();
          return;
        }
        case 'wob':
          d.audio.play('tap', 0.55, 0.62);
          wob();
          return;
      }
    },
    escape() {
      // eine offene Karte schließt Esc zuerst (true: die Seite bleibt; der Baukasten zeichnet noch einmal, Scrollstand und Fokus bleiben)
      if (ui.offen === null) return false;
      schliesse();
      return true;
    },
  });

  return () => {
    S?.stop();
    root.classList.remove('gm-beg', 'gm-namen');
  };
}
