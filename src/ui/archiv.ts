/** Runde 3, Phase 3/3: das Forschungsarchiv der Lobby – ein außerirdisches Feldbuch mit zwei Kapiteln, Kreaturen und Mutationen.
 *
 * Aufbau (Handy zuerst): oben der Weg zurück (wie die Lobby-Seiten, src/ui/lobbyseiten.css), darunter der Buchkopf mit dem Gesamtstand und
 * den zwei Reitern; dann die Übersicht als Raster aus Präparat-Rahmen. Ein Eintrag schlägt sein Blatt auf: Tafel mit Abbildung, Zähler,
 * Forschungsbalken mit den Meilensteinen und je Meilenstein ein Abschnitt (offen oder noch verschlossen). Unbekanntes steht als Silhouette.
 * Die Logik (Zählen, Meilensteine, „Neu“) ist src/game/archiv.ts; die Bilder src/ui/archivbilder.ts (je Eintrag EINMAL gerendert, nach und
 * nach – ein Bild je Takt, damit das Handy nicht stockt).
 *
 * Bedienung: Reiter, Eintrag antippen, „Übersicht“, ‹ › (auch ←/→), Esc (Blatt → Übersicht → Lobby), Tippen neben das Buch → Lobby.
 * `archivHtml`/`blattHtml` sind reine Texte (tools/archiv-check.mts prüft sie und den Ablauf auf tools/minidom.mts).
 * Der Punkt an der Lobby-Kachel: `archivPunkt` (ein Lobby-Plug-in, src/ui/lobby.ts). */
import type { Audio } from '../audio/audio.ts';
import { BASE_SPECIES, ELEMENTS, MUTATION_SLOT_NAMES, PARTS, type PartId, type Species } from '../game/data.ts';
import { ANGRIFF_ART, MONSTER_MUTATIONEN, SETS, SYNERGIEN, herkunftName, theorieStand } from '../game/monsterMutations.ts';
import { gradFuer, gradNaechster } from '../game/augment.ts';
import {
  ARCHIV_MEILENSTEINE, ARTEN_IDS, MUTATION_IDS, MUTATION_STUFEN, archivStand, artVon, artZahl, fortschritt, istNeu, kreatur, kreaturBekannt,
  markiereGelesen, mZahl, modsMitText, mutationBekannt, mutationHerkunft, mutationStufen, naechsterMeilenstein, neueEintraege, schluessel,
  stufenErreicht, type ArchivStand, type KreaturId, type Meilenstein, type MutationId,
} from '../game/archiv.ts';
import { archivBild } from './archivbilder.ts';
import type { Portraits } from './icons.ts';
import { chevron } from './lobbyicons.ts';
import type { LobbyView } from './lobby.ts';
import type { UiFx } from './uivfx/fx.ts';
import './archiv.css';

export type ArchivTab = 'kreaturen' | 'mutationen' | 'theorie';
/** die Farbe des Archivs (= Farbe der Lobby-Kachel) */
export const ARCHIV_FARBE = '#52f0c8';
/** die Kachel der Lobby, die das Archiv öffnet (früher die Vorschau „UMA-Dex“) */
export const ARCHIV_KACHEL = 'uma';

export interface ArchivDeps {
  audio: Pick<Audio, 'play'> & Partial<Pick<Audio, 'context' | 'unlock'>>;
  fx: UiFx;
  /** die Porträts des Spiels (null: nur Skizzen) */
  art: Pick<Portraits, 'speciesWith' | 'species' | 'part'> | null;
  /** zurück in die Lobby */
  back(): void;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
const nice = (n: number) => n.toLocaleString('de-DE');
const pct = (k: number) => `${Math.round(k * 100)} %`;
const nr = (i: number) => String(i + 1).padStart(2, '0');
const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

// ---------------------------------------------------------------- Zeichnungen
/** ein organisches Ornament: Ranke mit Zellbläschen (Ecken des Buchs, Trenner) */
const RANKE = '<svg class="arc-ranke" viewBox="0 0 120 40" aria-hidden="true"><path d="M2 30C18 30 22 8 40 10S58 34 76 30 98 6 118 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M40 10c-4-6 2-9 6-6M76 30c4 6 10 3 8-2M58 22c-6 2-7 8-2 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".7"/><circle cx="22" cy="18" r="3.2" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="22" cy="18" r="1" fill="currentColor"/><circle cx="96" cy="16" r="4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="97" cy="15" r="1.3" fill="currentColor"/><circle cx="60" cy="32" r="2" fill="currentColor" opacity=".6"/></svg>';
/** Zellkern-Siegel im Kopf */
const SIEGEL = '<svg class="arc-siegel" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 4"/><path d="M32 12c11 0 19 9 19 20S43 52 32 52 13 43 13 32s8-20 19-20Z" fill="currentColor" opacity=".16"/><path d="M22 24c4-6 16-6 20 0M20 38c6 6 18 6 24 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="32" cy="31" r="6.5" fill="currentColor" opacity=".55"/><circle cx="30" cy="29" r="2" fill="#fff" opacity=".8"/></svg>';
/** Ersatz-Skizze, wenn es kein Bild gibt (Node, kein WebGL): ein Wesen mit Fühlern als Federzeichnung */
const SKIZZE = '<svg class="arc-skizze" viewBox="0 0 64 64" aria-hidden="true"><path d="M14 50C8 49 9 41 13 36 14 25 22 17 32 15 42 17 50 25 51 36 55 41 56 49 50 50 46 53 42 49 38 52 35 54 33 49 32 52 30 54 28 49 25 52 21 53 18 51 14 50Z" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.8"/><path d="M26 16c-3-6-8-8-11-7M38 16c3-6 8-8 11-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="26" cy="30" r="3.2" fill="currentColor"/><circle cx="38" cy="30" r="3.2" fill="currentColor"/></svg>';
const SCHLOSS = '<svg class="arc-schloss" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="5" y="11" width="14" height="10" rx="3" fill="currentColor"/></svg>';

/** der Präparat-Rahmen mit Bild (oder Skizze); `sil`: unbekannt → nur der Umriss */
function praeparat(bild: string, data: string, sil: boolean, gross = false): string {
  return `<span class="arc-praep${sil ? ' sil' : ''}${gross ? ' gross' : ''}${bild ? ' hat-bild' : ''}" aria-hidden="true"><i class="arc-pin a"></i><i class="arc-pin b"></i>`
    + `<span class="arc-skizzen">${SKIZZE}</span><img class="arc-bild" ${data}${bild ? ` src="${bild}"` : ''} alt="">${sil ? '<b class="arc-q">?</b>' : ''}</span>`;
}

// ---------------------------------------------------------------- Kopf und Übersicht
function stand(s: ArchivStand) {
  const k = ARTEN_IDS.filter((id) => kreaturBekannt(id, s)).length, m = MUTATION_IDS.filter((id) => mutationBekannt(id, s)).length;
  const forsch = ARTEN_IDS.reduce((a, id) => a + fortschritt(artZahl(id, s)), 0) / ARTEN_IDS.length;
  return { k, m, forsch };
}

function karteKreatur(id: KreaturId, i: number, s: ArchivStand, art: ArchivDeps['art']): string {
  const z = artZahl(id, s), bekannt = z.begegnet > 0, k = kreatur(id), f = fortschritt(z), neu = istNeu(schluessel('k', id), s);
  const bild = archivBildSchnell(id, art);
  const name = bekannt ? esc(k.name) : '???';
  return `<li style="--i:${i}"><button class="arc-karte${bekannt ? '' : ' unbekannt'}${neu ? ' neu' : ''}${k.art !== 'typ' ? ` ${k.art}` : ''}" type="button" data-kreatur="${id}" data-hover data-tone="${bekannt ? k.farbe : '#8a7aa8'}" style="--k:${bekannt ? k.farbe : '#8a7aa8'}"`
    + ` aria-label="${bekannt ? `${esc(k.name)}, ${esc(k.rolle)}` : 'Unentdeckte Kreatur'} – ${pct(f)} erforscht${neu ? ', neu' : ''}">`
    + `<span class="arc-nr">Nr. ${nr(i)}</span>${praeparat(bild, `data-bild="${id}"`, !bekannt)}`
    + `<b class="arc-name">${name}</b><small class="arc-rolle">${bekannt ? esc(k.rolle) : 'Unentdeckt'}</small>`
    + `<span class="arc-balken" aria-hidden="true"><i style="--p:${f.toFixed(3)}"></i></span>`
    + `${neu ? '<em class="arc-neu">Neu</em>' : ''}</button></li>`;
}

function karteMutation(id: MutationId, i: number, s: ArchivStand, art: ArchivDeps['art']): string {
  const z = mZahl(id, s), bekannt = z.stufe > 0, p = PARTS[id], neu = istNeu(schluessel('m', id), s);
  const g = bekannt ? gradFuer(id, Math.max(1, z.stufe)) : null;
  const pips = Array.from({ length: MUTATION_STUFEN }, (_, j) => `<i class="${j < z.stufe ? 'an' : ''}"></i>`).join('');
  const farbe = bekannt && g ? g.farbe : '#8a7aa8';
  return `<li style="--i:${i}"><button class="arc-karte mut${bekannt ? '' : ' unbekannt'}${neu ? ' neu' : ''}${g ? ` grad-${g.id}` : ''}" type="button" data-mutation="${id}" data-grad="${g?.id ?? ''}" data-hover data-tone="${bekannt ? p.colour : '#8a7aa8'}" style="--k:${bekannt ? p.colour : '#8a7aa8'};--g:${farbe}"`
    + ` aria-label="${bekannt && g ? `${esc(p.name)}, Stufe ${z.stufe} von ${MUTATION_STUFEN}, Grad ${esc(g.name)}` : 'Unbekannte Mutation'}${neu ? ', neu' : ''}">`
    + `<span class="arc-nr">M ${nr(i)}</span>${praeparat(art?.part?.[id] ?? '', `data-mbild="${id}"`, !bekannt)}`
    + `<b class="arc-name">${bekannt ? esc(p.name) : '???'}</b><small class="arc-rolle">${bekannt ? `${z.erhalten}× gewählt` : 'Noch nicht erhalten'}</small>`
    + `${g ? `<span class="arc-grad" style="--g:${g.farbe}"><i></i>${esc(g.name)}</span>` : ''}`
    + `<span class="arc-pips" aria-hidden="true">${pips}</span>${neu ? '<em class="arc-neu">Neu</em>' : ''}</button></li>`;
}

/** die Übersicht eines Kapitels */
export function listeHtml(tab: ArchivTab, s: ArchivStand = archivStand(), art: ArchivDeps['art'] = null): string {
  if (tab === 'theorie') {
    const th = theorieStand();
    const sets = SETS.map((set) => {
      const n = set.parts.filter((p) => th.teile.includes(p)).length;
      if (n === 0) return `<li class="arc-karte unbekannt arc-set" data-set="${set.id}" data-fortschritt="0"><b class="arc-name">???</b><small class="arc-rolle">Verdecktes Set</small></li>`;
      if (n < set.parts.length) return `<li class="arc-karte arc-set" data-set="${set.id}" data-fortschritt="${n}"><b class="arc-name">Set in Arbeit</b><small class="arc-rolle">${n}/${set.parts.length} Teile gefunden · Name und Wirkung erst beim Abschluss</small></li>`;
      return `<li class="arc-karte arc-set" data-set="${set.id}" data-fortschritt="${n}"><b class="arc-name">${esc(set.name)}</b><small class="arc-rolle">Erfolg: ${esc(set.erfolg)} · +${set.sterne} Stern</small><span>${esc(set.text)}</span></li>`;
    }).join('');
    const syn = SYNERGIEN.map((x) => th.synergien.includes(x.id)
      ? `<li class="arc-karte arc-syn" data-syn="${x.id}"><b>${esc(x.name)}</b><small>${esc(x.text)}</small></li>`
      : `<li class="arc-karte unbekannt arc-syn" data-syn="?" aria-label="Unentdeckte Synergie"><b>???</b><small>Noch nicht genutzt</small></li>`).join('');
    const lehre = (Object.keys(PARTS) as PartId[]).filter((p) => p !== 'tackle').map((p) => {
      const a = ANGRIFF_ART[p], d = PARTS[p];
      return `<li class="arc-lehre" data-lehre="${p}"><b>${esc(d.name)}</b> <small>${esc(a.text)} · von ${esc(herkunftName(p))}</small><span>${esc(d.intro)}${d.ability ? ` Fähigkeit: ${esc(d.ability)}` : ''}${d.synergie ? ` Synergie: ${esc(d.synergie)}` : ''}</span></li>`;
    }).join('');
    const monster = (Object.keys(MONSTER_MUTATIONEN) as Species[]).map((sp) => `<li data-monster="${sp}"><b>${esc(BASE_SPECIES[sp].name)}</b><small>${MONSTER_MUTATIONEN[sp].map((p) => esc(PARTS[p].name)).join(', ') || 'keine Mutation'}</small></li>`).join('');
    return `<p class="arc-hinweis" data-theorie="1">Mutationstheorie: Was du getragen und genutzt hast, bleibt hier verzeichnet. Sets und Synergien erscheinen erst, wenn du sie erreicht hast – offene Sets zeigen nur den Fortschritt.</p>`
      + `<section class="arc-legende" data-theorie-sets><h3>Sets · ${th.sets.length} entdeckt</h3><ul class="arc-raster">${sets}</ul></section>`
      + `<section class="arc-legende" data-theorie-syn><h3>Synergien · ${th.synergien.length} entdeckt</h3><ul class="arc-raster">${syn}</ul></section>`
      + `<section class="arc-legende" data-theorie-lehre><h3>Lehre</h3><ul>${lehre}</ul></section>`
      + `<section class="arc-legende" data-monster-mutationen><h3>Monster und ihre Mutationen</h3><ul>${monster}</ul></section>`;
  }
  if (tab === 'mutationen') {
    return `<p class="arc-hinweis">Jede Mutation, die dein Blob im Lauf erhält, wird hier präpariert – mit allen Stufen, die du erreicht hast. Jede höhere Stufe hebt den Grad der Augmentierung: Gewöhnlich (grau), Ungewöhnlich (grün), Selten (blau), Episch (lila), Legendär (gold), Mythisch (rot, sehr selten).</p>`
      + `<ul class="arc-raster mut" aria-label="Mutationen">${MUTATION_IDS.map((id, i) => karteMutation(id, i, s, art)).join('')}</ul>`;
  }
  return `<p class="arc-hinweis">Begegne einer Kreatur, um sie einzutragen. Je mehr du besiegst, desto mehr verrät sie dir.</p>`
    + `<ul class="arc-raster" aria-label="Kreaturen">${ARTEN_IDS.map((id, i) => karteKreatur(id, i, s, art)).join('')}</ul>`
    + `<aside class="arc-legende" aria-label="Forschungsstufen"><h3>Forschungsstufen</h3><ol>${ARCHIV_MEILENSTEINE.map((m) => `<li><b>${msBedingung(m)}</b> ${esc(m.zeigt)}</li>`).join('')}</ol></aside>`;
}

const msBedingung = (m: Meilenstein) => (m.zaehler === 'begegnet' ? `${m.ab} ${m.ab === 1 ? 'Begegnung' : 'Begegnungen'}` : `${m.ab} besiegt`);

/** die ganze Seite (Kopf + Kapitel) */
export function archivHtml(tab: ArchivTab = 'kreaturen', s: ArchivStand = archivStand(), art: ArchivDeps['art'] = null): string {
  const st = stand(s);
  const back = (cls: string) => `<button class="${cls}" type="button" data-back data-tone="${ARCHIV_FARBE}" aria-label="Zurück in die Lobby"><span class="pg-back-ico">${chevron('left')}</span><span class="pg-back-txt">Zurück in die Lobby</span><kbd class="pg-key" aria-hidden="true">Esc</kbd></button>`;
  const reiter = (id: ArchivTab, name: string, zahl: string) =>
    `<button class="arc-reiter${tab === id ? ' an' : ''}" type="button" role="tab" id="arc-tab-${id}" data-tab="${id}" data-hover aria-selected="${tab === id}" aria-controls="arc-inhalt"><span>${name}</span><em>${zahl}</em></button>`;
  return `<div class="pg-bg" aria-hidden="true"></div>
    <div class="pg-body arc-body" data-body role="main" aria-labelledby="arc-title" style="--c:${ARCHIV_FARBE}">
      <div class="pg-top">${back('pg-back')}</div>
      <div class="arc-buch">
        <header class="arc-kopf">
          <span class="arc-ecke l" aria-hidden="true">${RANKE}</span><span class="arc-ecke r" aria-hidden="true">${RANKE}</span>
          ${SIEGEL}
          <p class="arc-ueber">Feldbuch der Xenobiologie</p>
          <h1 id="arc-title">UMA-Dex</h1>
          <p class="arc-lead">Dein Forschungsbuch: Es füllt sich mit jeder Begegnung.</p>
          <div class="arc-gesamt" data-gesamt>
            <span><b>${st.k}/${ARTEN_IDS.length}</b><small>Kreaturen entdeckt</small></span>
            <span><b>${st.m}/${MUTATION_IDS.length}</b><small>Mutationen erhalten</small></span>
            <span><b>${pct(st.forsch)}</b><small>erforscht</small></span>
          </div>
          <div class="arc-reiterleiste" role="tablist" aria-label="Kapitel">${reiter('kreaturen', 'Kreaturen', `${st.k}/${ARTEN_IDS.length}`)}${reiter('mutationen', 'Mutationen', `${st.m}/${MUTATION_IDS.length}`)}${reiter('theorie', 'Mutationstheorie', 'Theorie')}</div>
        </header>
        <section class="arc-seite" id="arc-inhalt" role="tabpanel" aria-labelledby="arc-tab-${tab}" data-inhalt data-tab-now="${tab}">${listeHtml(tab, s, art)}</section>
      </div>
      ${back('pg-down')}
    </div>`;
}

// ---------------------------------------------------------------- ein Blatt
function abschnitt(m: Meilenstein, i: number, offen: boolean, inhalt: string, z: { begegnet: number; besiegt: number }): string {
  const zahl = z[m.zaehler];
  const zu = `<div class="arc-zu">${SCHLOSS}<p>Noch <b>${nice(Math.max(0, m.ab - zahl))}</b> ${m.zaehler === 'begegnet' ? (m.ab - zahl === 1 ? 'Begegnung' : 'Begegnungen') : (m.ab - zahl === 1 ? 'besiegtes Exemplar' : 'besiegte Exemplare')} <small>(${nice(Math.min(zahl, m.ab))}/${nice(m.ab)})</small></p><span class="arc-gekritzel" aria-hidden="true"><i></i><i></i><i></i></span></div>`;
  return `<section class="arc-abschnitt${offen ? ' offen' : ' zu'}" data-ms="${m.id}" style="--i:${i}"><h3><i class="arc-ms-nr">${i + 1}</i>${esc(m.name)}<small>ab ${msBedingung(m)}</small></h3>${offen ? inhalt : zu}</section>`;
}

function kreaturInhalt(id: KreaturId, msId: string, art: ArchivDeps['art']): string {
  const k = kreatur(id);
  switch (msId) {
    case 'entdeckt':
      return `<dl class="arc-daten"><div><dt>Herkunftsplanet</dt><dd>${esc(k.planet)}</dd></div><div><dt>Biom</dt><dd>${esc(k.biom)}</dd></div>`
        + `<div><dt>Gegnertyp</dt><dd>${esc(k.rolle)}</dd></div><div><dt>Gesichtet</dt><dd>${esc(k.auftritt)}</dd></div></dl>`
        + `<p class="arc-text">${esc(k.beschreibung)}</p>`;
    case 'verhalten':
      return `<p class="arc-text">${esc(k.verhalten)}</p>`;
    case 'mutationen': {
      const beute = k.beute.length
        ? `<ul class="arc-chips">${k.beute.map((p) => `<li style="--k:${PARTS[p].colour}">${art?.part?.[p] ? `<img src="${art.part[p]}" alt="">` : '<i></i>'}<b>${esc(PARTS[p].name)}</b></li>`).join('')}</ul>`
        : '<p class="arc-text klein">Keine Mutation – ihr Sieg bringt dafür viel DNA.</p>';
      const mods = modsMitText(k);
      return `<h4>Kann beim Sieg geben</h4>${beute}<p class="arc-text klein">Dazu <b>${nice(k.dna)} DNA</b> je besiegtem Exemplar.</p>`
        + `<h4>Trägt diese Veränderungen</h4>${mods.length ? `<ul class="arc-mods">${mods.map((m) => `<li style="--k:${m.colour}"><b>${esc(m.name)}</b><span>${esc(m.text)}</span></li>`).join('')}</ul>` : '<p class="arc-text klein">Keine – der reine Körper seiner Art.</p>'}`;
    }
    case 'biologie':
      return `<dl class="arc-bio">${k.bio.map((b) => `<div><dt>${esc(b.name)}</dt><dd>${esc(b.wert)}</dd></div>`).join('')}</dl>`
        + `<p class="arc-notiz"><span aria-hidden="true">✎</span>${esc(k.notiz)}</p>`;
    default:
      return `<p class="arc-text">${esc(k.extra[msId] ?? 'Noch keine Aufzeichnungen.')}</p>`;
  }
}

/** das aufgeschlagene Blatt einer Kreatur */
export function blattKreatur(id: KreaturId, s: ArchivStand = archivStand(), art: ArchivDeps['art'] = null): string {
  id = artVon(id);
  const i = ARTEN_IDS.indexOf(id), z = artZahl(id, s), bekannt = z.begegnet > 0, k = kreatur(id), f = fortschritt(z);
  const n = naechsterMeilenstein(z), farbe = bekannt ? k.farbe : '#8a7aa8';
  const ticks = ARCHIV_MEILENSTEINE.map((m, j) => `<i class="${j < stufenErreicht(z) ? 'an' : ''}" style="--x:${((j + 1) / ARCHIV_MEILENSTEINE.length).toFixed(3)}" title="${esc(m.name)}"></i>`).join('');
  return `<article class="arc-blatt${bekannt ? '' : ' unbekannt'}" data-blatt="k:${id}" style="--k:${farbe}" aria-labelledby="arc-blatt-name">
    ${blattNav(i, ARTEN_IDS.length, 'Kreatur')}
    <div class="arc-kopfzeile">
      <figure class="arc-tafel">${praeparat(archivBildSchnell(id, art), `data-bild="${id}"`, !bekannt, true)}<figcaption>Präparat Nr. ${nr(i)}${bekannt ? ` · ${esc(k.name)}` : ''}</figcaption></figure>
      <div class="arc-kern">
        <h2 id="arc-blatt-name">${bekannt ? esc(k.name) : '???'}</h2>
        <p class="arc-unter">${bekannt ? `${esc(k.rolle)} · ${esc(k.planet)}` : 'Unentdeckt – begegne ihr einmal in einem Lauf.'}</p>
        <dl class="arc-zaehler"><div><dt>Begegnungen</dt><dd data-zahl="begegnet">${nice(z.begegnet)}</dd></div><div><dt>Besiegt</dt><dd data-zahl="besiegt">${nice(z.besiegt)}</dd></div></dl>
        <div class="arc-fort"><p><span>Forschung</span><b data-fort>${pct(f)}</b></p><span class="arc-balken gross" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(f * 100)}" aria-label="Forschungsfortschritt"><i style="--p:${f.toFixed(3)}"></i>${ticks}</span>
        <small>${n ? `Nächste Stufe: ${esc(n.m.name)} – noch ${nice(n.fehlt)} ${n.m.zaehler === 'begegnet' ? (n.fehlt === 1 ? 'Begegnung' : 'Begegnungen') : 'besiegt'}` : 'Vollständig erforscht.'}</small></div>
      </div>
    </div>
    <span class="arc-trenner" aria-hidden="true">${RANKE}</span>
    ${ARCHIV_MEILENSTEINE.map((m, j) => abschnitt(m, j, j < stufenErreicht(z), j < stufenErreicht(z) ? kreaturInhalt(id, m.id, art) : '', z)).join('')}
  </article>`;
}

/** das aufgeschlagene Blatt einer Mutation */
export function blattMutation(id: MutationId, s: ArchivStand = archivStand(), art: ArchivDeps['art'] = null): string {
  const i = MUTATION_IDS.indexOf(id), z = mZahl(id, s), bekannt = z.stufe > 0, p = PARTS[id], farbe = bekannt ? p.colour : '#8a7aa8';
  const g = bekannt ? gradFuer(id, Math.max(1, z.stufe)) : null;
  const naechster = bekannt && z.stufe < MUTATION_STUFEN ? gradNaechster(id, Math.max(1, z.stufe)) : null;
  const herkunft = mutationHerkunft(id).map((k) => (kreaturBekannt(k, s) ? esc(kreatur(k).name) : '???'));
  const stufen = mutationStufen(id).map((t, j) => `<li class="${j < z.stufe ? 'an' : ''}"><b>Stufe ${j + 1}</b><span>${bekannt ? esc(t) : '???'}</span>${j < z.stufe ? '<em>erreicht</em>' : ''}</li>`).join('');
  const el = ELEMENTS[p.element];
  const gradZeile = bekannt && g
    ? ` · Grad der Augmentierung: <b class="arc-grad-name" style="color:${g.farbe}">${esc(g.name)}</b>${naechster ? ` <small class="arc-gradnext" style="--g:${naechster.farbe}">→ auf Stufe ${z.stufe + 1}: ${esc(naechster.name)}</small>` : ''}`
    : '';
  return `<article class="arc-blatt mut${bekannt ? '' : ' unbekannt'}${g ? ` grad-${g.id}` : ''}" data-blatt="m:${id}" data-grad="${g?.id ?? ''}" style="--k:${farbe};--g:${g?.farbe ?? '#8a7aa8'}" aria-labelledby="arc-blatt-name">
    ${blattNav(i, MUTATION_IDS.length, 'Mutation')}
    <div class="arc-kopfzeile">
      <figure class="arc-tafel">${praeparat(art?.part?.[id] ?? '', `data-mbild="${id}"`, !bekannt, true)}<figcaption>Probe M ${nr(i)}${bekannt ? ` · ${esc(p.name)}` : ''}</figcaption></figure>
      <div class="arc-kern">
        <h2 id="arc-blatt-name">${bekannt ? esc(p.name) : '???'}</h2>
        <p class="arc-unter">${bekannt ? `${p.slot ? `${esc(MUTATION_SLOT_NAMES[p.slot])} · ` : ''}Element ${esc(el.name)}${gradZeile}` : 'Unbekannt – erhalte sie einmal in einem Lauf.'}</p>
        <dl class="arc-zaehler"><div><dt>Gewählt</dt><dd data-zahl="erhalten">${nice(z.erhalten)}×</dd></div><div><dt>Höchste Stufe</dt><dd data-zahl="stufe">${z.stufe}/${MUTATION_STUFEN}</dd></div></dl>
      </div>
    </div>
    <span class="arc-trenner" aria-hidden="true">${RANKE}</span>
    <section class="arc-abschnitt offen" style="--i:0"><h3>Beschreibung</h3><p class="arc-text">${bekannt ? esc(p.intro) : 'Noch nicht untersucht.'}${bekannt && p.ability ? `<br><b>Fähigkeit:</b> ${esc(p.ability)}` : ''}${bekannt && p.synergie ? `<br><b>Synergie:</b> ${esc(p.synergie)}` : ''}</p>${bekannt && p.extras?.length ? `<ul class="arc-chips klein">${p.extras.map((x) => `<li style="--k:${p.colour}"><b>${esc(x)}</b></li>`).join('')}</ul>` : ''}</section>
    <section class="arc-abschnitt offen" style="--i:1"><h3>Stufen</h3><ol class="arc-stufen">${stufen}</ol></section>
    <section class="arc-abschnitt offen" style="--i:2"><h3>Herkunft</h3><p class="arc-text">${herkunft.length ? `Von: ${herkunft.join(', ')}` : 'Unbekannt.'}</p></section>
  </article>`;
}

function blattNav(i: number, n: number, was: string) {
  return `<nav class="arc-blattnav" aria-label="Blättern"><button class="arc-knopf zur" type="button" data-zu="liste" data-hover><span class="pg-back-ico">${chevron('left')}</span>Übersicht</button>`
    + `<span class="arc-seitenzahl">${was} ${i + 1} / ${n}</span>`
    + `<button class="arc-knopf rund" type="button" data-blaettern="-1" data-hover aria-label="Vorheriger Eintrag">${chevron('left')}</button>`
    + `<button class="arc-knopf rund" type="button" data-blaettern="1" data-hover aria-label="Nächster Eintrag">${chevron('right')}</button></nav>`;
}

// ---------------------------------------------------------------- Bilder (nach und nach)
let artNow: ArchivDeps['art'] = null;
/** ein schon gerendertes Bild sofort (sonst '' – `mountArchiv` holt es nach) */
function archivBildSchnell(id: KreaturId, art: ArchivDeps['art']): string {
  return artNow === art && fertig.has(id) ? fertig.get(id)! : '';
}
const fertig = new Map<KreaturId, string>();
/** ein leeres Bild: „gibt keins“ (die Skizze bleibt stehen, nichts wird noch einmal versucht) */
const LEER = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

// ---------------------------------------------------------------- Ablauf
/** Baut das Archiv in `root` (das Overlay der HUD) und gibt die Funktion zurück, die alles wieder anhält. */
export function mountArchiv(root: HTMLElement, d: ArchivDeps): () => void {
  const { audio, fx } = d;
  if (artNow !== d.art) { artNow = d.art; fertig.clear(); }
  let tab: ArchivTab = 'kreaturen';
  let blatt: string | null = null;
  root.innerHTML = archivHtml(tab, archivStand(), d.art);
  root.dataset.seite = 'archiv';
  const timers = new Set<number>();
  const later = (ms: number, fn: () => void) => { const t = window.setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const inhalt = () => root.querySelector<HTMLElement>('[data-inhalt]')!;
  const body = () => root.querySelector<HTMLElement>('[data-body]');
  let leaving = false;
  let listScroll = 0;

  // die Bilder: eins je Takt, das schon Gerenderte sofort
  let queued = false;
  const bilderNachholen = () => {
    if (queued) return;
    const offen = [...root.querySelectorAll<HTMLImageElement>('img[data-bild]')].filter((im) => !im.getAttribute('src'));
    if (!offen.length) return;
    queued = true;
    later(fertig.size ? 16 : 60, () => {
      queued = false;
      if (leaving) return;
      const im = [...root.querySelectorAll<HTMLImageElement>('img[data-bild]')].find((x) => !x.getAttribute('src'));
      if (!im) return;
      const id = im.dataset.bild as KreaturId;
      const url = fertig.get(id) ?? archivBild(id, d.art);
      fertig.set(id, url);
      for (const x of root.querySelectorAll<HTMLImageElement>(`img[data-bild="${id}"]`)) {
        if (url) { x.setAttribute('src', url); x.closest('.arc-praep')?.classList.add('hat-bild'); }
        else x.setAttribute('src', LEER);
      }
      bilderNachholen();
    });
  };

  const zeigeListe = () => {
    blatt = null;
    const el = inhalt();
    el.dataset.tabNow = tab;
    el.setAttribute('aria-labelledby', `arc-tab-${tab}`);
    el.innerHTML = listeHtml(tab, archivStand(), d.art);
    el.classList.remove('blatt-offen');
    for (const b of root.querySelectorAll<HTMLElement>('[data-tab]')) {
      const on = b.dataset.tab === tab;
      b.classList.toggle('an', on);
      b.setAttribute('aria-selected', String(on));
    }
    bilderNachholen();
    const bd = body();
    if (bd) bd.scrollTop = listScroll;
  };
  const zeigeBlatt = (key: string, from: Element | null) => {
    const bd = body();
    if (!blatt && bd) listScroll = bd.scrollTop;
    blatt = key;
    const [a, id] = key.split(':');
    const s = archivStand();
    const el = inhalt();
    el.innerHTML = a === 'k' ? blattKreatur(id as KreaturId, s, d.art) : blattMutation(id as MutationId, s, d.art);
    el.classList.add('blatt-offen');
    bilderNachholen();
    if (bd) bd.scrollTop = 0;
    // aufgeschlagen = gelesen (das Band „Neu“ stand eben noch in der Übersicht)
    const warNeu = istNeu(key, s);
    markiereGelesen(key);
    audio.play(warNeu ? 'reveal' : 'tap', warNeu ? 0.4 : 0.6, warNeu ? 1.15 : 1.05);
    if (from) { const [x, y] = centre(from); const tone = (from as HTMLElement).dataset?.tone ?? ARCHIV_FARBE; fx.flash(x, y, 60, 50, tone, 0.6, 0.4); if (warNeu) fx.burst(x, y, tone, 16, 260); }
    (root.querySelector('[data-zu="liste"]') as HTMLElement | null)?.focus?.({ preventScroll: true });
  };
  const blaettern = (dir: number) => {
    if (!blatt) return;
    const [a, id] = blatt.split(':');
    const list: readonly string[] = a === 'k' ? ARTEN_IDS : MUTATION_IDS;
    const i = list.indexOf(id);
    const next = list[(((i + dir) % list.length) + list.length) % list.length];
    zeigeBlatt(`${a}:${next}`, null);
  };
  const paintKopf = () => {
    const st = stand(archivStand()), g = root.querySelector('[data-gesamt]');
    if (g) g.innerHTML = `<span><b>${st.k}/${ARTEN_IDS.length}</b><small>Kreaturen entdeckt</small></span><span><b>${st.m}/${MUTATION_IDS.length}</b><small>Mutationen erhalten</small></span><span><b>${pct(st.forsch)}</b><small>erforscht</small></span>`;
  };

  const leave = (el: Element | null) => {
    if (leaving) return;
    leaving = true;
    audio.play('tap', 0.8);
    if (el) { const [x, y] = centre(el); fx.flash(x, y, 46, 40, ARCHIV_FARBE, 0.7, 0.4); fx.burst(x, y, ARCHIV_FARBE, 12, 240); }
    d.back();
  };
  const wake = () => { const c = audio.context; if (audio.unlock && (!c || c.state === 'suspended')) audio.unlock(); };

  const onClick = (ev: Event) => {
    const at = ev.target as Element;
    if (!root.contains(at) && at !== root) return;
    wake();
    const b = at.closest<HTMLElement>('[data-back]');
    if (b) { leave(b); return; }
    if (at === root || at.hasAttribute('data-body') || at.classList.contains('pg-bg')) { leave(null); return; }
    const t = at.closest<HTMLElement>('[data-tab]');
    if (t) {
      const neu = t.dataset.tab === 'mutationen' ? 'mutationen' : t.dataset.tab === 'theorie' ? 'theorie' : 'kreaturen';
      if (neu !== tab || blatt) { tab = neu; listScroll = 0; audio.play('tap', 0.6, 1.2); zeigeListe(); }
      return;
    }
    const k = at.closest<HTMLElement>('[data-kreatur], [data-mutation]');
    if (k) { zeigeBlatt(k.dataset.kreatur ? `k:${k.dataset.kreatur}` : `m:${k.dataset.mutation}`, k); return; }
    if (at.closest('[data-zu="liste"]')) { audio.play('tap', 0.6, 0.9); zeigeListe(); paintKopf(); return; }
    const bl = at.closest<HTMLElement>('[data-blaettern]');
    if (bl) { blaettern(Number(bl.dataset.blaettern) || 1); return; }
  };
  root.addEventListener('click', onClick);

  const onKey = (ev: KeyboardEvent) => {
    if (ev.defaultPrevented || leaving) return;
    const t = ev.target as Node;
    if (t !== document.body && !root.contains(t)) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape') {
      if (blatt) { zeigeListe(); paintKopf(); } else leave(root.querySelector('.pg-back'));
      return;
    }
    if (blatt && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) { blaettern(ev.key === 'ArrowLeft' ? -1 : 1); ev.preventDefault?.(); }
  };
  window.addEventListener('keydown', onKey);

  // eine Maus über Knöpfen: leiser Tick und Leuchten (wie auf den Lobby-Seiten)
  const fine = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  let hovered: Element | null = null;
  const onOver = (ev: Event) => {
    if (!fine || (ev as PointerEvent).pointerType !== 'mouse') return;
    const el = (ev.target as Element).closest<HTMLElement>('[data-back], [data-hover]');
    if (!el || el === hovered) return;
    hovered = el;
    audio.play('tap', 0.14, 1.7);
    const [x, y] = centre(el);
    fx.flash(x, y, el.offsetWidth * 0.55, el.offsetHeight * 0.55, el.dataset.tone ?? ARCHIV_FARBE, 0.25, 0.45, 'overlay');
  };
  const onOut = (ev: Event) => {
    const el = (ev.target as Element).closest<HTMLElement>('[data-back], [data-hover]');
    if (el && el === hovered && !el.contains((ev as PointerEvent).relatedTarget as Node | null)) hovered = null;
  };
  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerout', onOut);

  // hinein: leises Blättern, ein Lichtring um den Buchkopf
  audio.play('reveal', 0.22, 0.9);
  later(380, () => {
    const head = root.querySelector('.arc-kopf'), sig = root.querySelector('.arc-siegel');
    if (head) fx.trace(head, ARCHIV_FARBE, 0.8, 0.5, 0, 'overlay');
    if (sig) { const [x, y] = centre(sig); fx.flare(x, y, 110, ARCHIV_FARBE, 0.6, 'overlay'); }
  });
  bilderNachholen();
  (root.querySelector('.pg-back') as HTMLElement | null)?.focus?.({ preventScroll: true });

  return () => {
    leaving = true;
    window.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointerover', onOver);
    root.removeEventListener('pointerout', onOut);
    for (const t of timers) window.clearTimeout(t);
    timers.clear();
  };
}

// ---------------------------------------------------------------- der Punkt an der Lobby-Kachel
/** Lobby-Plug-in: zeigt an der Archiv-Kachel, wie viele Einträge Neues haben (kein Punkt ohne Neues). */
export function archivPunkt(view: Pick<LobbyView, 'stage'>): void {
  const tile = view.stage.closest?.('.lob-body')?.querySelector<HTMLElement>(`[data-tile="${ARCHIV_KACHEL}"]`);
  if (!tile) return;
  tile.querySelector('.arc-punkt')?.remove();
  const n = neueEintraege().length;
  if (!n) return;
  const em = document.createElement('em');
  em.className = 'arc-punkt';
  em.setAttribute('aria-label', `${n} ${n === 1 ? 'neuer Eintrag' : 'neue Einträge'} im UMA-Dex`);
  em.textContent = n > 9 ? '9+' : String(n);
  tile.appendChild(em);
}
