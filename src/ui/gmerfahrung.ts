/** Gespräch 14: der zentrale GM-Bereich „Erfahrung & Levelkurve“.
 *
 * Vier Reiter:
 *  - Kurve: Basis, lineare/quadratische Steigerung, globaler Multiplikator, Schwierigkeits-, Planeten- und Stations-Multiplikatoren,
 *    dazu die dynamische Vorschautabelle (Level, Bedarf, kumuliert, Ø Kills, Steigerung).
 *  - Gegner-XP: XP je Gegnerklasse und individuelle XP je UMA-Art (nach Leben, Schaden, Tempo, Fähigkeiten vorgegeben).
 *  - Wellen: Welleneditor für jede Station aller 15 Planeten (Gegner hinzufügen/entfernen, Anzahl, Rolle, Spawnposition, Spawnabstand,
 *    Elitechance, Wellen hinzufügen/entfernen/duplizieren, Gruppen als Vorlage speichern/anwenden) und „Gegnerwellen vorschlagen“
 *    mit Vorschau vor der Übernahme; manuell bearbeitete Wellen werden nur nach Rückfrage überschrieben.
 *  - Übersicht: Kennzahlen je Station und Planet (Gegner, Wellen, Elites, XP, erwartete XP, Level bei Abschluss, Rollen, Leben) und
 *    Abgleich mit den Zielbereichen. Alles wird nach jeder Änderung sofort neu gerechnet.
 * Gespeichert: Erfahrung in `ab.erfahrung.v1`, Wellen in der GM-Welt (`ab.stationen.gm.v1`).
 */
import { GEGNER_TYPEN } from '../game/gegnertypen.ts';
import {
  ALLE_PLANET_IDS, STATION_ROLLEN_NAMEN, STATION_TYP_NAMEN, aendereStationenGm, stationGmZurueckById, stationenGm, stationenVon, welleDaten, welleGegnerAnzahl,
  type GmWelt, type StationConfig, type StationGegner, type StationRolle, type StationWelle,
} from '../game/stationen.ts';
import {
  GEGNER_KLASSEN, KAMPF_ROLLEN, KAMPF_ROLLEN_NAMEN, KLASSEN_NAMEN, KLASSEN_XP_WERK, GRAD_LISTE, GRAD_NAMEN,
  aendereErfahrung, currentErfahrung, durchschnittXpProKill, erfahrungZurueck, klasseVonTyp, kurvenTabelle, planetAnalyse, rolleVonTyp,
  standardUmaXp, stationAnalyse, umaXp, xpFuerLevel, ZIEL_TEXT,
  type ErfahrungConfig, type GegnerKlasse, type SchwierigkeitsGrad,
} from '../game/erfahrung.ts';
import { planetenTypen, wellenVorschlag, WELLEN_GRADE, WELLEN_GRAD_NAMEN, type WellenGrad } from '../game/wellen.ts';
import { check, esc, liste, regler, seite, state, type AuswahlEintrag, type ReglerWert, type Seite } from './gmseite.ts';
import type { GmDeps } from './gm.ts';
import { ICON } from './icons.ts';
import './gmerfahrung.css';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const num = (v: unknown, lo: number, hi: number, def: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};
const int = (v: unknown, lo: number, hi: number, def: number): number => Math.round(num(v, lo, hi, def));

const KLASSEN_OPTIONEN: readonly AuswahlEintrag[] = [];
const FOE_EINTRAG: Record<string, AuswahlEintrag> = Object.fromEntries(
  Object.entries(GEGNER_TYPEN).map(([id, t]) => [id, { v: id, name: t.name, text: `${KLASSEN_NAMEN[klasseVonTyp(id)]} · ${KAMPF_ROLLEN_NAMEN[rolleVonTyp(id)]}`, farbe: '#7affd8' }]),
);

export function mountGmErfahrung(root: HTMLElement, d: GmDeps): () => void {
  let erf: ErfahrungConfig = currentErfahrung();
  let welt: GmWelt = stationenGm();
  let selPlanet = ALLE_PLANET_IDS[0];
  let selStation = '';
  let grad: SchwierigkeitsGrad = 'mittel';
  let vorschlag: { planet: string; stationId: string; grad: WellenGrad; wellen: StationWelle[]; index: number; anzahl: number } | null = null;
  let vorlageName = '';
  let S: Seite;

  const aktiveStationen = (planet = selPlanet) => {
    const p = welt.planeten.find((x) => x.id === planet);
    return (p?.stationen ?? []).map((id) => welt.stationen[id]).filter((e): e is NonNullable<typeof e> => !!e && e.aktiv);
  };
  const stelleSicher = () => {
    if (!welt.planeten.some((p) => p.id === selPlanet)) selPlanet = welt.planeten[0]?.id ?? ALLE_PLANET_IDS[0];
    const list = aktiveStationen();
    if (!list.some((e) => e.id === selStation)) selStation = list[0]?.id ?? '';
  };
  const aktuelleStation = () => welt.stationen[selStation] ?? null;
  const planetName = (id: string) => welt.planeten.find((p) => p.id === id)?.name ?? id;
  const typName = (typ: string): string => STATION_TYP_NAMEN[typ as keyof typeof STATION_TYP_NAMEN] ?? typ;
  const refresh = () => { erf = currentErfahrung(); welt = stationenGm(); stelleSicher(); };

  const stationIndex = (id: string, planet = selPlanet) => aktiveStationen(planet).findIndex((e) => e.id === id);

  const wellenListe = (cfg: StationConfig): StationWelle[] => {
    const n = Math.max(1, Math.min(10, Math.round(cfg.wellen ?? 3)));
    if (Array.isArray(cfg.wellenInhalte) && cfg.wellenInhalte.length >= n) return cfg.wellenInhalte.slice(0, n);
    const out: StationWelle[] = [];
    for (let i = 1; i <= n; i++) out.push(welleDaten(cfg, i));
    return out;
  };
  const wellenSumme = (w: StationWelle): number => welleGegnerAnzahl({ gegner: w.gegner, anzahl: w.anzahl }, 1);

  const aendereStation = (id: string, fn: (cfg: StationConfig) => void, meldung?: string) => {
    welt = aendereStationenGm((d) => {
      const e = d.stationen[id]; if (!e) return;
      fn(e.config);
      e.config.wellenManuell = true;
      e.name = e.config.name;
    });
    stelleSicher();
    if (meldung) S.say(meldung, 'good');
  };

  const setzeErf = (fn: (draft: ErfahrungConfig) => void, meldung?: string) => {
    erf = aendereErfahrung((d) => { fn(d); });
    if (meldung) S.say(meldung, 'good');
  };

  // ------------------------------------------------------------ Regler-Werte
  const reglerWert = (key: string): ReglerWert | null => {
    const L = { lo: 0, hi: 2000, s: 1, fein: 1 };
    if (key === 'basis') return { v: erf.basis, ...L, hi: 2000, werk: 80 };
    if (key === 'linear') return { v: erf.linear, ...L, hi: 1000, werk: 30 };
    if (key === 'quadratisch') return { v: erf.quadratisch, ...L, hi: 500, werk: 5 };
    if (key === 'global') return { v: erf.global, lo: 0.1, hi: 5, s: 0.05, fein: 0.01, stellen: 2, vor: '×', werk: 1 };
    if (key.startsWith('grad:')) {
      const g = key.slice(5) as SchwierigkeitsGrad;
      if (!GRAD_LISTE.includes(g)) return null;
      return { v: erf.proSchwierigkeit[g], lo: 0.1, hi: 5, s: 0.05, fein: 0.01, stellen: 2, vor: '×', werk: 1 };
    }
    if (key.startsWith('klasse:')) {
      const k = key.slice(7) as GegnerKlasse;
      if (!GEGNER_KLASSEN.includes(k)) return null;
      return { v: erf.klassenXp[k], lo: 0, hi: 2000, s: 1, fein: 1, werk: KLASSEN_XP_WERK[k] };
    }
    return null;
  };
  const setzeRegler = (key: string, v: number): boolean => {
    let changed = false;
    const set = (old: number) => { if (old === v) return false; changed = true; return true; };
    if (key === 'basis') { if (set(erf.basis)) erf = aendereErfahrung((d) => { d.basis = Math.round(v); }); return changed; }
    if (key === 'linear') { if (set(erf.linear)) erf = aendereErfahrung((d) => { d.linear = Math.round(v); }); return changed; }
    if (key === 'quadratisch') { if (set(erf.quadratisch)) erf = aendereErfahrung((d) => { d.quadratisch = Math.round(v); }); return changed; }
    if (key === 'global') { if (set(erf.global)) erf = aendereErfahrung((d) => { d.global = v; }); return changed; }
    if (key.startsWith('grad:')) {
      const g = key.slice(5) as SchwierigkeitsGrad;
      if (set(erf.proSchwierigkeit[g])) erf = aendereErfahrung((d) => { d.proSchwierigkeit[g] = v; }); return changed;
    }
    if (key.startsWith('klasse:')) {
      const k = key.slice(7) as GegnerKlasse;
      if (set(erf.klassenXp[k])) erf = aendereErfahrung((d) => { d.klassenXp[k] = Math.round(v); }); return changed;
    }
    return false;
  };

  // ------------------------------------------------------------ Markup-Bausteine
  const zahlenFeld = (field: string, value: number | string, label: string, extra = '') =>
    `<label class="gme-field"><span>${esc(label)}</span><input class="gb-input gme-num" type="number" inputmode="decimal" step="any" autocomplete="off" data-field="${esc(field)}" value="${esc(String(value))}" ${extra}></label>`;
  const kleineZahl = (field: string, value: number | string, label: string, extra = '') =>
    `<label class="gme-kfield"><span>${esc(label)}</span><input class="gb-input gme-num" type="number" inputmode="decimal" step="any" autocomplete="off" data-field="${esc(field)}" value="${esc(String(value))}" ${extra}></label>`;
  const knopf = (act: string, text: string, t = '', cls = '') =>
    `<button type="button" class="gb-btn gme-btn${cls ? ` ${cls}` : ''}" data-act="${esc(act)}"${t !== '' ? ` data-t="${esc(t)}"` : ''}>${text}</button>`;

  const rollenOptionen: readonly AuswahlEintrag[] = KAMPF_ROLLEN.map((r) => ({ v: r, name: KAMPF_ROLLEN_NAMEN[r], text: '' }));

  const foeOptionenFuer = (planet: string): readonly AuswahlEintrag[] =>
    planetenTypen(planet).filter((id) => GEGNER_TYPEN[id]).map((id) => FOE_EINTRAG[id]);

  // ------------------------------------------------------------ Reiter: Kurve
  const kurveHtml = (): string => {
    const avg = durchschnittXpProKill(erf);
    const tab = kurvenTabelle(erf, avg, 30);
    const planetFelder = ALLE_PLANET_IDS.map((id) => kleineZahl(`planet:${id}`, erf.proPlanet[id] ?? 1, planetName(id), 'min="0.1" max="5"')).join('');
    const st = aktiveStationen();
    const stationFelder = st.map((e) => kleineZahl(`station:${e.id}`, erf.proStation[e.id] ?? 1, `${e.config.name}`, 'min="0.1" max="5"')).join('');
    return `
      <section class="gb-card gme-box">
        <h4>Levelkurve</h4>
        <p class="gb-hint">Bedarf für das nächste Level = Basis + linear × (Level − 1) + quadratisch × (Level − 1)². Werksstand: 80 + 30 × (Level − 1) + 5 × (Level − 1)² (Level 1→2 = 80, 2→3 = 115, 3→4 = 160 …). Überschüssige Erfahrung wird beim Level-up vollständig übernommen.</p>
        <div class="gme-regler-grid">
          ${regler('basis', reglerWert('basis')!, { label: 'Basis-XP für das erste Level', sub: 'Level 1 → 2' })}
          ${regler('linear', reglerWert('linear')!, { label: 'Lineare XP-Steigerung', sub: 'je Level +30' })}
          ${regler('quadratisch', reglerWert('quadratisch')!, { label: 'Quadratische XP-Steigerung', sub: 'je Level² +5' })}
          ${regler('global', reglerWert('global')!, { label: 'Globaler XP-Multiplikator', sub: 'gilt für alle Kills' })}
        </div>
      </section>
      <section class="gb-card gme-box">
        <h4>Multiplikatoren</h4>
        <div class="gme-regler-grid">
          ${GRAD_LISTE.map((g) => regler(`grad:${g}`, reglerWert(`grad:${g}`)!, { label: `XP-Multiplikator · ${GRAD_NAMEN[g]}`, sub: 'Schwierigkeitsgrad' })).join('')}
        </div>
        <h5>Pro Planet</h5>
        <div class="gme-feld-grid">${planetFelder}</div>
        <h5>Pro Station · ${esc(planetName(selPlanet))}</h5>
        <div class="gme-feld-grid">${stationFelder || '<span class="gb-hint">Keine Stationen.</span>'}</div>
      </section>
      <section class="gb-card gme-box">
        <h4>Vorschautabelle <small>Ø ${avg.toLocaleString('de-DE', { maximumFractionDigits: 1 })} XP je Gegner</small></h4>
        <p class="gb-hint">Die Tabelle folgt jeder Änderung sofort. „Ø Kills“ = durchschnittliche Gegnerkills für dieses Level, „gesamt“ = bis zum Erreichen des Levels.</p>
        <div class="gme-table-wrap"><table class="gme-table">
          <thead><tr><th>Level</th><th>Benötigte XP</th><th>Kumulierte XP</th><th>Ø Kills</th><th>Ø Kills gesamt</th><th>Steigerung</th></tr></thead>
          <tbody>${tab.map((r) => `<tr><td>${r.level} → ${r.level + 1}</td><td>${r.bedarf.toLocaleString('de-DE')}</td><td>${r.kumuliert.toLocaleString('de-DE')}</td><td>${r.kills.toLocaleString('de-DE', { maximumFractionDigits: 1 })}</td><td>${r.killsGesamt.toLocaleString('de-DE', { maximumFractionDigits: 1 })}</td><td>${r.steigerung > 0 ? `+${r.steigerung.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %` : '–'}</td></tr>`).join('')}</tbody>
        </table></div>
      </section>`;
  };

  // ------------------------------------------------------------ Reiter: Gegner-XP
  const gegnerHtml = (): string => {
    const typen = planetenTypen(selPlanet);
    return `
      <section class="gb-card gme-box">
        <h4>XP nach Gegnerklasse</h4>
        <p class="gb-hint">Basiswerte: Schwarm 3, schwach 6, normal 10, Fernkämpfer 12, Unterstützer/Heiler 15, schwer 20, Elite 40, Miniboss 80, Planetboss 150. Die individuellen Werte unten bauen auf diesen Klassen auf.</p>
        <div class="gme-regler-grid">
          ${GEGNER_KLASSEN.map((k) => regler(`klasse:${k}`, reglerWert(`klasse:${k}`)!, { label: KLASSEN_NAMEN[k], sub: `Werk ${KLASSEN_XP_WERK[k]}` })).join('')}
        </div>
        <div class="gme-toggle-row">
          <button type="button" class="gb-switch${erf.beschworeneGebenXp ? ' on' : ''}" role="switch" aria-checked="${erf.beschworeneGebenXp}" data-act="toggle-beschworene"><i aria-hidden="true"></i><span><b>Beschworene Helfer geben XP</b><small>Standard: nein (Brut, Teilung, Beschwörer-Helfer, Adds)</small></span></button>
        </div>
      </section>
      <section class="gb-card gme-box">
        <h4>Individuelle XP je UMA <small>${esc(planetName(selPlanet))}</small></h4>
        <p class="gb-hint">Vorgabe aus Klasse × Gefährlichkeit (Leben, Schaden, Tempo, besondere Fähigkeiten). Ein eigener Wert überschreibt die Vorgabe; „Zurücksetzen“ stellt sie wieder her. Keine Skalierung mit dem Spielerlevel.</p>
        <div class="gme-uma-list">
          ${typen.map((typ) => {
            const t = GEGNER_TYPEN[typ]; if (!t) return '';
            const std = standardUmaXp(typ, erf);
            const own = typeof erf.umaXp[typ] === 'number';
            const wert = umaXp(typ, erf);
            return `<div class="gme-uma${own ? ' own' : ''}">
              <div class="gme-uma-txt"><b>${esc(t.name)}</b><small>${KLASSEN_NAMEN[klasseVonTyp(typ)]} · ${KAMPF_ROLLEN_NAMEN[rolleVonTyp(typ)]}${own ? ` · Vorgabe ${std}` : ''}</small></div>
              <input class="gb-input gme-num" type="number" inputmode="numeric" min="0" max="5000" step="1" data-field="uma:${esc(typ)}" value="${wert}" aria-label="XP ${esc(t.name)}">
              ${own ? knopf('uma-reset', 'Zurücksetzen', typ, 'gme-mini') : ''}
            </div>`;
          }).join('')}
        </div>
        <div class="gme-row">${knopf('uma-reset-all', 'Alle individuellen Werte zurücksetzen', '', 'gme-mini')}</div>
      </section>`;
  };

  // ------------------------------------------------------------ Reiter: Wellen
  const welleZusammenfassung = (w: StationWelle): string => {
    const teile = w.gegner.filter((g) => GEGNER_TYPEN[g.typ]).map((g) => `${GEGNER_TYPEN[g.typ].name} × ${g.anzahl ?? 0}${g.elite ? ' (Elite)' : ''}`);
    return `${wellenSumme(w)} Gegner: ${teile.join(', ') || 'leer'}`;
  };

  const wellenEditorHtml = (): string => {
    const st = aktuelleStation(); if (!st) return '<section class="gb-card gme-box"><p class="gb-hint">Keine Station ausgewählt.</p></section>';
    const cfg = st.config;
    const idx = stationIndex(st.id);
    const anzahl = aktiveStationen().length;
    const waves = wellenListe(cfg);
    const foeOpts = foeOptionenFuer(selPlanet);
    const vorlagenOpts: readonly AuswahlEintrag[] = erf.vorlagen.map((v, i) => ({ v: String(i), name: v.name, text: welleZusammenfassung(v.welle) }));
    const stufenText = typName(cfg.typ);
    const manuell = cfg.wellenManuell === true;
    return `
      <section class="gb-card gme-box">
        <h4>Station wählen</h4>
        <div class="gme-chips">${ALLE_PLANET_IDS.map((id) => `<button type="button" class="gb-opt${id === selPlanet ? ' sel' : ''}" data-act="planet" data-v="${id}">${esc(planetName(id))}</button>`).join('')}</div>
        <div class="gme-chips">${aktiveStationen().map((e, i) => `<button type="button" class="gb-opt${e.id === selStation ? ' sel' : ''}" data-act="station" data-v="${esc(e.id)}">${i + 1}. ${esc(e.config.name)} <small>${esc(STATION_TYP_NAMEN[e.config.typ] ?? e.config.typ)}</small></button>`).join('')}</div>
        <p class="gb-hint"><b>${esc(cfg.name)}</b> · ${esc(stufenText)} · Station ${idx + 1}/${anzahl} · ${waves.length} Wellen · ${waves.reduce((n, w) => n + wellenSumme(w), 0)} Gegner${manuell ? ' · von Hand bearbeitet' : ''}</p>
      </section>
      <section class="gb-card gme-box">
        <h4>Gegnerwellen vorschlagen</h4>
        <p class="gb-hint">Erzeugt aus Planet, Stationsposition und Schwierigkeitsgrad eine passende Konstellation. Der Vorschlag wird erst nach deiner Bestätigung übernommen; manuell bearbeitete Wellen werden nur nach Rückfrage überschrieben.</p>
        <div class="gme-row">
          <span class="gme-label">Schwierigkeitsgrad</span>
          ${WELLEN_GRADE.map((g) => `<button type="button" class="gb-opt${g === grad ? ' sel' : ''}" data-act="grad" data-v="${g}">${WELLEN_GRAD_NAMEN[g]}</button>`).join('')}
          ${knopf('vorschlag', 'Gegnerwellen vorschlagen', '', 'gme-apply')}
          ${knopf('station-reset', 'Station auf Werk zurücksetzen', st.id, 'gme-mini')}
        </div>
        ${vorschlag && vorschlag.stationId === st.id ? (() => {
          const neuCfg: StationConfig = { ...clone(cfg), wellenInhalte: clone(vorschlag.wellen), wellen: vorschlag.wellen.length };
          const vorher = stationAnalyse(cfg, st.id, selPlanet, erf, { level: 1, xp: 0 }, vorschlag.grad);
          const nachher = stationAnalyse(neuCfg, st.id, selPlanet, erf, { level: 1, xp: 0 }, vorschlag.grad);
          const aend = (a: number, b: number) => (a === b ? `${b}` : `${a} → <b>${b}</b>`);
          return `<div class="gme-vorschlag">
            <b>Vorschlag · ${esc(planetName(vorschlag.planet))} · ${esc(cfg.name)} · ${WELLEN_GRAD_NAMEN[vorschlag.grad]}</b>
            <ul class="gme-vlist">${vorschlag.wellen.map((w, i) => `<li><b>Welle ${i + 1}</b> (${wellenSumme(w)} Gegner): ${esc(welleZusammenfassung(w))}</li>`).join('')}</ul>
            <p class="gb-hint">Gegner ${aend(vorher.gesamtGegner, nachher.gesamtGegner)} · Elites ${aend(vorher.eliteAnzahl, nachher.eliteAnzahl)} · XP ${aend(vorher.xpErwartet, nachher.xpErwartet)} · Leben ${aend(vorher.hp, nachher.hp)} · Level ${aend(vorher.levelEnde, nachher.levelEnde)}</p>
            ${manuell ? '<p class="gme-warn">Diese Station wurde von Hand bearbeitet. „Übernehmen“ fragt vor dem Überschreiben noch einmal nach.</p>' : ''}
            <div class="gme-row">${knopf('vorschlag-apply', 'Vorschlag übernehmen', '', 'gme-apply')}${knopf('vorschlag-discard', 'Verwerfen', '', 'gme-mini')}</div>
          </div>`;
        })() : ''}
      </section>
      <section class="gb-card gme-box">
        <h4>Wellen bearbeiten <small>${esc(cfg.name)}</small></h4>
        <div class="gme-row">
          ${knopf('welle-add', '+ Welle hinzufügen', '', 'gb-add')}
          <label class="gme-inline"><span>Vorlagenname</span><input class="gb-input" type="text" maxlength="40" autocomplete="off" data-field="vorlage-name" value="${esc(vorlageName)}" placeholder="z. B. Panzerwall"></label>
        </div>
        ${erf.vorlagen.length ? `<div class="gme-vorlagen"><b>Vorlagen:</b> ${erf.vorlagen.map((v, i) => `<span class="gme-chip">${esc(v.name)} <button type="button" class="gme-x" data-act="vorlage-del" data-t="${i}" aria-label="Vorlage ${esc(v.name)} löschen">×</button></span>`).join('')}</div>` : ''}
        <div class="gme-waves">
          ${waves.map((w, wi) => {
            const meta = welleDaten(cfg, wi + 1);
            const summe = wellenSumme(w);
            return `<div class="gme-wave">
              <div class="gme-wave-head">
                <div><b>Welle ${wi + 1}</b><small>${summe} Gegner · Spawnabstand ${(w.abstand ?? 0.32).toLocaleString('de-DE')} s · Elitechance ${(w.eliteChance ?? 0).toLocaleString('de-DE')} %${w.spawn ? ` · Position (${w.spawn.x}, ${w.spawn.z})` : ' · Ring um den Blob'}</small></div>
                <div class="gme-row">
                  ${knopf('welle-dup', 'Duplizieren', String(wi), 'gme-mini')}
                  ${knopf('welle-save-vorlage', 'Als Vorlage', String(wi), 'gme-mini')}
                  ${knopf('welle-del', 'Entfernen', String(wi), 'gme-mini gme-danger')}
                </div>
              </div>
              <div class="gme-wave-settings">
                ${kleineZahl(`welle-abstand:${wi}`, w.abstand ?? 0.32, 'Spawnabstand (s)', 'min="0.05" max="3" step="0.01"')}
                ${kleineZahl(`welle-elitechance:${wi}`, w.eliteChance ?? 0, 'Elitechance (%)', 'min="0" max="100" step="1"')}
                ${kleineZahl(`welle-spawnx:${wi}`, w.spawn ? w.spawn.x : '', 'Spawn X (leer = Ring)', 'step="0.5"')}
                ${kleineZahl(`welle-spawnz:${wi}`, w.spawn ? w.spawn.z : '', 'Spawn Z (leer = Ring)', 'step="0.5"')}
                ${erf.vorlagen.length ? `<div class="gme-vorlage-wahl">${liste('welle-vorlage', String(wi), '', vorlagenOpts, `Vorlage für Welle ${wi + 1} anwenden`)}</div>` : ''}
              </div>
              <div class="gme-foes">
                ${w.gegner.map((g, gi) => {
                  const rolle = g.rolle ?? rolleVonTyp(g.typ);
                  return `<div class="gme-foe">
                    <div class="gme-foe-top"><b>Gegner ${gi + 1}</b>${knopf('welle-foe-elite', g.elite ? 'Elite ✓' : 'Elite', `${wi}:${gi}`, `gme-mini${g.elite ? ' gme-on' : ''}`)}${knopf('welle-foe-del', 'Entfernen', `${wi}:${gi}`, 'gme-mini gme-danger')}</div>
                    <div class="gme-foe-grid">
                      <div class="gme-select"><span>Gegnerart</span>${liste('welle-foe-typ', `${wi}:${gi}`, g.typ, foeOpts, `Gegnerart Welle ${wi + 1} Gegner ${gi + 1}`)}</div>
                      <div class="gme-select"><span>Rolle</span>${liste('welle-foe-rolle', `${wi}:${gi}`, rolle, rollenOptionen, `Rolle Welle ${wi + 1} Gegner ${gi + 1}`)}</div>
                      ${kleineZahl(`welle-foe-anzahl:${wi}:${gi}`, g.anzahl ?? 1, 'Anzahl', 'min="1" max="20" step="1"')}
                      ${kleineZahl(`welle-foe-level:${wi}:${gi}`, g.level, 'Level', 'min="1" max="10" step="1"')}
                    </div>
                  </div>`;
                }).join('')}
              </div>
              <div class="gme-row">${knopf('welle-foe-add', `+ Gegnerart für Welle ${wi + 1}`, String(wi), 'gb-add')}</div>
              <p class="gb-hint">${esc(welleZusammenfassung(w))}</p>
            </div>`;
          }).join('')}
        </div>
      </section>`;
  };

  // ------------------------------------------------------------ Reiter: Übersicht
  const rollenText = (r: Record<string, number>): string =>
    KAMPF_ROLLEN.filter((k) => (r[k] ?? 0) > 0).map((k) => `${KAMPF_ROLLEN_NAMEN[k]} ${Math.round((r[k] ?? 0) * 10) / 10}`).join(' · ') || '–';
  const uebersichtHtml = (): string => {
    const a = planetAnalyse(selPlanet, welt, erf, grad);
    const zielFehlt = a.stationen.filter((s) => s.ziel && !s.zielOk);
    return `
      <section class="gb-card gme-box">
        <h4>Balancing-Übersicht</h4>
        <div class="gme-chips">${ALLE_PLANET_IDS.map((id) => `<button type="button" class="gb-opt${id === selPlanet ? ' sel' : ''}" data-act="planet" data-v="${id}">${esc(planetName(id))}</button>`).join('')}</div>
        <div class="gme-row">
          <span class="gme-label">Schwierigkeitsgrad</span>
          ${WELLEN_GRADE.map((g) => `<button type="button" class="gb-opt${g === grad ? ' sel' : ''}" data-act="grad" data-v="${g}">${WELLEN_GRAD_NAMEN[g]}</button>`).join('')}
        </div>
        <p class="gb-hint">Zielbereiche (7 Stationen, Leicht): ${esc(ZIEL_TEXT)}. Bei mehr oder weniger Stationen werden die Bereiche anteilig übertragen; Stationen ohne Kampf geben keine Erfahrung.</p>
        <div class="gme-summary">
          <div><small>Gegner gesamt</small><b>${a.gesamtGegner}</b></div>
          <div><small>Wellen</small><b>${a.wellen}</b></div>
          <div><small>Elitegegner</small><b>${a.eliteAnzahl}</b></div>
          <div><small>XP gesamt</small><b>${a.xpGesamt.toLocaleString('de-DE')}</b></div>
          <div><small>Erwartete XP</small><b>${a.xpErwartet.toLocaleString('de-DE')}</b></div>
          <div><small>Level bei Abschluss</small><b>${a.levelEnde}</b></div>
          <div><small>Gegner-Leben gesamt</small><b>${a.hp.toLocaleString('de-DE')}</b></div>
        </div>
        <p class="gb-hint"><b>Rollen:</b> ${esc(rollenText(a.rollen))}</p>
        ${zielFehlt.length ? `<p class="gme-warn">Zielbereich verfehlt bei: ${zielFehlt.map((s) => `${esc(s.name)} (Level ${s.levelEnde}, Ziel ${s.ziel![0]}–${s.ziel![1]})`).join(' · ')}</p>` : '<p class="gb-hint">Alle Stationen mit Zielbereich liegen im Ziel.</p>'}
      </section>
      <section class="gb-card gme-box">
        <h4>Je Station</h4>
        <div class="gme-table-wrap"><table class="gme-table gme-station-table">
          <thead><tr><th>Station</th><th>Gegner</th><th>Wellen</th><th>Elites</th><th>XP gesamt</th><th>Erwartet</th><th>Level</th><th>Ziel</th><th>Rollen</th><th>Leben</th></tr></thead>
          <tbody>${a.stationen.map((s) => `<tr>
            <td><b>${s.nr}. ${esc(s.name)}</b><small>${esc(typName(s.typ))}</small></td>
            <td>${s.gesamtGegner}</td><td>${s.wellen}</td><td>${s.eliteAnzahl}</td>
            <td>${s.xpGesamt.toLocaleString('de-DE')}</td><td>${s.xpErwartet.toLocaleString('de-DE')}</td>
            <td>${s.levelEnde}${s.levelups > 0 ? ` <small>(+${s.levelups})</small>` : ''}</td>
            <td>${s.ziel ? `${s.ziel[0]}–${s.ziel[1]} ${s.zielOk ? '✓' : '⚠'}` : '–'}</td>
            <td>${esc(rollenText(s.rollen))}</td>
            <td>${s.hp.toLocaleString('de-DE')}</td>
          </tr>`).join('')}</tbody>
        </table></div>
      </section>`;
  };

  // ------------------------------------------------------------ Aktionen
  const applyVorschlag = () => {
    if (!vorschlag) return;
    const v = vorschlag;
    const cfg = welt.stationen[v.stationId]?.config; if (!cfg) return;
    welt = aendereStationenGm((d) => {
      const e = d.stationen[v.stationId]; if (!e) return;
      e.config.wellenInhalte = clone(v.wellen);
      e.config.wellen = v.wellen.length;
      e.config.wellenManuell = true;
      e.name = e.config.name;
    });
    vorschlag = null;
    stelleSicher();
    S.say('Vorschlag übernommen – die Wellen sind gespeichert.', 'good');
  };

  const wellenAktion = (a: string, t: string, v: string) => {
    const st = aktuelleStation(); if (!st) return;
    const cfg = st.config;
    const wi = Number(t);
    const waves = clone(wellenListe(cfg));
    if (a === 'welle-add') {
      if (cfg.wellen >= 10) { S.say('Mehr als 10 Wellen gehen nicht.', 'warn'); return; }
      const letzte = waves[waves.length - 1];
      const pool = planetenTypen(selPlanet).filter((id) => GEGNER_TYPEN[id]);
      const typ = pool[0] ?? 'kebo';
      const neu: StationWelle = letzte ? clone(letzte) : { anzahl: 4, gegner: [{ typ, level: 1, anteil: 100, anzahl: 4 }], abstand: 0.3, eliteChance: 0 };
      neu.gegner = neu.gegner.slice(0, 1).map((g) => ({ ...g, anzahl: Math.min(4, g.anzahl ?? 4) }));
      waves.push(neu);
      aendereStation(st.id, (c) => { c.wellenInhalte = waves; c.wellen = waves.length; }, 'Welle hinzugefügt.');
      return;
    }
    if (a === 'welle-del') {
      if (waves.length <= 1) { S.say('Mindestens eine Welle bleibt.', 'warn'); return; }
      waves.splice(wi, 1);
      aendereStation(st.id, (c) => { c.wellenInhalte = waves; c.wellen = waves.length; }, 'Welle entfernt.');
      return;
    }
    if (a === 'welle-dup') {
      if (cfg.wellen >= 10) { S.say('Mehr als 10 Wellen gehen nicht.', 'warn'); return; }
      waves.splice(wi + 1, 0, clone(waves[wi]));
      aendereStation(st.id, (c) => { c.wellenInhalte = waves; c.wellen = waves.length; }, 'Welle dupliziert.');
      return;
    }
    if (a === 'welle-save-vorlage') {
      const name = (vorlageName.trim() || `Vorlage ${erf.vorlagen.length + 1}`).slice(0, 40);
      const welle = clone(waves[wi]);
      setzeErf((d) => { const i = d.vorlagen.findIndex((x) => x.name === name); if (i >= 0) d.vorlagen[i] = { name, welle }; else d.vorlagen.push({ name, welle }); }, `Vorlage „${name}“ gespeichert.`);
      vorlageName = '';
      return;
    }
    if (a === 'vorlage-del') {
      const i = Number(t);
      setzeErf((d) => { if (i >= 0 && i < d.vorlagen.length) d.vorlagen.splice(i, 1); }, 'Vorlage gelöscht.');
      return;
    }
    if (a === 'welle-vorlage') {
      const i = Number(v);
      const vor = erf.vorlagen[i]; if (!vor) return;
      waves[wi] = clone(vor.welle);
      aendereStation(st.id, (c) => { c.wellenInhalte = waves; c.wellen = waves.length; }, `Vorlage „${vor.name}“ auf Welle ${wi + 1} angewendet.`);
      return;
    }
    if (a === 'welle-foe-add') {
      const wave = waves[wi]; if (!wave) return;
      if (wave.gegner.length >= 10) { S.say('Höchstens 10 Gegnerarten je Welle.', 'warn'); return; }
      const pool = planetenTypen(selPlanet).filter((id) => GEGNER_TYPEN[id]);
      const typ = pool.find((id) => !wave.gegner.some((g) => g.typ === id)) ?? pool[0] ?? 'kebo';
      wave.gegner.push({ typ, level: 1, anteil: 10, anzahl: 1, rolle: rolleVonTyp(typ) });
      wave.anzahl = Math.min(12, Math.max(1, wave.gegner.reduce((n, g) => n + (g.anzahl ?? 0), 0)));
      aendereStation(st.id, (c) => { c.wellenInhalte = waves; }, 'Gegnerart hinzugefügt.');
      return;
    }
    if (a === 'welle-foe-del') {
      const [w, gi] = t.split(':').map(Number);
      const wave = waves[w]; if (!wave) return;
      if (wave.gegner.length <= 1) { S.say('Mindestens eine Gegnerart bleibt je Welle.', 'warn'); return; }
      wave.gegner.splice(gi, 1);
      wave.anzahl = Math.min(12, Math.max(1, wave.gegner.reduce((n, g) => n + (g.anzahl ?? 0), 0)));
      aendereStation(st.id, (c) => { c.wellenInhalte = waves; }, 'Gegner entfernt.');
      return;
    }
    if (a === 'welle-foe-elite') {
      const [w, gi] = t.split(':').map(Number);
      const g = waves[w]?.gegner[gi]; if (!g) return;
      if (g.elite) delete g.elite; else g.elite = true;
      aendereStation(st.id, (c) => { c.wellenInhalte = waves; }, '');
      return;
    }
    if (a === 'welle-foe-typ') {
      const [w, gi] = t.split(':').map(Number);
      const g = waves[w]?.gegner[gi]; if (!g || !GEGNER_TYPEN[v]) return;
      g.typ = v; g.rolle = rolleVonTyp(v);
      aendereStation(st.id, (c) => { c.wellenInhalte = waves; }, '');
      return;
    }
    if (a === 'welle-foe-rolle') {
      const [w, gi] = t.split(':').map(Number);
      const g = waves[w]?.gegner[gi]; if (!g || !(KAMPF_ROLLEN as readonly string[]).includes(v)) return;
      g.rolle = v as StationRolle;
      aendereStation(st.id, (c) => { c.wellenInhalte = waves; }, '');
      return;
    }
    if (a === 'station-reset') {
      welt = stationGmZurueckById(st.id);
      vorschlag = null;
      stelleSicher();
      S.say('Station auf die Werk-Werte zurückgesetzt.', 'good');
      return;
    }
    if (a === 'vorschlag') {
      const idx = stationIndex(st.id);
      const anz = aktiveStationen().length;
      const wellen = wellenVorschlag(selPlanet, Math.max(0, idx), anz, grad as WellenGrad);
      vorschlag = { planet: selPlanet, stationId: st.id, grad: grad as WellenGrad, wellen, index: idx, anzahl: anz };
      S.say('Vorschlag erstellt – bitte prüfen und übernehmen.', 'good');
      return;
    }
    if (a === 'vorschlag-discard') { vorschlag = null; S.say('Vorschlag verworfen.'); return; }
    if (a === 'vorschlag-apply') {
      if (!vorschlag) return;
      const manuell = cfg.wellenManuell === true || JSON.stringify(cfg) !== JSON.stringify(welt.stationen[st.id]?.werk);
      if (manuell) { S.confirm = 'vorschlag-confirm'; S.render(); return; }
      applyVorschlag();
      return;
    }
  };

  // ------------------------------------------------------------ Seite
  S = seite(root, d, {
    colour: '#c8a0ff', icon: ICON.sterne(), title: 'Erfahrung & Levelkurve',
    lead: 'Levelkurve, Gegner-XP, Wellen und die Balancing-Übersicht für alle 15 Planeten. Alles wird sofort gespeichert und gilt ab dem nächsten Lauf.',
    line: 'Game Master · Erfahrung & Levelkurve',
    tabs: [['kurve', 'Kurve'], ['gegner', 'Gegner-XP'], ['wellen', 'Wellen'], ['uebersicht', 'Übersicht']],
    tab: 'kurve',
  }, {
    draw(tab) {
      refresh();
      if (tab === 'gegner') return gegnerHtml();
      if (tab === 'wellen') return wellenEditorHtml();
      if (tab === 'uebersicht') return uebersichtHtml();
      return kurveHtml();
    },
    tools() {
      return `<div class="gme-row">${knopf('reset-erf', 'Erfahrung & Kurve auf Werk zurücksetzen', '', 'gme-danger')}</div><p class="gb-hint">${state(false, 'Einstellungen werden sofort gespeichert')}</p>`;
    },
    act(a, el, ev) {
      const v = el.dataset.v ?? '', t = el.dataset.t ?? '';
      if (a === 'planet') { selPlanet = v; selStation = ''; vorschlag = null; refresh(); S.render(); return; }
      if (a === 'station') { selStation = v; vorschlag = null; refresh(); S.render(); return; }
      if (a === 'grad') { grad = v as SchwierigkeitsGrad; S.render(); return; }
      if (a === 'toggle-beschworene') { setzeErf((dd) => { dd.beschworeneGebenXp = !dd.beschworeneGebenXp; }, ''); S.render(); return; }
      if (a === 'uma-reset') { setzeErf((dd) => { delete dd.umaXp[t]; }, ''); S.render(); return; }
      if (a === 'uma-reset-all') { setzeErf((dd) => { dd.umaXp = {}; }, 'Alle individuellen XP zurückgesetzt.'); S.render(); return; }
      if (a === 'reset-erf') { S.confirm = 'reset-erf'; S.render(); return; }
      wellenAktion(a, t, v);
      S.render();
    },
    answer(key, _el) {
      if (key === 'reset-erf') { erf = erfahrungZurueck(); S.say('Erfahrung & Kurve stehen wieder auf dem Werkstand.', 'good'); }
      else if (key === 'vorschlag-confirm') { applyVorschlag(); }
      S.render();
    },
    change(el) {
      const f = el.dataset.field ?? '';
      if (!f) return;
      const raw = el.value;
      if (f === 'vorlage-name') { vorlageName = raw; return; }
      if (f.startsWith('uma:')) {
        const typ = f.slice(4);
        const n = int(raw, 0, 5000, umaXp(typ as never, erf));
        setzeErf((dd) => { dd.umaXp[typ] = n; }, '');
        S.render(); return;
      }
      if (f.startsWith('planet:')) {
        const id = f.slice(7); const n = num(raw, 0.1, 5, 1);
        setzeErf((dd) => { if (n === 1) delete dd.proPlanet[id]; else dd.proPlanet[id] = Math.round(n * 1000) / 1000; }, '');
        S.render(); return;
      }
      if (f.startsWith('station:')) {
        const id = f.slice(8); const n = num(raw, 0.1, 5, 1);
        setzeErf((dd) => { if (n === 1) delete dd.proStation[id]; else dd.proStation[id] = Math.round(n * 1000) / 1000; }, '');
        S.render(); return;
      }
      const st = aktuelleStation(); if (!st) return;
      const waves = clone(wellenListe(st.config));
      const m = /^welle-(abstand|elitechance|spawnx|spawnz):(\d+)$/.exec(f);
      if (m) {
        const wi = Number(m[2]), w = waves[wi]; if (!w) return;
        if (m[1] === 'abstand') w.abstand = num(raw, 0.05, 3, 0.32);
        else if (m[1] === 'elitechance') w.eliteChance = num(raw, 0, 100, 0);
        else {
          const x = m[1] === 'spawnx' ? raw.trim() : w.spawn ? String(w.spawn.x) : '';
          const z = m[1] === 'spawnz' ? raw.trim() : w.spawn ? String(w.spawn.z) : '';
          if (x === '' || z === '') delete w.spawn;
          else w.spawn = { x: num(x, -16.5, 16.5, 0), z: num(z, -20.5, 20.5, 0) };
        }
        aendereStation(st.id, (c) => { c.wellenInhalte = waves; }, '');
        S.render(); return;
      }
      const m2 = /^welle-foe-(anzahl|level):(\d+):(\d+)$/.exec(f);
      if (m2) {
        const wi = Number(m2[2]), gi = Number(m2[3]), w = waves[wi], g = w?.gegner[gi]; if (!w || !g) return;
        if (m2[1] === 'anzahl') { g.anzahl = int(raw, 1, 20, g.anzahl ?? 1); w.anzahl = Math.min(12, Math.max(1, w.gegner.reduce((n, x) => n + (x.anzahl ?? 0), 0))); }
        else g.level = int(raw, 1, 10, g.level);
        aendereStation(st.id, (c) => { c.wellenInhalte = waves; }, '');
        S.render(); return;
      }
    },
    escape() {
      if (vorschlag) { vorschlag = null; return true; }
      return false;
    },
  });
  return () => S.stop();
}
