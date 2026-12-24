/** Gespräch 6 (Lowkey Skilltree): der Bereich „Evolution“ – ein lebendiges Zellnetz mit 5 Pfaden, 130 Skills und 380 Rängen.
 *
 * Aufbau (Handy zuerst): EIN Canvas 2D zeichnet das Netz um den pulsierenden Zellkern. Kleine Kreise = passive Werte-Skills,
 * größere Kreise = Spezialisierungen, Sechsecke = Synergien, große pulsierende Zellkerne = ultimative Evolutionen, innen und
 * zwischen den Pfaden verbundene Sechsecke = Hybrid-Synergien. Jeder Knoten hat seinen freien Platz (daten.ts `lage`); Texte
 * werden nur gezeichnet, wenn sie nirgends überlappen. Oben: DNA-Konto, freie Punkte, „Punkt kaufen“ (DNA, steigende Preise)
 * und „Neu verteilen“ (Punkte bleiben erhalten, Ränge gehen zurück an den Kern). Antippen öffnet das Detailblatt: Name, Symbol,
 * Art/Pfad, Beschreibung, Rang, aktuelle Wirkung, nächste Verbesserung, Vorschau, Voraussetzungen, Aktivierungsbedingung,
 * Fortschritt bis zur nächsten Schwelle und der Kauf-Knopf (1 Punkt).
 *
 * Bedienung: ein Finger zieht, zwei Finger oder Mausrad zoomen, Antippen öffnet, Esc schließt Blatt/Lobby, + / − / 0 zoomen.
 * Gezeichnet wird nur, solange die Seite offen und sichtbar ist (ein requestAnimationFrame, bei hidden pausiert). */
import type { Audio } from '../audio/audio.ts';
import { dnaKonto, onDna } from '../game/dna.ts';
import {
  EVO_KNOTEN, ZWEIGE, EVO_WERTE, EVO_WERT_INFO, aktuellWirkungText, artName, dnaKontoFuer,
  evoStand, evoSumme, fortschrittDaten, fortschrittText, hybridSchwelle, kaufLage, kaufbar as kaufbarIn, kaufeKnoten, kaufePunkte, knoten,
  knotenZustand, naechsteVerbesserung, naechsterPunktPreis, onEvo, punkteImPfad, punkteStand, stufeVon,
  verteileNeu, vorausStand, vorschau, wirkungText, zweig,
  type EvoStand, type KaufLage, type SkillDef,
} from '../game/evolution.ts';
import { SKILL_PUNKTE } from '../game/skilltree/werte.ts';
import { SKILL_RADIUS, ECK_RADIUS, type PfadId } from '../game/skilltree/daten.ts';
import { currentHero, HERO_IDS, HEROES, type HeroId } from '../game/helden.ts';
import { chevron } from './lobbyicons.ts';
import type { LobbyView } from './lobby.ts';
import type { UiFx } from './uivfx/fx.ts';
import './evolution.css';

export const EVO_FARBE = '#9aff6a';
export const EVO_KACHEL = 'talente';
const KERN_FARBE = '#ff8ad0';

export interface EvoDeps {
  audio: Pick<Audio, 'play'> & Partial<Pick<Audio, 'context' | 'unlock'>>;
  fx: UiFx;
  back(): void;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
const nice = (n: number) => Math.round(n).toLocaleString('de-DE');
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const pfadFarbe = (k: SkillDef): string => (k.pfad === 'hybrid' && k.paar ? zweig(k.paar[0]).farbe : zweig(k.pfad as PfadId).farbe);

// ================================================================ Ansicht: Ziehen und Zoomen (rein)
export const EVO_ANSICHT = { radius: 760, zMax: 3.2, zMinAbs: 0.16, start: 360, knotenR: 34, kernR: 64, tippen: 12, labelAb: 0.72 } as const;
export interface Ansicht { x: number; y: number; z: number }
/** kleinster Zoom: der ganze Baum passt aufs Bild; größter: `zMax` */
export function zoomGrenzen(w: number, h: number): { min: number; max: number } {
  const fit = Math.min(w, h) / (2 * EVO_ANSICHT.radius);
  const min = Math.max(EVO_ANSICHT.zMinAbs, Math.min(1, fit));
  return { min, max: Math.max(min, EVO_ANSICHT.zMax) };
}
/** Zoom in die Grenzen, die Mitte höchstens `radius` vom Kern (der Baum geht nie verloren) */
export function begrenze(a: Ansicht, w: number, h: number): Ansicht {
  const g = zoomGrenzen(w, h), R = EVO_ANSICHT.radius;
  return { x: clamp(a.x, -R, R), y: clamp(a.y, -R, R), z: clamp(a.z, g.min, g.max) };
}
export const startAnsicht = (w: number, h: number): Ansicht => begrenze({ x: 0, y: 0, z: Math.min(w, h) / (2 * EVO_ANSICHT.start) }, w, h);
export const netzZuBild = (a: Ansicht, w: number, h: number, nx: number, ny: number): [number, number] => [(nx - a.x) * a.z + w / 2, (ny - a.y) * a.z + h / 2];
export const bildZuNetz = (a: Ansicht, w: number, h: number, sx: number, sy: number): [number, number] => [(sx - w / 2) / a.z + a.x, (sy - h / 2) / a.z + a.y];
export const ziehe = (a: Ansicht, dx: number, dy: number, w: number, h: number): Ansicht => begrenze({ x: a.x - dx / a.z, y: a.y - dy / a.z, z: a.z }, w, h);
/** um `f` zoomen; der Netzpunkt unter (sx, sy) bleibt dort (solange keine Grenze greift) */
export function zoomeUm(a: Ansicht, f: number, sx: number, sy: number, w: number, h: number): Ansicht {
  const [nx, ny] = bildZuNetz(a, w, h, sx, sy), g = zoomGrenzen(w, h), z = clamp(a.z * f, g.min, g.max);
  return begrenze({ x: nx - (sx - w / 2) / z, y: ny - (sy - h / 2) / z, z }, w, h);
}
/** zwei Finger: von (Mitte m0, Abstand d0) nach (m1, d1) – erst verschieben, dann um die neue Mitte zoomen */
export function pinch(a: Ansicht, m0: [number, number], d0: number, m1: [number, number], d1: number, w: number, h: number): Ansicht {
  const b = ziehe(a, m1[0] - m0[0], m1[1] - m0[1], w, h);
  return d0 > 0 && d1 > 0 ? zoomeUm(b, d1 / d0, m1[0], m1[1], w, h) : b;
}
/** Trefferradius eines Knotens (Sechsecke mit vollem Eckenradius) */
const trefferR = (k: SkillDef): number => (k.art === 'synergie' || k.art === 'hybrid' ? ECK_RADIUS(SKILL_RADIUS[k.art]) : SKILL_RADIUS[k.art]);
/** welche Zelle liegt unter (sx, sy)? 'kern', eine Knoten-Id oder null */
export function trefferKnoten(a: Ansicht, w: number, h: number, sx: number, sy: number): string | null {
  const [nx, ny] = bildZuNetz(a, w, h, sx, sy), slop = EVO_ANSICHT.tippen / a.z;
  let best: string | null = null, bd = Infinity;
  for (const k of EVO_KNOTEN) {
    const d = Math.hypot(k.lage.x - nx, k.lage.y - ny);
    if (d <= trefferR(k) + slop && d < bd) { bd = d; best = k.id; }
  }
  if (best) return best;
  return Math.hypot(nx, ny) <= EVO_ANSICHT.kernR + slop ? 'kern' : null;
}

// ================================================================ Symbole (inline SVG fürs Blatt)
const SYMBOL_PFADE: Record<string, string> = {
  herz: '<path d="M12 20s-7-4.4-7-9.4A4 4 0 0 1 12 8a4 4 0 0 1 7 2.6C19 15.6 12 20 12 20Z"/>',
  schild: '<path d="M12 3 5 6v5c0 4.4 3 8 7 10 4-2 7-5.6 7-10V6Z"/>',
  heilung: '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5Z"/>',
  faust: '<circle cx="12" cy="12" r="7"/><path d="M8 10h8M8 14h8" fill="none" stroke="currentColor" stroke-width="2"/>',
  flamme: '<path d="M12 3c3 4 6 6 6 10a6 6 0 0 1-12 0c0-2 1-3.5 2.5-5C9 9.5 10 7 12 3Z"/>',
  blitz: '<path d="M14 2 5 13h6l-1 9 9-12h-6Z"/>',
  auge: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3" fill="#1a0a2c"/>',
  dna: '<path d="M7 2c0 6 10 6 10 10S7 16 7 22M17 2c0 6-10 6-10 10s10 4 10 10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M8.5 5h7M9 9h6M9 15h6M8.5 19h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  netz: '<circle cx="12" cy="12" r="3"/><circle cx="4.5" cy="6" r="2.2"/><circle cx="19.5" cy="6" r="2.2"/><circle cx="12" cy="21" r="2.2"/><path d="M6 7.2 10 10.5M18 7.2 14 10.5M12 15v3.8" fill="none" stroke="currentColor" stroke-width="2"/>',
  kern: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1.2" fill="#1a0a2c"/>',
  spirale: '<path d="M12 12c0-2 3-2 3 0s-4 4-6 2-1-7 3-8 8 2 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
};
function symbolHtml(key: string): string {
  return `<svg class="evo-sym" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${SYMBOL_PFADE[key] ?? SYMBOL_PFADE.kern}</svg>`;
}
const DNA_ICO = '<svg class="evo-dna" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2c0 6 10 6 10 10S7 16 7 22M17 2c0 6-10 6-10 10s10 4 10 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M8.5 5h7M9 9h6M9 15h6M8.5 19h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".7"/></svg>';
const PUNKT_ICO = '<svg class="evo-punkt-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="3.6" fill="currentColor"/></svg>';

// ================================================================ Detailblatt (reine Texte)
const pips = (n: number, von: number) => `<span class="evo-pips" aria-hidden="true">${Array.from({ length: von }, (_, i) => `<i class="${i < n ? 'an' : ''}"></i>`).join('')}</span>`;
const heldKnoepfe = (held: HeroId) => `<div class="evo-helden" role="group" aria-label="Vorschau für">${HERO_IDS.map((id) =>
  `<button type="button" class="evo-held${id === held ? ' an' : ''}" data-held="${id}" aria-pressed="${id === held}" style="--h:${HEROES[id].look.skin}">${HEROES[id].name}</button>`).join('')}</div>`;
const SCHLIESSEN = '<button class="evo-zu" type="button" data-blatt-zu aria-label="Blatt schließen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>';
const kb = (lage: KaufLage, k: SkillDef, s: EvoStand, konto: number): { text: string; off: boolean; hinweis: string } => {
  const frei = Math.max(0, s.punkte - objektVerbraucht(s));
  switch (lage) {
    case 'max': return { text: 'Voll ausgebaut', off: true, hinweis: 'Alle Ränge investiert.' };
    case 'nicht-verfuegbar': return { text: 'Noch nicht kaufbar', off: true, hinweis: 'Der Effekt ist noch nicht eingebaut – steht im Bericht unter „Fehlt“.' };
    case 'gesperrt': return { text: 'Voraussetzungen fehlen', off: true, hinweis: k.art === 'hybrid' ? `Sammle ${hybridSchwelle(k)} Punkte in beiden verbundenen Pfaden.` : 'Erst die Voraussetzungen erfüllen.' };
    case 'keine-punkte': return { text: frei ? '1 Punkt investieren' : 'Kein freier Punkt', off: true, hinweis: `Nächster Punkt kostet ${nice(naechsterPunktPreis(s))} DNA – du hast ${nice(konto)} DNA.` };
    default: return { text: '1 Punkt investieren', off: false, hinweis: `${frei} ${frei === 1 ? 'freier Punkt' : 'freie Punkte'} übrig.` };
  }
};
// kleiner lokaler Helfer, damit blattHtml ohne Zusatzimport auskommt
function objektVerbraucht(s: EvoStand): number { let n = 0; for (const k of EVO_KNOTEN) n += s.verbraucht[k.id] ?? 0; return n; }

/** das Detailblatt eines Skills: Name, Symbol, Art/Pfad, Rang, Beschreibung, Wirkung, nächste Verbesserung, Vorschau,
 *  Voraussetzungen, Aktivierungsbedingung, Fortschritt bis zur nächsten Schwelle und Kaufen (1 Punkt) */
export function blattHtml(k: SkillDef, held: HeroId, s: EvoStand = evoStand(), konto: number = dnaKonto()): string {
  const art = artName(k.art), istHybrid = k.art === 'hybrid', farbe = istHybrid && k.paar ? zweig(k.paar[0]).farbe : zweig(k.pfad as PfadId).farbe;
  const st = stufeVon(k.id, s), l = kaufLage(k, s, konto), voraus = vorausStand(k, s), rows = vorschau(held, k, s);
  const knopf = kb(l.lage, k, s, konto);
  const fortschritt = fortschrittDaten(k, held, s), ftext = fortschrittText(k, held, s);
  const balken = fortschritt ? `<div class="evo-schwelle" data-voll="${fortschritt.voll ? '1' : '0'}"><div class="evo-schwelle-kopf"><span>${esc(fortschritt.einheit)}</span><b>${fortschritt.wert} / ${fortschritt.ziel}</b></div><div class="evo-balken" role="progressbar" aria-valuemin="0" aria-valuemax="${fortschritt.ziel}" aria-valuenow="${Math.min(fortschritt.wert, fortschritt.ziel)}"><i style="width:${clamp((fortschritt.wert / Math.max(1, fortschritt.ziel)) * 100, 0, 100).toFixed(1)}%"></i></div><p>${esc(ftext ?? '')}</p></div>`
    : (ftext ? `<p class="evo-bedingung">${esc(ftext)}</p>` : '');
  const vorausHtml = voraus.length ? `<ul>${voraus.map((v) => {
    const pfad = v.id.startsWith('pfad:');
    return `<li class="${v.ok ? 'ok' : 'fehlt'}">${pfad
      ? `<span class="evo-vz"><em aria-hidden="true">${v.ok ? '✓' : '✗'}</em>${esc(v.name)} <small>${v.hat}/${v.stufe} Punkte</small></span>`
      : `<button type="button" data-geh="${esc(v.id)}"><em aria-hidden="true">${v.ok ? '✓' : '✗'}</em>${esc(v.name)} <small>Rang ${v.stufe}${v.ok ? '' : ` (hast ${v.hat})`}</small></button>`}</li>`;
  }).join('')}</ul>` : (istHybrid ? '' : '<p class="evo-wurzel">Wächst direkt aus dem Zellkern.</p>');
  const artText = istHybrid && k.paar ? `${art} · ${esc(zweig(k.paar[0]).name)} + ${esc(zweig(k.paar[1]).name)}` : `${art} · ${esc(zweig(k.pfad as PfadId).name)}`;
  return `<article class="evo-karte" data-knoten="${k.id}" data-lage="${l.lage}" data-art="${k.art}" style="--z:${farbe}${istHybrid && k.paar ? `;--z2:${zweig(k.paar[1]).farbe}` : ''}">
    <header class="evo-kk">${SCHLIESSEN}<div class="evo-sym-box art-${k.art}">${symbolHtml(k.symbol)}</div>
      <p class="evo-zweig">${artText}</p><h2 id="evo-blatt-titel">${esc(k.name)}</h2>
      <p class="evo-stufe">Rang <b data-stufe>${st}/${k.rang}</b>${pips(st, k.rang)}</p></header>
    <p class="evo-text">${esc(k.text)}</p>
    <dl class="evo-wirk"><div><dt>Aktuelle Wirkung</dt><dd>${esc(aktuellWirkungText(k, s))}</dd></div><div><dt>Nächste Verbesserung</dt><dd>${esc(naechsteVerbesserung(k, s))}</dd></div></dl>
    ${rows.length ? `<section class="evo-vorschau"><h3>Nächster Rang am Helden</h3>${heldKnoepfe(held)}<ul>${rows.map((r) =>
      `<li data-wert="${r.wert}"><span>${esc(r.name)}</span><b>${esc(r.jetzt)}</b><i aria-hidden="true">→</i><b class="neu">${esc(r.dann)}</b></li>`).join('')}</ul></section>` : ''}
    <section class="evo-bedingung-box"><h3>Aktivierung</h3><p class="evo-bedingung">${esc(k.bedingung)}</p>${balken}</section>
    <section class="evo-voraus"><h3>Voraussetzungen</h3>${vorausHtml}</section>
    <footer class="evo-kauf">
      <p class="evo-preis">${l.lage === 'max' ? 'Alle Ränge investiert' : 'Kosten <b data-kosten>1 Punkt</b>'}<span>${esc(knopf.hinweis)}</span></p>
      <button class="evo-knopf" type="button" data-kauf="${k.id}"${knopf.off ? ' disabled aria-disabled="true"' : ''}>${PUNKT_ICO}<span>${esc(knopf.text)}</span></button>
    </footer>
  </article>`;
}

/** das Blatt des Zellkerns: Stand der Entwicklung, Punkte je Pfad und die letzten Schwellen */
export function kernHtml(s: EvoStand = evoStand(), konto: number = dnaKonto()): string {
  const st = punkteStand(s), sum = evoSumme(s);
  const pfade = ZWEIGE.map((z) => {
    const n = punkteImPfad(z.id, s), max = 70;
    return `<li style="--z:${z.farbe}"><span>${esc(z.name)}</span><div class="evo-balken"><i style="width:${Math.min(100, (n / max) * 100).toFixed(1)}%"></i></div><b>${n}/${max}</b></li>`;
  }).join('');
  const hybrid = EVO_KNOTEN.filter((k) => k.art === 'hybrid' && stufeVon(k.id, s) > 0).length;
  const hybridAlle = EVO_KNOTEN.filter((k) => k.art === 'hybrid').length;
  const boni = EVO_WERTE.filter((w) => evoBoniWert(s, w) > 0).map((w) => `<li><span>${esc(EVO_WERT_INFO[w].name)}</span><b>${esc(wirkungText({ wirkung: { [w]: evoBoniWert(s, w) } }).replace(` ${EVO_WERT_INFO[w].name}`, ''))}</b></li>`).join('');
  return `<article class="evo-karte kern" data-knoten="kern" style="--z:${KERN_FARBE}">
    <header class="evo-kk">${SCHLIESSEN}<div class="evo-sym-box art-ultimativ">${symbolHtml('kern')}</div>
      <p class="evo-zweig">Ursprung · Zellkern</p><h2 id="evo-blatt-titel">Deine Entwicklung</h2>
      <p class="evo-stufe">Investiert <b>${st.verbraucht}/${st.verdient}</b> Punkte${sum.stufen ? ` · ${sum.stufen}/${sum.von} Ränge` : ''}</p></header>
    <p class="evo-text">Jeder investierte Rang gilt für immer – für UMA, PIP, BORK und jeden Lauf. DNA kaufst du oben in dauerhafte Punkte; Neu verteilen holt alle Ränge zurück an den Kern, ohne einen Punkt zu verlieren.</p>
    <section class="evo-pfade"><h3>Fünf Pfade</h3><ul>${pfade}</ul>${hybrid ? `<p class="evo-bedingung">Hybrid-Synergien aktiv: <b>${hybrid}/${hybridAlle}</b></p>` : ''}</section>
    ${boni ? `<section class="evo-vorschau"><h3>Deine Werte</h3><ul class="gesamt">${boni}</ul></section>` : ''}
    <footer class="evo-kauf"><p class="evo-preis">DNA ausgegeben <b>${nice(sum.dna)}</b><span>DNFPunkte ${st.verdient}/${st.max}${st.frei ? ` · ${st.frei} frei` : ''}</span></p></footer>
  </article>`;
}
function evoBoniWert(s: EvoStand, w: (typeof EVO_WERTE)[number]): number { return boniCache(s)[w]; }
let boniCacheKey = '', boniCacheVal: Record<string, number> = {};
function boniCache(s: EvoStand): Record<string, number> {
  const key = JSON.stringify(s);
  if (key !== boniCacheKey) {
    const b = { leben: 0, panzer: 0, heilung: 0, heilmenge: 0, heilcd: 0, str: 0, agi: 0, int: 0, mana: 0, abkling: 0, tempo: 0, lauf: 0, krit: 0, ep: 0, mutation: 0 } as Record<string, number>;
    for (const k of EVO_KNOTEN) { const n = s.verbraucht[k.id] ?? 0; if (n > 0) for (const [w, v] of Object.entries(k.wirkung)) b[w] += (v ?? 0) * n; }
    b.abkling = Math.min(0.5, b.abkling); b.heilcd = Math.min(0.5, b.heilcd);
    boniCacheKey = key; boniCacheVal = b;
  }
  return boniCacheVal;
}

export function evolutionHtml(konto: number = dnaKonto()): string {
  const back = `<button class="pg-back" type="button" data-back data-tone="${EVO_FARBE}" aria-label="Zurück in die Lobby"><span class="pg-back-ico">${chevron('left')}</span><span class="pg-back-txt">Zurück</span><kbd class="pg-key" aria-hidden="true">Esc</kbd></button>`;
  const st = punkteStand();
  const preis = naechsterPunktPreis();
  const kaufText = st.verdient >= SKILL_PUNKTE.max ? 'Alle Punkte' : `Punkt kaufen · ${nice(preis)} DNA`;
  return `<div class="pg-bg" aria-hidden="true"></div>
    <div class="evo-feld" data-feld role="application" aria-label="Evolution: Zellnetz. Ziehen zum Verschieben, zwei Finger oder Mausrad zum Zoomen, Zelle antippen" style="--c:${EVO_FARBE}">
      <canvas class="evo-netz" data-netz></canvas>
      <div class="pg-top evo-top">${back}<div class="evo-titel"><h1>Evolution</h1><p class="evo-konto" aria-live="polite">${DNA_ICO}<b data-konto>${nice(konto)}</b><small>DNA</small></p></div></div>
      <div class="evo-leiste" role="group" aria-label="Skillpunkte">
        <p class="evo-punkte" aria-live="polite">${PUNKT_ICO}<b data-punkte>${st.frei}</b><small>frei · ${st.verbraucht}/${st.verdient} investiert</small></p>
        <button type="button" class="evo-kaufp" data-punkt-kauf${st.verdient >= SKILL_PUNKTE.max || konto < preis ? ' disabled' : ''}>${esc(kaufText)}</button>
        <button type="button" class="evo-neu" data-neu${st.verbraucht > 0 ? '' : ' disabled'}>Neu verteilen</button>
      </div>
      <p class="evo-hilfe" data-hilfe>Ziehen · Zwei Finger zoomen · Zelle antippen</p>
      <div class="evo-tipp" data-tipp hidden></div>
      <div class="evo-zoom" role="group" aria-label="Zoom">
        <button type="button" data-zoom="1" aria-label="Näher heran">+</button><button type="button" data-zoom="-1" aria-label="Weiter weg">−</button><button type="button" data-zoom="0" aria-label="Zum Zellkern">◎</button>
      </div>
      <section class="evo-blatt" data-blatt role="dialog" aria-labelledby="evo-blatt-titel" hidden></section>
    </div>`;
}

// ================================================================ Zeichnen
type Ctx = CanvasRenderingContext2D;
const hex = (c: string, a: number): string => {
  const n = parseInt(c.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
};
const RAD = Math.PI / 180;
const POLAR = (winkel: number, r: number): { x: number; y: number } => ({ x: Math.cos(winkel * RAD) * r, y: Math.sin(winkel * RAD) * r });
interface Kante { von: string; nach: string; farbe: string; seed: number }
/** die Bahnen: Voraussetzung → Skill (organische Fäden, Start am Rand der Zelle) */
function kanten(): Kante[] {
  const out: Kante[] = [];
  let seed = 1;
  for (const k of EVO_KNOTEN) {
    const farbe = pfadFarbe(k), r1 = trefferR(k);
    for (const v of k.voraus) {
      const p = knoten(v.id); if (!p) continue;
      seed = (seed * 9301 + 49297) % 233280;
      const dx = k.lage.x - p.lage.x, dy = k.lage.y - p.lage.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, r0 = trefferR(p);
      out.push({ von: p.id, nach: k.id, farbe, seed: seed / 233280 });
      void ux; void uy; void r0;
    }
  }
  return out;
}
/** Hybrid: zwei biologische Querverbindungen zu den Herzknoten der beiden Pfade */
interface HybridBahn { hybrid: string; a: { x: number; y: number }; b: { x: number; y: number }; fa: string; fb: string; seed: number }
function hybridBahn(): HybridBahn[] {
  const out: HybridBahn[] = [];
  EVO_KNOTEN.filter((k) => k.art === 'hybrid').forEach((k, i) => {
    const [pa, pb] = k.paar!;
    out.push({ hybrid: k.id, a: POLAR(zweig(pa).winkel, 360), b: POLAR(zweig(pb).winkel, 360), fa: zweig(pa).farbe, fb: zweig(pb).farbe, seed: (i * 37 + 11) / 97 });
  });
  return out;
}
/** Punkt auf einer Kurve von a nach b mit Bogen `bog` (Anteil der Länge) */
function bogenPunkt(a: { x: number; y: number }, b: { x: number; y: number }, bog: number): [number, number] {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y;
  return [mx - dy * bog, my + dx * bog];
}
function quad(a: { x: number; y: number }, c: [number, number], b: { x: number; y: number }, u: number): [number, number] {
  const v = 1 - u;
  return [v * v * a.x + 2 * v * u * c[0] + u * u * b.x, v * v * a.y + 2 * v * u * c[1] + u * u * b.y];
}

/** Baut die Evolution in `root` (das Overlay der HUD) und gibt die Funktion zurück, die alles wieder anhält. */
export function mountEvolution(root: HTMLElement, d: EvoDeps): () => void {
  const { audio, fx } = d;
  root.innerHTML = evolutionHtml();
  root.dataset.seite = 'evolution';
  const feld = root.querySelector<HTMLElement>('[data-feld]')!;
  const canvas = root.querySelector<HTMLCanvasElement>('[data-netz]')!;
  const blatt = root.querySelector<HTMLElement>('[data-blatt]')!;
  const tippEl = root.querySelector<HTMLElement>('[data-tipp]')!;
  const ctx: Ctx | null = typeof canvas.getContext === 'function' ? canvas.getContext('2d', { alpha: true }) : null;
  const timers = new Set<number>();
  const later = (ms: number, fn: () => void) => { const t = window.setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  let leaving = false;
  let held: HeroId = currentHero();
  let offen: string | null = null;
  let hover: string | null = null;
  let stand = evoStand();
  let konto = dnaKonto();
  let neuBereit = false;
  let neuTimer = 0;

  // ---- Größe und Ansicht
  let W = canvas.clientWidth || window.innerWidth || 375, H = canvas.clientHeight || window.innerHeight || 750;
  let ansicht = startAnsicht(W, H);
  let flug: { von: Ansicht; nach: Ansicht; t: number; dauer: number } | null = null;
  const fliege = (nach: Ansicht, dauer = 0.45) => { flug = { von: { ...ansicht }, nach: begrenze(nach, W, H), t: 0, dauer }; };
  const groesse = () => {
    const w = canvas.clientWidth || W, h = canvas.clientHeight || H;
    const dpr = Math.min(2, (window as { devicePixelRatio?: number }).devicePixelRatio || 1);
    if (w !== W || h !== H || canvas.width !== Math.round(w * dpr)) {
      W = w; H = h;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ansicht = begrenze(ansicht, W, H);
    }
    return dpr;
  };

  // ---- Leucht-Sprites
  const sprites = new Map<string, HTMLCanvasElement>();
  const sprite = (farbe: string): HTMLCanvasElement | null => {
    const s = sprites.get(farbe); if (s) return s;
    const c = document.createElement('canvas') as HTMLCanvasElement;
    const g = typeof c.getContext === 'function' ? c.getContext('2d') : null;
    if (!g) return null;
    c.width = c.height = 64;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, hex(farbe, 0.9)); gr.addColorStop(0.35, hex(farbe, 0.35)); gr.addColorStop(1, hex(farbe, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    sprites.set(farbe, c); return c;
  };
  const glow = (c: Ctx, farbe: string, x: number, y: number, r: number, a: number) => {
    const s = sprite(farbe); if (!s || a <= 0.01) return;
    c.globalAlpha = Math.min(1, a); c.drawImage(s, x - r, y - r, r * 2, r * 2); c.globalAlpha = 1;
  };

  // ---- Zustand der Zeichnung
  const KANTEN = kanten(), HYBRID_BAHNEN = hybridBahn();
  const puls = new Map<string, number>(), wachs = new Map<string, number>();
  const STAUB = Array.from({ length: 42 }, (_, i) => { const a = i * 2.39996, r = 110 + ((i * 137) % 660); return { x: Math.cos(a) * r, y: Math.sin(a) * r, s: 1.5 + (i % 4), p: i * 0.7 }; });
  let zeit = 0;

  const hexEcken = (c: Ctx, x: number, y: number, R: number, dreh = 0) => {
    c.beginPath();
    for (let i = 0; i < 6; i++) { const a = dreh + (Math.PI / 3) * i, px = x + Math.cos(a) * R, py = y + Math.sin(a) * R; if (i) c.lineTo(px, py); else c.moveTo(px, py); }
    c.closePath();
  };

  const zeichne = (dt: number) => {
    if (!ctx) return;
    const dpr = groesse();
    if (!W || !H) return;
    zeit += dt;
    const t = zeit, a = ansicht, z = a.z, c = ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - a.x * z), dpr * (H / 2 - a.y * z));
    const x0 = a.x - W / 2 / z - 120, x1 = a.x + W / 2 / z + 120, y0 = a.y - H / 2 / z - 120, y1 = a.y + H / 2 / z + 120;
    const sicht = (x: number, y: number, r = 0) => x + r > x0 && x - r < x1 && y + r > y0 && y - r < y1;

    // Plasma-Teilchen und Pfad-Schimmer
    c.globalCompositeOperation = 'lighter';
    for (const zw of ZWEIGE) {
      const p = POLAR(zw.winkel, 380);
      if (sicht(p.x, p.y, 300)) glow(c, zw.farbe, p.x, p.y, 300, 0.045 + 0.012 * Math.sin(t * 0.7 + zw.winkel));
    }
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(190,255,230,0.14)';
    for (const p of STAUB) {
      const x = p.x + Math.sin(t * 0.21 + p.p) * 14, y = p.y + Math.cos(t * 0.17 + p.p) * 14;
      if (!sicht(x, y)) continue;
      c.beginPath(); c.arc(x, y, p.s, 0, Math.PI * 2); c.fill();
    }

    const sel = offen && offen !== 'kern' ? knoten(offen) : undefined;
    const vorausIds = new Map((sel?.voraus ?? []).map((v) => [v.id, (stand.verbraucht[v.id] ?? 0) >= v.rang]));

    // ---- Bahnen (Voraussetzungen)
    c.lineCap = 'round';
    for (const b of KANTEN) {
      const p = knoten(b.von), k = knoten(b.nach); if (!p || !k) continue;
      const r0 = trefferR(p), r1 = trefferR(k), dx = k.lage.x - p.lage.x, dy = k.lage.y - p.lage.y, d = Math.hypot(dx, dy) || 1;
      const a0 = { x: p.lage.x + (dx / d) * (r0 + 5), y: p.lage.y + (dy / d) * (r0 + 5) }, b0 = { x: k.lage.x - (dx / d) * (r1 + 5), y: k.lage.y - (dy / d) * (r1 + 5) };
      if (!sicht((a0.x + b0.x) / 2, (a0.y + b0.y) / 2, d / 2 + 20)) continue;
      const cp = bogenPunkt(a0, b0, (b.seed - 0.5) * 0.28 + Math.sin(t * 0.8 + b.seed * 12) * 0.04);
      const zust = knotenZustand(k, stand), quelleAn = (stand.verbraucht[p.id] ?? 0) > 0, aktiv = zust === 'gekauft' && quelleAn;
      const hervor = sel && sel.id === b.nach && vorausIds.has(b.von);
      const wg = wachs.get(b.nach), wp = wg === undefined ? 1 : clamp((t - wg) / 0.8, 0, 1);
      c.beginPath(); c.moveTo(a0.x, a0.y); c.quadraticCurveTo(cp[0], cp[1], b0.x, b0.y);
      c.strokeStyle = 'rgba(12,4,26,0.72)'; c.lineWidth = 9; c.stroke();
      if (aktiv) {
        c.strokeStyle = hex(b.farbe, 0.82); c.lineWidth = 4.2;
        if (wp < 1) {
          c.beginPath(); c.moveTo(a0.x, a0.y);
          for (let i = 1; i <= 14; i++) { const q = quad(a0, cp, b0, (i / 14) * wp); c.lineTo(q[0], q[1]); }
        }
        c.stroke();
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 2; i++) {
          const u = (t * 0.3 + i / 2 + b.seed) % 1;
          if (u > wp) continue;
          const q = quad(a0, cp, b0, u);
          glow(c, b.farbe, q[0], q[1], 11, 0.8 * Math.sin(Math.PI * u) + 0.08);
          c.fillStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.arc(q[0], q[1], 1.9, 0, Math.PI * 2); c.fill();
        }
        c.globalCompositeOperation = 'source-over';
      } else {
        const ver = zust === 'verfuegbar' && quelleAn;
        c.strokeStyle = ver ? hex(b.farbe, 0.3 + 0.14 * Math.sin(t * 2.4 + b.seed * 9)) : 'rgba(150,130,190,0.14)';
        c.lineWidth = ver ? 3 : 2.1;
        c.setLineDash(ver ? [] : [6, 9]); c.stroke(); c.setLineDash([]);
      }
      if (hervor) {
        c.strokeStyle = vorausIds.get(b.von) ? 'rgba(170,255,190,0.9)' : 'rgba(255,110,130,0.9)';
        c.lineWidth = 2; c.setLineDash([4, 8]); c.lineDashOffset = -t * 30;
        c.beginPath(); c.moveTo(a0.x, a0.y); c.quadraticCurveTo(cp[0], cp[1], b0.x, b0.y); c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
      }
    }

    // ---- Hybrid-Querverbindungen (biologische Brücken zwischen den Pfaden)
    for (const h of HYBRID_BAHNEN) {
      const k = knoten(h.hybrid)!; if (!sicht(k.lage.x, k.lage.y, 320)) continue;
      const offenH = (stand.verbraucht[k.id] ?? 0) > 0, bereit = aufHybridBereit(k);
      for (const [ziel, farbe] of [[h.a, h.fa], [h.b, h.fb]] as const) {
        const cp = bogenPunkt(k.lage, ziel, 0.18 + 0.05 * Math.sin(t * 0.9 + h.seed * 9));
        c.beginPath(); c.moveTo(k.lage.x, k.lage.y); c.quadraticCurveTo(cp[0], cp[1], ziel.x, ziel.y);
        c.strokeStyle = 'rgba(12,4,26,0.65)'; c.lineWidth = 8; c.stroke();
        c.strokeStyle = offenH ? hex(farbe, 0.85) : bereit ? hex(farbe, 0.42 + 0.14 * Math.sin(t * 2 + h.seed * 9)) : hex(farbe, 0.16);
        c.lineWidth = offenH ? 3.6 : 2.4; c.setLineDash(offenH ? [] : [8, 10]); c.lineDashOffset = -t * 14; c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
        if (offenH) { c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 2; i++) { const q = quad(k.lage, cp, ziel, (t * 0.22 + i / 2 + h.seed) % 1); glow(c, farbe, q[0], q[1], 9, 0.7); } c.globalCompositeOperation = 'source-over'; }
      }
    }

    // ---- der Zellkern
    if (sicht(0, 0, 190)) {
      const pul = 1 + 0.045 * Math.sin(t * 2.2), R = EVO_ANSICHT.kernR * pul;
      c.globalCompositeOperation = 'lighter'; glow(c, KERN_FARBE, 0, 0, R * 2.8, 0.42 + 0.14 * Math.sin(t * 2.2)); c.globalCompositeOperation = 'source-over';
      c.beginPath();
      for (let i = 0; i <= 52; i++) { const th = (i / 52) * Math.PI * 2, r = R * (1 + 0.05 * Math.sin(3 * th + t * 1.3) + 0.03 * Math.sin(5 * th - t * 0.9)); if (i) c.lineTo(Math.cos(th) * r, Math.sin(th) * r); else c.moveTo(Math.cos(th) * r, Math.sin(th) * r); }
      const gr = c.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.1, 0, 0, R * 1.05);
      gr.addColorStop(0, '#ffc8ec'); gr.addColorStop(0.45, '#c24ab8'); gr.addColorStop(1, '#3a0f5c');
      c.fillStyle = gr; c.fill(); c.strokeStyle = 'rgba(255,214,244,0.85)'; c.lineWidth = 3.4; c.stroke();
      for (let i = 0; i < 5; i++) { const th = t * (0.25 + i * 0.05) + i * 1.26, r = R * (0.48 + 0.12 * Math.sin(t * 0.7 + i)); c.fillStyle = i % 2 ? 'rgba(255,240,170,0.8)' : 'rgba(170,255,230,0.75)'; c.beginPath(); c.arc(Math.cos(th) * r, Math.sin(th) * r, 4.5 + (i % 3), 0, Math.PI * 2); c.fill(); }
      c.globalCompositeOperation = 'lighter'; glow(c, '#ffffff', 0, 0, R * 0.75, 0.5); c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#fff2fb'; c.beginPath(); c.arc(0, 0, R * 0.27, 0, Math.PI * 2); c.fill();
      if (offen === 'kern') { c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2.5; c.setLineDash([10, 8]); c.lineDashOffset = -t * 20; c.beginPath(); c.arc(0, 0, R + 15, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); c.lineDashOffset = 0; }
    }

    // ---- die 130 Knoten
    for (const k of EVO_KNOTEN) {
      const p = k.lage;
      const rMax = trefferR(k);
      if (!sicht(p.x, p.y, rMax * 3)) continue;
      const farbe = pfadFarbe(k), zust = knotenZustand(k, stand), st = stufeVon(k.id, stand), seed = p.x * 0.013 + p.y * 0.007;
      const pz = puls.get(k.id), pp = pz === undefined ? 1 : clamp((t - pz) / 0.7, 0, 1);
      const isHybrid = k.art === 'hybrid';
      const sc = (pp < 1 ? 1 + 0.26 * Math.sin(Math.PI * pp) : 1) * (k.art === 'ultimativ' ? 1 + 0.045 * Math.sin(t * 2.6 + seed) : 1);
      const r = SKILL_RADIUS[k.art] * sc;
      const bereit = kaufLage(k, stand, konto).lage === 'bereit';
      // Schimmer
      if (zust !== 'gesperrt') {
        c.globalCompositeOperation = 'lighter';
        if (isHybrid) glow(c, pfadFarbe(k), p.x, p.y, r * 2.4, zust === 'gekauft' ? 0.42 : 0.18 + (bereit ? 0.16 : 0.06) * Math.sin(t * 3 + seed));
        else glow(c, farbe, p.x, p.y, r * (zust === 'gekauft' ? 2.5 : 2.1), zust === 'gekauft' ? 0.55 + 0.1 * Math.sin(t * 2 + seed) : (bereit ? 0.32 : 0.16) + (bereit ? 0.2 : 0.08) * Math.sin(t * 3 + seed));
        c.globalCompositeOperation = 'source-over';
      }
      if (k.art === 'passiv' || k.art === 'spez') {
        // kleine / größere Kreise mit Zellkern
        c.beginPath(); c.arc(p.x, p.y, r, 0, Math.PI * 2);
        if (zust === 'gekauft') { const g = c.createRadialGradient(p.x - r * 0.3, p.y - r * 0.35, r * 0.1, p.x, p.y, r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, farbe); g.addColorStop(1, hex(farbe, 0.55)); c.fillStyle = g; }
        else c.fillStyle = zust === 'verfuegbar' ? 'rgba(30,14,56,0.94)' : 'rgba(16,7,32,0.9)';
        c.fill();
        c.lineWidth = k.art === 'spez' ? 3.6 : 2.8;
        c.strokeStyle = zust === 'gekauft' ? 'rgba(255,255,255,0.88)' : zust === 'verfuegbar' ? hex(farbe, 0.62 + 0.3 * Math.sin(t * 3 + seed)) : 'rgba(150,130,190,0.3)';
        c.stroke();
        if (k.art === 'spez') { c.beginPath(); c.arc(p.x, p.y, r * 0.72, 0, Math.PI * 2); c.lineWidth = 1.8; c.strokeStyle = hex(farbe, zust === 'gesperrt' ? 0.18 : 0.55); c.stroke(); }
        c.fillStyle = zust === 'gekauft' ? 'rgba(255,255,255,0.9)' : zust === 'verfuegbar' ? hex(farbe, 0.55) : 'rgba(110,90,150,0.28)';
        c.beginPath(); c.arc(p.x + Math.sin(t * 0.8 + seed) * (k.art === 'spez' ? 5 : 3), p.y + Math.cos(t * 0.7 + seed) * (k.art === 'spez' ? 5 : 3), r * (k.art === 'spez' ? 0.36 : 0.28), 0, Math.PI * 2); c.fill();
        // Rang-Bögen außen
        const seg = (Math.PI * 2) / k.rang, gap = k.rang > 1 ? 0.2 : 0, rr = r + (k.art === 'spez' ? 9 : 7);
        c.lineWidth = k.art === 'spez' ? 4 : 3.4;
        for (let i = 0; i < k.rang; i++) {
          c.strokeStyle = i < st ? '#ffffff' : zust === 'gesperrt' ? 'rgba(150,130,190,0.14)' : hex(farbe, 0.28);
          c.beginPath(); c.arc(p.x, p.y, rr, -Math.PI / 2 + i * seg + gap / 2, -Math.PI / 2 + (i + 1) * seg - gap / 2); c.stroke();
        }
      } else if (k.art === 'synergie' || k.art === 'hybrid') {
        // Sechseck: Synergie in Pfadfarbe, Hybrid zweifarbig
        const R = ECK_RADIUS(r), dreh = Math.PI / 6;
        hexEcken(c, p.x, p.y, R, dreh);
        if (isHybrid && k.paar) {
          const fa = zweig(k.paar[0]).farbe, fb = zweig(k.paar[1]).farbe;
          const g = c.createLinearGradient(p.x - R, p.y - R, p.x + R, p.y + R);
          if (zust === 'gekauft') { g.addColorStop(0, fa); g.addColorStop(1, fb); } else { g.addColorStop(0, hex(fa, 0.22)); g.addColorStop(1, hex(fb, 0.22)); }
          c.fillStyle = zust === 'gekauft' ? g : (zust === 'verfuegbar' ? 'rgba(24,10,46,0.95)' : 'rgba(16,7,32,0.9)');
          if (zust === 'gekauft') { c.fill(); c.strokeStyle = '#ffffff'; c.lineWidth = 3.2; c.stroke(); }
          else {
            c.fill();
            c.lineWidth = 3;
            c.strokeStyle = hex(fa, zust === 'verfuegbar' ? 0.75 : 0.25); c.beginPath(); c.moveTo(p.x + Math.cos(dreh) * R * 0, p.y); // Strich-Umweg: halbe Kante
            c.save(); c.strokeStyle = zust === 'verfuegbar' ? hex(fa, 0.85) : 'rgba(150,130,190,0.3)';
            c.beginPath(); for (let i = 0; i < 4; i++) { const ang = dreh + (Math.PI / 3) * i, px = p.x + Math.cos(ang) * R, py = p.y + Math.sin(ang) * R; if (i) c.lineTo(px, py); else c.moveTo(px, py); } c.stroke();
            c.strokeStyle = zust === 'verfuegbar' ? hex(fb, 0.85) : 'rgba(150,130,190,0.3)';
            c.beginPath(); for (let i = 3; i < 7; i++) { const ang = dreh + (Math.PI / 3) * i, px = p.x + Math.cos(ang) * R, py = p.y + Math.sin(ang) * R; if (i > 3) c.lineTo(px, py); else c.moveTo(px, py); } c.stroke();
            c.restore();
          }
          // innerer zweiter Ring
          c.strokeStyle = zust === 'gesperrt' ? 'rgba(150,130,190,0.25)' : 'rgba(255,255,255,0.65)'; c.lineWidth = 1.8;
          hexEcken(c, p.x, p.y, R * 0.58, dreh); c.stroke();
        } else {
          if (zust === 'gekauft') { const g = c.createRadialGradient(p.x - R * 0.3, p.y - R * 0.3, 2, p.x, p.y, R); g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, farbe); g.addColorStop(1, hex(farbe, 0.5)); c.fillStyle = g; }
          else c.fillStyle = zust === 'verfuegbar' ? 'rgba(30,14,56,0.94)' : 'rgba(16,7,32,0.9)';
          c.fill(); c.lineWidth = 3.2;
          c.strokeStyle = zust === 'gekauft' ? 'rgba(255,255,255,0.9)' : zust === 'verfuegbar' ? hex(farbe, 0.65 + 0.3 * Math.sin(t * 3 + seed)) : 'rgba(150,130,190,0.32)';
          c.stroke();
          c.fillStyle = zust === 'gesperrt' ? 'rgba(110,90,150,0.3)' : hex(farbe, zust === 'gekauft' ? 0.95 : 0.7);
          hexEcken(c, p.x, p.y, R * 0.48, dreh); c.fill();
        }
        if (st > 0) { c.strokeStyle = '#ffffff'; c.lineWidth = 2.2; c.beginPath(); c.arc(p.x, p.y, R * 0.82, 0, Math.PI * 2); c.stroke(); }
      } else {
        // ultimative Evolution: großer pulsierender Zellkern mit wabernder Membran
        const R = r * (1 + 0.045 * Math.sin(t * 2.2 + seed));
        c.beginPath();
        for (let i = 0; i <= 40; i++) { const th = (i / 40) * Math.PI * 2, rr = R * (1 + 0.06 * Math.sin(3 * th + t * 1.6 + seed) + 0.04 * Math.sin(4 * th - t * 1.1)); if (i) c.lineTo(p.x + Math.cos(th) * rr, p.y + Math.sin(th) * rr); else c.moveTo(p.x + Math.cos(th) * rr, p.y + Math.sin(th) * rr); }
        if (zust === 'gekauft') { const g = c.createRadialGradient(p.x - R * 0.3, p.y - R * 0.35, R * 0.08, p.x, p.y, R * 1.05); g.addColorStop(0, '#ffffff'); g.addColorStop(0.32, farbe); g.addColorStop(0.8, hex(farbe, 0.75)); g.addColorStop(1, '#2a0b4a'); c.fillStyle = g; }
        else c.fillStyle = zust === 'verfuegbar' ? 'rgba(34,14,62,0.96)' : 'rgba(14,6,28,0.94)';
        c.fill(); c.lineWidth = 3.8;
        c.strokeStyle = zust === 'gekauft' ? '#ffffff' : zust === 'verfuegbar' ? hex(farbe, 0.68 + 0.3 * Math.sin(t * 2.8 + seed)) : 'rgba(150,130,190,0.38)';
        c.stroke();
        c.fillStyle = zust === 'gekauft' ? 'rgba(255,255,255,0.92)' : zust === 'verfuegbar' ? hex(farbe, 0.6) : 'rgba(110,90,150,0.3)';
        c.beginPath(); c.arc(p.x, p.y, R * 0.32, 0, Math.PI * 2); c.fill();
        if (zust === 'gekauft') { c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, R * 0.62, 0, Math.PI * 2); c.stroke(); }
      }
      // Kaufwelle
      if (pp < 1) { c.strokeStyle = hex(farbe, 1 - pp); c.lineWidth = 4 * (1 - pp) + 1; c.beginPath(); c.arc(p.x, p.y, r * (1.2 + 1.8 * pp), 0, Math.PI * 2); c.stroke(); }
      // ausgewählt / gehovert / Voraussetzung
      const mark = sel?.id === k.id || hover === k.id;
      if (mark) {
        c.strokeStyle = '#ffffff'; c.lineWidth = 2.4; c.setLineDash([9, 7]); c.lineDashOffset = -t * 24;
        c.beginPath(); c.arc(p.x, p.y, rMax + 17, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
      } else if (vorausIds.has(k.id)) {
        c.strokeStyle = vorausIds.get(k.id) ? 'rgba(150,255,170,0.95)' : 'rgba(255,100,120,0.95)'; c.lineWidth = 3;
        c.beginPath(); c.arc(p.x, p.y, rMax + 15 + 3 * Math.sin(t * 5), 0, Math.PI * 2); c.stroke();
      }
    }

    // ---- Schrift (Bildpunkte, kollisionsfrei)
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    // Pfadnamen außen an ihrer Richtung
    for (const zw of ZWEIGE) {
      const p = POLAR(zw.winkel, 728), [sx, sy] = netzZuBild(a, W, H, p.x, p.y);
      if (sx < -90 || sx > W + 90 || sy < -30 || sy > H + 30) continue;
      c.font = '700 15px "Lilita One", Fredoka, sans-serif';
      const w = c.measureText(zw.name.toUpperCase()).width;
      c.fillStyle = 'rgba(10,2,22,0.62)'; c.beginPath(); c.roundRect?.(sx - w / 2 - 10, sy - 19, w + 20, 38, 19); c.fill?.();
      c.fillStyle = hex(zw.farbe, 0.98); c.fillText(zw.name.toUpperCase(), sx, sy - 7);
      c.font = '600 10px Fredoka, sans-serif'; c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillText(zw.kurz, sx, sy + 9);
    }
    // Knotennamen nur wo Platz ist (keine überlappenden Texte)
    const labelRects: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const prio = (k: SkillDef): number => (sel?.id === k.id || hover === k.id ? 100 : 0) + ((stand.verbraucht[k.id] ?? 0) > 0 ? 40 : 0) + (k.art === 'ultimativ' ? 30 : k.art === 'hybrid' ? 26 : k.art === 'spez' ? 22 : 10);
    const namen = [...EVO_KNOTEN].sort((p, q) => prio(q) - prio(p));
    c.font = '600 12px Fredoka, sans-serif';
    for (const k of namen) {
      const st = stand.verbraucht[k.id] ?? 0, art = k.art;
      const wichtig = sel?.id === k.id || hover === k.id;
      if (!wichtig && (z < EVO_ANSICHT.labelAb || (z < 1.02 && art === 'passiv' && !st) || (z < 0.9 && art !== 'ultimativ' && art !== 'hybrid'))) continue;
      const p = k.lage, [sx, sy] = netzZuBild(a, W, H, p.x, p.y + trefferR(k) + 15);
      if (sx < -40 || sx > W + 40 || sy < 8 || sy > H - 8) continue;
      const name = k.name, tw = c.measureText(name).width + 14, x0 = sx - tw / 2, y0 = sy - 9, x1 = sx + tw / 2, y1 = sy + 9;
      if (labelRects.some((q) => x0 < q.x1 + 4 && x1 > q.x0 - 4 && y0 < q.y1 + 3 && y1 > q.y0 - 3)) continue;
      labelRects.push({ x0, y0, x1, y1 });
      c.fillStyle = art === 'ultimativ' || art === 'hybrid' ? 'rgba(12,4,26,0.78)' : 'rgba(12,4,26,0.5)';
      if (c.roundRect) { c.beginPath(); c.roundRect(x0, y0, tw, 18, 9); c.fill(); }
      c.fillStyle = wichtgFarbe(art, st, sel?.id === k.id || hover === k.id, pfadFarbe(k)); c.fillText(name, sx, sy + 0.5);
    }
  };
  const wichtgFarbe = (art: string, st: number, wichtig: boolean, farbe: string): string => wichtig ? '#ffffff' : st > 0 ? hex(farbe, 0.95) : art === 'ultimativ' || art === 'hybrid' ? 'rgba(255,255,255,0.82)' : 'rgba(220,210,245,0.65)';
  const aufHybridBereit = (k: SkillDef): boolean => !!k.paar && k.paar.every((p) => punkteImPfad(p, stand) >= hybridSchwelle(k));

  // ---- Schleife: nur solange offen und sichtbar (hidden pausiert)
  let raf = 0, last = 0;
  const sichtbar = () => !(document as { hidden?: boolean }).hidden;
  const schritt = (now: number) => {
    raf = 0;
    if (leaving) return;
    const dt = last ? clamp((now - last) / 1000, 0, 0.05) : 1 / 60;
    last = now;
    if (flug) {
      flug.t += dt;
      const u = clamp(flug.t / flug.dauer, 0, 1), e = 1 - (1 - u) ** 3;
      ansicht = begrenze({ x: flug.von.x + (flug.nach.x - flug.von.x) * e, y: flug.von.y + (flug.nach.y - flug.von.y) * e, z: flug.von.z + (flug.nach.z - flug.von.z) * e }, W, H);
      if (u >= 1) flug = null;
    }
    if (schwung && !finger.size) {
      ansicht = ziehe(ansicht, schwung[0] * dt, schwung[1] * dt, W, H);
      const f = Math.exp(-dt * 5); schwung = [schwung[0] * f, schwung[1] * f];
      if (Math.hypot(schwung[0], schwung[1]) < 8) schwung = null;
    }
    if (sichtbar()) zeichne(dt);
    if (sichtbar()) raf = requestAnimationFrame(schritt);
  };
  const starte = () => { if (!raf && !leaving && sichtbar()) { last = 0; raf = requestAnimationFrame(schritt); } };
  const onVis = () => { if (sichtbar()) starte(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } };
  starte();

  // ---- Blatt
  const bildVon = (id: string): [number, number] => {
    const p = id === 'kern' ? { x: 0, y: 0 } : (knoten(id)?.lage ?? { x: 0, y: 0 }), r = canvas.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    const [sx, sy] = netzZuBild(ansicht, W, H, p.x, p.y);
    return [r.left + sx, r.top + sy];
  };
  const malBlatt = () => {
    if (!offen) { blatt.setAttribute('hidden', ''); blatt.innerHTML = ''; feld.classList.remove('blatt-offen'); return; }
    const k = offen === 'kern' ? null : knoten(offen);
    blatt.innerHTML = k ? blattHtml(k, held, stand, konto) : kernHtml(stand, konto);
    blatt.removeAttribute('hidden'); feld.classList.add('blatt-offen');
  };
  const oeffne = (id: string, fliegen = true) => {
    const neu = offen !== id; offen = id; malBlatt();
    if (neu) audio.play('tap', 0.6, id === 'kern' ? 0.8 : 1.1);
    if (fliegen) {
      const p = id === 'kern' ? { x: 0, y: 0 } : (knoten(id)?.lage ?? { x: 0, y: 0 });
      const unten = W < 720, z = Math.max(ansicht.z, 0.72);
      fliege({ x: p.x + (unten ? 0 : W * 0.17 / z), y: p.y + (unten ? H * 0.17 / z : 0), z });
    }
    const kf = blatt.querySelector<HTMLElement>('[data-kauf]');
    ((kf && !kf.hasAttribute('disabled') ? kf : blatt.querySelector('[data-blatt-zu]')) as HTMLElement | null)?.focus?.({ preventScroll: true });
  };
  const schliesse = () => { if (!offen) return; offen = null; malBlatt(); audio.play('tap', 0.5, 0.9); };

  // ---- Kopfzeile aktualisieren
  const malKopf = () => {
    const kEl = root.querySelector('[data-konto]'); if (kEl) kEl.textContent = nice(konto);
    const st = punkteStand(stand);
    const pEl = root.querySelector('[data-punkte]'); if (pEl) pEl.textContent = String(st.frei);
    const sEl = root.querySelector('[data-punkte]')?.parentElement?.querySelector('small'); if (sEl) sEl.textContent = `frei · ${st.verbraucht}/${st.verdient} investiert`;
    const kauf = root.querySelector<HTMLButtonElement>('[data-punkt-kauf]');
    const preis = naechsterPunktPreis(stand);
    if (kauf) {
      kauf.textContent = st.verdient >= SKILL_PUNKTE.max ? 'Alle Punkte' : `Punkt kaufen · ${nice(preis)} DNA`;
      if (st.verdient >= SKILL_PUNKTE.max || konto < preis) kauf.setAttribute('disabled', ''); else kauf.removeAttribute('disabled');
    }
    const neu = root.querySelector<HTMLButtonElement>('[data-neu]');
    if (neu) { if (st.verbraucht > 0) neu.removeAttribute('disabled'); else neu.setAttribute('disabled', ''); neu.textContent = neuBereit ? 'Wirklich alles zurücksetzen?' : 'Neu verteilen'; neu.classList.toggle('bestaetigen', neuBereit); }
  };
  const neuLesen = () => { stand = evoStand(); konto = dnaKonto(); malKopf(); if (offen) malBlatt(); };
  const weg1 = onDna(() => { if (!leaving) neuLesen(); });
  const weg2 = onEvo(() => { if (!leaving) neuLesen(); });

  const kaufe = (id: string, knopf: Element | null) => {
    const k = knoten(id); if (!k) return;
    const r = kaufeKnoten(id);
    if (!r.ok) {
      audio.play('tap', 0.4, 0.6);
      knopf?.classList.remove('nein'); void (knopf as HTMLElement | null)?.offsetWidth; knopf?.classList.add('nein');
      neuLesen(); return;
    }
    stand = evoStand(); konto = dnaKonto();
    puls.set(id, zeit); if (r.stufe === 1) wachs.set(id, zeit);
    audio.play('grow', 0.9, 1); later(160, () => audio.play('levelup', 0.35, 1.25));
    const farbe = pfadFarbe(k), [x, y] = bildVon(id);
    fx.flare(x, y, 150, farbe, 0.7, 'overlay'); fx.burst(x, y, farbe, 26, 300, 'overlay');
    if (knopf) { const b = knopf.getBoundingClientRect(); fx.flash(b.left + b.width / 2, b.top + b.height / 2, b.width * 0.6, b.height, farbe, 0.8, 0.45, 'overlay'); }
    malKopf(); malBlatt();
  };
  const punktKaufen = (knopf: Element | null) => {
    const r = kaufePunkte(1, konto);
    if (!r.ok) {
      audio.play('tap', 0.35, 0.6);
      knopf?.classList.remove('nein'); void (knopf as HTMLElement | null)?.offsetWidth; knopf?.classList.add('nein');
      neuLesen(); return;
    }
    stand = evoStand(); konto = dnaKonto();
    audio.play('grow', 0.85, 1.15); later(120, () => audio.play('levelup', 0.3, 1.2));
    if (knopf) { const b = knopf.getBoundingClientRect(); fx.flare(b.left + b.width / 2, b.top + b.height / 2, b.width, '#9aff6a', 0.55, 'overlay'); fx.burst(b.left + b.width / 2, b.top + b.height / 2, '#9aff6a', 22, 240, 'overlay'); }
    malKopf(); if (offen) malBlatt();
  };
  const neuVerteilen = () => {
    if (!neuBereit) { neuBereit = true; if (neuTimer) window.clearTimeout(neuTimer); neuTimer = window.setTimeout(() => { neuTimer = 0; neuBereit = false; if (!leaving) malKopf(); }, 3800); malKopf(); audio.play('tap', 0.5, 1.1); return; }
    neuBereit = false; if (neuTimer) { window.clearTimeout(neuTimer); neuTimer = 0; }
    const r = verteileNeu();
    stand = evoStand();
    audio.play('grow', 0.7, 0.8); later(140, () => audio.play('tap', 0.5, 1.3));
    const [x, y] = bildVon('kern'); fx.flare(x, y, 220, KERN_FARBE, 0.75, 'overlay'); fx.burst(x, y, KERN_FARBE, 36, 340, 'overlay');
    malKopf(); if (offen) malBlatt();
    return r;
  };

  // ---- Zeiger: ziehen, zwei Finger, antippen, Hover
  const finger = new Map<number, { x: number; y: number }>();
  let tipp: { id: number; x: number; y: number; zeit: number; weit: number } | null = null;
  let schwung: [number, number] | null = null;
  let letzteBew: { x: number; y: number; t: number } | null = null;
  const lokal = (ev: PointerEvent | WheelEvent): [number, number] => { const r = canvas.getBoundingClientRect?.() ?? { left: 0, top: 0 }; return [ev.clientX - r.left, ev.clientY - r.top]; };
  const hilfeWeg = () => root.querySelector('[data-hilfe]')?.classList.add('weg');
  const mitte = (): [[number, number], number] => { const [p, q] = [...finger.values()]; return [[(p.x + q.x) / 2, (p.y + q.y) / 2], Math.hypot(p.x - q.x, p.y - q.y)]; };
  const zeigeTipp = (id: string | null, x: number, y: number) => {
    if (!id || id === 'kern') { tippEl.setAttribute('hidden', ''); return; }
    const k = knoten(id); if (!k) { tippEl.setAttribute('hidden', ''); return; }
    const st = stufeVon(k.id, stand), l = kaufLage(k, stand, konto);
    const zusatz = Object.keys(k.wirkung).length ? wirkungText(k) : k.bedingung;
    tippEl.innerHTML = `<b style="color:${pfadFarbe(k)}">${esc(k.name)}</b><small>${esc(artName(k.art))} · Rang ${st}/${k.rang}${k.art === 'passiv' || k.art === 'spez' ? ` · je Rang ${esc(zusatz)}` : ''}</small><em>${l.lage === 'bereit' ? 'Antippen zum Investieren' : l.lage === 'keine-punkte' ? 'Antippen · kein freier Punkt' : l.lage === 'nicht-verfuegbar' ? 'Noch nicht kaufbar' : 'Antippen für Details'}</em>`;
    tippEl.removeAttribute('hidden');
    const tw = tippEl.offsetWidth || 220, th = tippEl.offsetHeight || 64;
    tippEl.style.left = `${clamp(x + 16, 8, W - tw - 8)}px`;
    tippEl.style.top = `${clamp(y - th - 10, 8, H - th - 8)}px`;
  };
  const onDown = (ev: PointerEvent) => {
    if (ev.button !== undefined && ev.button > 0) return;
    const [x, y] = lokal(ev);
    finger.set(ev.pointerId, { x, y }); canvas.setPointerCapture?.(ev.pointerId);
    flug = null; schwung = null;
    tipp = finger.size === 1 ? { id: ev.pointerId, x, y, zeit: performance.now(), weit: 0 } : null;
    letzteBew = { x, y, t: performance.now() }; wake();
    if (finger.size > 1) { hover = null; tippEl.setAttribute?.('hidden', ''); }
  };
  const onMove = (ev: PointerEvent) => {
    const alt = finger.get(ev.pointerId);
    const [x, y] = lokal(ev);
    if (!alt) {
      // Maus-Hover (nur Desktop): Tooltip und Ring
      if (ev.pointerType === 'mouse') { const id = trefferKnoten(ansicht, W, H, x, y); hover = id && id !== 'kern' ? id : null; zeigeTipp(hover, x, y); }
      return;
    }
    if (finger.size >= 2) {
      const [m0, d0] = mitte(); finger.set(ev.pointerId, { x, y });
      const [m1, d1] = mitte(); ansicht = pinch(ansicht, m0, d0, m1, d1, W, H); hilfeWeg(); return;
    }
    finger.set(ev.pointerId, { x, y }); ansicht = ziehe(ansicht, x - alt.x, y - alt.y, W, H);
    if (tipp) { tipp.weit = Math.max(tipp.weit, Math.hypot(x - tipp.x, y - tipp.y)); if (tipp.weit > 8) hilfeWeg(); }
    const now = performance.now();
    if (letzteBew && now > letzteBew.t) { const k = 1000 / Math.max(8, now - letzteBew.t); schwung = [(x - letzteBew.x) * k, (y - letzteBew.y) * k]; }
    letzteBew = { x, y, t: now };
  };
  const onUp = (ev: PointerEvent) => {
    if (!finger.has(ev.pointerId)) return;
    finger.delete(ev.pointerId);
    const war = tipp; tipp = null;
    if (ev.type === 'pointercancel') { schwung = null; return; }
    if (letzteBew && performance.now() - letzteBew.t > 90) schwung = null;
    if (war && war.id === ev.pointerId && war.weit <= 8 && performance.now() - war.zeit < 650) {
      schwung = null;
      const [x, y] = lokal(ev), id = trefferKnoten(ansicht, W, H, x, y);
      if (id) oeffne(id); else if (offen) schliesse();
      tippEl.setAttribute?.('hidden', '');
    }
  };
  const onLeave = () => { hover = null; tippEl.setAttribute?.('hidden', ''); };
  const onWheel = (ev: WheelEvent) => {
    ev.preventDefault(); const [x, y] = lokal(ev); flug = null;
    ansicht = zoomeUm(ansicht, Math.exp(-clamp(ev.deltaY, -120, 120) * (ev.ctrlKey ? 0.01 : 0.0022)), x, y, W, H); hilfeWeg();
  };
  canvas.addEventListener('pointerdown', onDown as EventListener);
  canvas.addEventListener('pointermove', onMove as EventListener);
  canvas.addEventListener('pointerup', onUp as EventListener);
  canvas.addEventListener('pointercancel', onUp as EventListener);
  canvas.addEventListener('pointerleave', onLeave as EventListener);
  canvas.addEventListener('wheel', onWheel as EventListener, { passive: false } as AddEventListenerOptions);
  document.addEventListener?.('visibilitychange', onVis);

  // ---- Knöpfe
  const zoomKnopf = (dir: number) => {
    if (dir === 0) { fliege(startAnsicht(W, H), 0.6); return; }
    const z = flug ? flug.nach.z : ansicht.z, g = zoomGrenzen(W, H), nz = clamp(z * (dir > 0 ? 1.4 : 1 / 1.4), g.min, g.max);
    fliege({ x: ansicht.x, y: ansicht.y, z: nz }, 0.28);
  };
  const leave = (el: Element | null) => {
    if (leaving) return; leaving = true; audio.play('tap', 0.8);
    if (el) { const r = el.getBoundingClientRect(); fx.flash(r.left + r.width / 2, r.top + r.height / 2, 46, 40, EVO_FARBE, 0.7, 0.4); }
    d.back();
  };
  const wake = () => { const c = audio.context; if (audio.unlock && (!c || c.state === 'suspended')) audio.unlock(); };
  const onClick = (ev: Event) => {
    const at = ev.target as Element; if (!root.contains(at)) return;
    wake();
    const b = at.closest<HTMLElement>('[data-back]'); if (b) { leave(b); return; }
    const zk = at.closest<HTMLElement>('[data-zoom]'); if (zk) { audio.play('tap', 0.4, 1.3); zoomKnopf(Number(zk.dataset.zoom)); hilfeWeg(); return; }
    if (at.closest('[data-blatt-zu]')) { schliesse(); return; }
    const pk = at.closest<HTMLElement>('[data-punkt-kauf]');
    if (pk) { if (!pk.hasAttribute('disabled')) punktKaufen(pk); else { audio.play('tap', 0.3, 0.6); pk.classList.remove('nein'); void pk.offsetWidth; pk.classList.add('nein'); } return; }
    if (at.closest('[data-neu]')) { const btn = at.closest<HTMLElement>('[data-neu]'); if (btn && !btn.hasAttribute('disabled')) neuVerteilen(); return; }
    const kauf = at.closest<HTMLElement>('[data-kauf]');
    if (kauf) { if (!kauf.hasAttribute('disabled')) kaufe(kauf.dataset.kauf!, kauf); else { audio.play('tap', 0.3, 0.6); kauf.classList.remove('nein'); void kauf.offsetWidth; kauf.classList.add('nein'); } return; }
    const hb = at.closest<HTMLElement>('[data-held]'); if (hb) { held = hb.dataset.held as HeroId; audio.play('tap', 0.5, 1.2); malBlatt(); return; }
    const geh = at.closest<HTMLElement>('[data-geh]'); if (geh) { oeffne(geh.dataset.geh!); return; }
  };
  root.addEventListener('click', onClick);
  const onKey = (ev: KeyboardEvent) => {
    if (ev.defaultPrevented || leaving) return;
    const t = ev.target as Node; if (t !== document.body && !root.contains(t)) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape') { if (offen) schliesse(); else leave(root.querySelector('.pg-back')); return; }
    if (ev.key === '+' || ev.key === '=') zoomKnopf(1); else if (ev.key === '-') zoomKnopf(-1); else if (ev.key === '0') zoomKnopf(0);
  };
  window.addEventListener('keydown', onKey);

  audio.play('reveal', 0.22, 0.8);
  later(260, () => { if (!leaving) { const [x, y] = bildVon('kern'); fx.flare(x, y, 180, KERN_FARBE, 0.7, 'overlay'); } });
  later(7000, hilfeWeg);
  (root.querySelector('.pg-back') as HTMLElement | null)?.focus?.({ preventScroll: true });
  malKopf();

  // für Prüfungen: die Ansicht von außen lesen und setzen
  (root as unknown as { evo?: unknown }).evo = {
    get ansicht() { return ansicht; }, set ansicht(v: Ansicht) { ansicht = begrenze(v, W, H); },
    get offen() { return offen; }, get hover() { return hover; }, groesse: () => [W, H], oeffne,
    get neuBereit() { return neuBereit; },
  };

  return () => {
    leaving = true;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    if (neuTimer) { window.clearTimeout(neuTimer); neuTimer = 0; }
    weg1(); weg2();
    window.removeEventListener('keydown', onKey);
    document.removeEventListener?.('visibilitychange', onVis);
    root.removeEventListener('click', onClick);
    canvas.removeEventListener('pointerdown', onDown as EventListener);
    canvas.removeEventListener('pointermove', onMove as EventListener);
    canvas.removeEventListener('pointerup', onUp as EventListener);
    canvas.removeEventListener('pointercancel', onUp as EventListener);
    canvas.removeEventListener('pointerleave', onLeave as EventListener);
    canvas.removeEventListener('wheel', onWheel as EventListener);
    for (const t of timers) window.clearTimeout(t); timers.clear(); sprites.clear();
  };
}

// ---------------------------------------------------------------- Lobby-Kachel
/** wie viele Ränge gerade investierbar wären (Voraussetzungen erfüllt, freier Punkt da oder DNA für den nächsten Punkt reicht) */
export const kaufbar = (s: EvoStand = evoStand(), konto: number = dnaKonto()): number => kaufbarIn(s, konto);
export function evoPunkt(view: Pick<LobbyView, 'stage'>): void {
  const tile = view.stage.closest?.('.lob-body')?.querySelector<HTMLElement>(`[data-tile="${EVO_KACHEL}"]`);
  if (!tile) return;
  tile.querySelector('.evo-punkt')?.remove();
  const s = evoStand(), st = punkteStand(s);
  const n = st.frei > 0 ? kaufbar(s, dnaKonto()) : 0;
  if (!n) return;
  const em = document.createElement('em'); em.className = 'evo-punkt';
  em.setAttribute('aria-label', `${n} ${n === 1 ? 'Zelle lässt' : 'Zellen lassen'} sich entwickeln`); em.textContent = n > 9 ? '9+' : String(n);
  tile.appendChild(em);
}
