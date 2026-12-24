/** Overnight 01 (Lowkey): GM-Seite „Galaxien & Planetensterne“.
 * Bearbeitet die drei aktiven Galaxien und die inaktiven Vorlagen (Name, Reihenfolge, aktiv, Schwelle, beitragende
 * Galaxien, Planeten, Meilensteine), warnt vor unerreichbaren Schwellen und verwaisten Planeten, zeigt den
 * Fortschrittsrechner und eine filterbare Tabelle über alle Stationen (auch Station 8/9 und neue Welten). */
import type { Audio } from '../audio/audio.ts';
import type { UiFx } from './uivfx/fx.ts';
import { chevron } from './lobbyicons.ts';
import { ICON } from './icons.ts';
import { seite, esc, state, check, textField, liste, type Seite, type AuswahlEintrag } from './gmseite.ts';
import {
  GRAD_IDS, GRAD_INFO, GALAXIEN_STANDARD, ZIEL_IDS, ZIEL_INFO, ZUSATZ_ZIELE, zusatzZielFuer,
  aendereGalaxien, fortschrittsRechner, galaxieById, galaxieEntfernen, galaxieHinzufuegen, galaxieMaxSterne,
  galaxieSchwelleText, galaxieSterne, galaxieVerschieben, galaxienKonfig, galaxienListe, galaxienWarnungen,
  galaxienZurueck, planetGehoertZu, planetSterne,
  speichereGalaxien, zeitlimitFuer, type GalaxieDef, type GalaxienKonfig, type PlanetGrad,
} from '../game/galaxien.ts';
import { aendereStationenGm, begegnungAendern, begegnungById, planetenListe, stationKonfigById, stationenGm } from '../game/stationen.ts';
import { ARTEFACTS, type PartId } from '../game/data.ts';
import { OVERNIGHT_SET_BONI, OVERNIGHT_SET_PARTS } from '../game/overnightInhalte.ts';
import { OVERNIGHT_BEGEGNUNGEN, OVERNIGHT_SETS, OVERNIGHT_ARTEFAKT_IDS, OVERNIGHT_MARK } from '../game/overnightInhalte.ts';
import type { GmDeps } from './gm.ts';
import './gmgalaxien.css';

export interface GmGalaxienDeps extends GmDeps { /** in den Stationseditor wechseln (optional) */ stationen?: () => void; }

type Tab = 'galaxien' | 'tabelle' | 'rechner' | 'inhalte';
const TABS: readonly (readonly [Tab, string])[] = [['galaxien', 'Galaxien'], ['tabelle', 'Stationen & Filter'], ['rechner', 'Fortschritt & Test'], ['inhalte', OVERNIGHT_MARK]];
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const deepEqual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const MARK = 'Overnight 01';

function leereFilter() {
  return { galaxie: 'alle', planet: 'alle', station: 'alle', grad: 'alle', typ: 'alle', aktiv: 'alle', suche: '' };
}
type Filter = ReturnType<typeof leereFilter>;

export function mountGmGalaxien(root: HTMLElement, d: GmGalaxienDeps): () => void {
  const { audio } = d;
  let saved: GalaxienKonfig = clone(galaxienKonfig());
  let draft: GalaxienKonfig = clone(saved);
  let editId: string | null = null;
  let preview = false;
  let tab: Tab = 'galaxien';
  let filter: Filter = leereFilter();
  let newName = '';
  let neuerNameFeld = false;
  let dirtyTab = false;
  let S = null as unknown as Seite;

  const dirty = () => !deepEqual(draft, saved);
  const fac = () => !dirty() && deepEqual(draft, GALAXIEN_STANDARD as unknown as GalaxienKonfig);
  const planetListe = () => planetenListe();
  const planetDef = (id: string) => planetListe().find((p) => p.id === id);
  const welt = () => stationenGm();
  const galaxieVonPlanet = (id: string): GalaxieDef | undefined => draft.galaxien.find((g) => g.planeten.includes(id));
  const aktiveGalaxien = () => draft.galaxien.filter((g) => g.aktiv);

  const normalisiereFilter = () => {
    // ungültige Unterauswahlen zurücksetzen, sobald sich der Filter ändert
    const g = filter.galaxie !== 'alle' ? draft.galaxien.find((x) => x.id === filter.galaxie) : null;
    if (filter.galaxie !== 'alle' && !g) filter.galaxie = 'alle';
    const planets = planetListe().filter((p) => !g || g.planeten.includes(p.id));
    if (filter.planet !== 'alle' && !planets.some((p) => p.id === filter.planet)) filter.planet = 'alle';
    const pl = filter.planet !== 'alle' ? planets.find((p) => p.id === filter.planet) : null;
    const maxStation = Math.max(0, ...(pl ? [pl.id] : planets.map((p) => p.id)).map((id) => (welt().planeten.find((p) => p.id === id)?.stationen.length ?? 0)));
    if (filter.station !== 'alle' && !(Number(filter.station) >= 1 && Number(filter.station) <= maxStation)) filter.station = 'alle';
    if (filter.grad !== 'alle' && !GRAD_IDS.includes(filter.grad as PlanetGrad)) filter.grad = 'alle';
    if (filter.typ !== 'alle' && !['kampf', 'boss', 'npc'].includes(filter.typ)) filter.typ = 'alle';
    if (filter.aktiv !== 'alle' && !['aktiv', 'inaktiv'].includes(filter.aktiv)) filter.aktiv = 'alle';
  };

  const stationRows = () => {
    normalisiereFilter();
    const w = welt();
    const rows: { galaxie: GalaxieDef | undefined; planetId: string; planetName: string; planetAktiv: boolean; stationId: string; nr: number; name: string; typ: string; aktiv: boolean; cfg: ReturnType<typeof stationKonfigById> }[] = [];
    for (const g of draft.galaxien) {
      for (const pid of g.planeten) {
        const p = w.planeten.find((x) => x.id === pid); if (!p) continue;
        const active = p.stationen.filter((sid) => w.stationen[sid]);
        active.forEach((sid, i) => {
          const e = w.stationen[sid]; const cfg = stationKonfigById(sid) ?? e.config;
          rows.push({ galaxie: g, planetId: pid, planetName: p.name, planetAktiv: p.aktiv, stationId: sid, nr: i + 1, name: cfg.name, typ: cfg.typ, aktiv: e.aktiv, cfg });
        });
      }
    }
    return rows.filter((r) => {
      if (filter.galaxie !== 'alle' && r.galaxie?.id !== filter.galaxie) return false;
      if (filter.planet !== 'alle' && r.planetId !== filter.planet) return false;
      if (filter.station !== 'alle' && r.nr !== Number(filter.station)) return false;
      if (filter.typ !== 'alle' && r.typ !== filter.typ) return false;
      if (filter.aktiv === 'aktiv' && !r.aktiv) return false;
      if (filter.aktiv === 'inaktiv' && r.aktiv) return false;
      if (filter.suche.trim()) {
        const q = filter.suche.trim().toLowerCase();
        if (!`${r.name} ${r.planetName} ${r.stationId} ${r.galaxie?.name ?? ''}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  };

  const warnungenHtml = (): string => {
    const ws = galaxienWarnungen(draft, planetListe());
    return ws.length ? `<section class="gb-card gx-warnbox"><h4>Warnungen <small>${ws.length}</small></h4><ul class="gx-warns">${ws.map((w) => `<li data-warn="${w.art}"><b>${esc(w.art)}</b> · ${esc(w.text)}</li>`).join('')}</ul></section>` : '<p class="gb-hint gx-ok">Keine Warnungen: alle Planeten sind zugeordnet, alle Schwellen erreichbar.</p>';
  };

  const confirmBox = (): string => {
    const key = S?.confirm; if (!key) return '';
    if (key === 'reset') return S.ask(key, 'Alle Galaxien auf die Werkseinstellung zurücksetzen? Spielersterne, Spielerfortschritt und bereits gewährte Belohnungen bleiben erhalten; gespeichert wird erst nach Bestätigung.', 'Ja, zurücksetzen');
    if (key.startsWith('del:')) {
      const id = key.slice(4); const g = draft.galaxien.find((x) => x.id === id);
      if (!g) return '';
      const beitrag = draft.galaxien.filter((x) => x.beitragende.includes(id)).map((x) => x.name);
      return S.ask(key, `Galaxie „${esc(g.name)}“ entfernen?<br><small>Betroffen: ${g.planeten.length} Planet(en) werden unzugeordnet${beitrag.length ? `; beitragende Verweise in ${beitrag.join(', ')}` : ''}. Spielerfortschritt, Sterne und gewährte Belohnungen bleiben erhalten.</small>`, 'Ja, Galaxie entfernen');
    }
    return '';
  };

  const galaxienTab = (): string => {
    if (editId) return galaxieEditor(editId);
    const rechner = fortschrittsRechner();
    const rows = draft.galaxien.map((g, i) => {
      const max = galaxieMaxSterne(g.id, draft);
      const sterne = galaxieSterne(g.id);
      return `<article class="gb-card gx-gcard${g.aktiv ? '' : ' gx-off'}" data-galaxie="${esc(g.id)}" style="--gc:${g.farben.staub}">
        <header class="gx-ghead"><span class="gx-swatch" style="--a:${g.farben.staub};--b:${g.farben.riss};--c:${g.farben.bogen}"></span>
          <div><h3>${esc(g.name)} <em class="gx-mark">${MARK}</em></h3><small>${esc(g.thema)} · ${g.aktiv ? 'aktiv' : 'inaktiv (Vorlage)'} · max. ${max} Sterne · Stand ${sterne}/${max}</small></div></header>
        <p class="gx-gline"><b>Schwelle:</b> ${g.schwelle <= 0 ? 'offen' : `${g.schwelle} Sterne`}${g.schwelle > 0 ? ` aus ${g.beitragende.map((id) => draft.galaxien.find((x) => x.id === id)?.name ?? id).join(' + ') || '—'}` : ''} · <b>Bedingung:</b> ${esc(galaxieSchwelleText(g.id, undefined, draft))}</p>
        <p class="gx-gplanets">${g.planeten.length ? g.planeten.map((pid) => `<span>${esc(planetDef(pid)?.name ?? pid)}${planetDef(pid) ? '' : ' (fehlt)'}</span>`).join('') : '<span class="gx-empty">keine Planeten</span>'}</p>
        <div class="gx-gactions">
          <button type="button" class="gb-btn gx-mini" data-act="gx-move" data-t="${i}" data-v="-1"${i === 0 ? ' disabled' : ''} aria-label="${esc(g.name)} nach oben">↑</button>
          <button type="button" class="gb-btn gx-mini" data-act="gx-move" data-t="${i}" data-v="1"${i === draft.galaxien.length - 1 ? ' disabled' : ''} aria-label="${esc(g.name)} nach unten">↓</button>
          <button type="button" class="gb-btn gx-mini" data-act="gx-edit" data-v="${esc(g.id)}">Bearbeiten</button>
          <button type="button" class="gb-btn gx-mini" data-act="gx-dup" data-v="${esc(g.id)}">Duplizieren</button>
          <button type="button" class="gb-btn gx-mini" data-act="gx-toggle" data-v="${esc(g.id)}">${g.aktiv ? 'Deaktivieren' : 'Aktivieren'}</button>
          <button type="button" class="gb-btn gx-mini gx-danger" data-act="ask" data-v="del:${esc(g.id)}">Entfernen</button>
        </div>
      </article>`;
    }).join('');
    return `${confirmBox()}${preview ? previewHtml() : ''}
      <p class="gb-lead"><b>${MARK}</b> · ${draft.galaxien.length} Galaxien (${aktiveGalaxien().length} aktiv, ${draft.galaxien.length - aktiveGalaxien().length} Vorlage). Bearbeite Schwellen, beitragende Galaxien, Planeten und Meilensteine. Änderungen bleiben Entwurf, bis du sie speicherst.</p>
      ${state(fac(), 'Geändert – noch nicht gespeichert')}
      ${warnungenHtml()}
      <section class="gb-card gx-addbox"><h4>Galaxie hinzufügen</h4>
        ${textField('new-galaxy', newName, 'Name der neuen Galaxie', 32, 'z. B. Andromeda')}
        <button type="button" class="gb-btn gb-add gb-wide" data-act="gx-add">+ Galaxie hinzufügen</button>
      </section>
      <div class="gx-glist">${rows || '<p class="gb-hint">Keine Galaxien vorhanden – füge oben eine hinzu.</p>'}</div>
      <p class="gb-hint">Fortschrittsrechner: ${rechner.galaxien.map((g) => `${esc(g.name)} ${g.sterne}/${g.max}`).join(' · ')} · ${esc(rechner.naechsteGrenze)}</p>`;
  };

  const galaxieEditor = (id: string): string => {
    const g = draft.galaxien.find((x) => x.id === id);
    if (!g) { editId = null; return galaxienTab(); }
    const andere = draft.galaxien.filter((x) => x.id !== g.id);
    const allePlaneten = planetListe();
    const ms = g.meilensteine.map((m, i) => `<label class="gb-field gx-ms"><span>${m.schwelle} Sterne · ${m.art}</span><input class="gb-input" type="text" maxlength="40" data-text="ms:${m.schwelle}" value="${esc(m.belohnung)}" aria-label="Meilenstein ${m.schwelle} Belohnung"></label>`).join('');
    return `${confirmBox()}${preview ? previewHtml() : ''}
      <p class="gb-lead"><b>${MARK}</b> · Galaxie „${esc(g.name)}“ bearbeiten. Kennung <code>${esc(g.id)}</code> bleibt stabil.</p>
      ${state(fac(), 'Geändert – noch nicht gespeichert')}
      ${warnungenHtml()}
      <section class="gb-card gx-editbox" data-gx-edit="${esc(g.id)}">
        <h4>Name, Thema, Status</h4>
        ${textField('name', g.name, 'Name der Galaxie', 32)}
        ${textField('thema', g.thema, 'Thema / Farbstimmung', 80)}
        <div class="gx-fieldrow">
          <label class="gx-check"><input type="checkbox" data-act="gx-aktiv"${g.aktiv ? ' checked' : ''}><span>aktiv im Spiel sichtbar</span></label>
          <label class="gx-check"><span>Schwelle</span><input class="gb-input gx-num" type="number" min="0" max="999" step="1" data-text="schwelle" value="${g.schwelle}" aria-label="Sternschwelle"></label>
        </div>
        <div class="gb-row gx-colors">
          ${(['staub', 'riss', 'bogen', 'hintergrund'] as const).map((k) => `<label class="gx-col"><span>${k}</span><input type="color" data-text="farbe:${k}" value="${g.farben[k]}" aria-label="Farbe ${k}"></label>`).join('')}
        </div>
        <h4>Beitragende Galaxien zur Schwelle</h4>
        <div class="gx-checks">${andere.map((b) => `<button type="button" class="gb-check${g.beitragende.includes(b.id) ? ' sel' : ''}" data-act="gx-beitrag" data-v="${esc(b.id)}" aria-pressed="${g.beitragende.includes(b.id)}"><i class="gb-box"></i><span>${esc(b.name)}</span></button>`).join('') || '<span class="gb-hint">Keine andere Galaxie vorhanden.</span>'}</div>
        <h4>Planeten dieser Galaxie</h4>
        <div class="gx-checks">${allePlaneten.map((p) => {
          const wo = planetGehoertZu(p.id)?.id;
          const drin = g.planeten.includes(p.id);
          return `<button type="button" class="gb-check${drin ? ' sel' : ''}" data-act="gx-planet" data-v="${esc(p.id)}" aria-pressed="${drin}"><i class="gb-box"></i><span>${esc(p.name)}<small>${drin ? 'in dieser Galaxie' : wo && wo !== g.id ? `in ${draft.galaxien.find((x) => x.id === wo)?.name ?? wo}` : 'nicht zugeordnet'}</small></span></button>`;
        }).join('')}</div>
        <p class="gb-hint">Ein Planet gehört höchstens zu einer Galaxie; Antippen verschiebt ihn sofort in diese Galaxie. Planeten anlegen, umbenennen, verschieben oder entfernen kannst du im Stationseditor.</p>
        <h4>Meilensteine (einmalig, 15/25/35/40/45)</h4>
        <div class="gx-mslist">${ms}</div>
        <div class="gx-gactions gx-editfoot">
          <button type="button" class="gb-btn gx-mini" data-act="gx-edit-back">Zurück zur Liste</button>
          <button type="button" class="gb-btn gx-mini" data-act="gx-dup" data-v="${esc(g.id)}">Duplizieren</button>
          <button type="button" class="gb-btn gx-mini gx-danger" data-act="ask" data-v="del:${esc(g.id)}">Entfernen</button>
        </div>
      </section>`;
  };

  const previewHtml = (): string => {
    const r = fortschrittsRechner();
    const ws = galaxienWarnungen(draft, planetListe());
    return `<section class="gb-card gx-preview" data-preview><h4>Vorschau</h4>
      <p>${draft.galaxien.filter((g) => g.aktiv).length} aktive Galaxien · ${draft.galaxien.reduce((n, g) => n + g.planeten.length, 0)} Planetenzuordnungen · höchstens ${r.max} Planetensterne.</p>
      <ul>${draft.galaxien.map((g) => `<li><b>${esc(g.name)}</b>: ${g.aktiv ? 'aktiv' : 'inaktiv'} · Schwelle ${g.schwelle || 'offen'}${g.schwelle > 0 ? ` (${esc(galaxieSchwelleText(g.id, undefined, draft))})` : ''} · ${g.planeten.length} Planeten · max. ${galaxieMaxSterne(g.id, draft)} Sterne</li>`).join('')}</ul>
      ${ws.length ? `<p class="gb-warn">${ws.length} Warnung(en) – siehe Liste oben.</p>` : '<p class="gb-hint">Keine Warnungen.</p>'}
    </section>`;
  };

  const tabelleTab = (): string => {
    const planets = planetListe();
    const gOpts: AuswahlEintrag[] = [{ v: 'alle', name: 'Alle Galaxien' }, ...draft.galaxien.map((g) => ({ v: g.id, name: g.name }))];
    const pOpts: AuswahlEintrag[] = [{ v: 'alle', name: 'Alle Planeten' }, ...planets.filter((p) => filter.galaxie === 'alle' || galaxieVonPlanet(p.id)?.id === filter.galaxie).map((p) => ({ v: p.id, name: p.name }))];
    const maxSt = Math.max(1, ...planets.map((p) => welt().planeten.find((x) => x.id === p.id)?.stationen.length ?? 0));
    const sOpts: AuswahlEintrag[] = [{ v: 'alle', name: 'Alle Stationen' }, ...Array.from({ length: maxSt }, (_, i) => ({ v: String(i + 1), name: `Station ${i + 1}` }))];
    const gradOpts: AuswahlEintrag[] = [{ v: 'alle', name: 'Alle Grade' }, ...GRAD_IDS.map((gr) => ({ v: gr, name: GRAD_INFO[gr].name }))];
    const typOpts: AuswahlEintrag[] = [{ v: 'alle', name: 'Alle Typen' }, { v: 'kampf', name: 'Kampf' }, { v: 'boss', name: 'Boss' }, { v: 'npc', name: 'NPC' }];
    const aktivOpts: AuswahlEintrag[] = [{ v: 'alle', name: 'Alle' }, { v: 'aktiv', name: 'Nur aktive' }, { v: 'inaktiv', name: 'Nur deaktivierte' }];
    const rows = stationRows();
    const grad: PlanetGrad = filter.grad === 'alle' ? 'leicht' : filter.grad as PlanetGrad;
    const zeilen = rows.map((r) => {
      const pName = esc(r.planetName);
      return `<tr data-station-id="${esc(r.stationId)}" data-planet="${esc(r.planetId)}" data-typ="${esc(r.typ)}" data-aktiv="${r.aktiv}">
        <td>${esc(r.galaxie?.name ?? '—')}</td><td>${pName}</td><td><b>${r.nr}</b> · ${esc(r.name)}</td>
        <td>${r.typ === 'boss' ? 'Boss' : r.typ === 'npc' ? 'NPC' : 'Kampf'}</td><td>${r.aktiv ? 'aktiv' : 'deaktiviert'}</td>
        <td>${esc(GRAD_INFO[grad].name)} · ${r.typ === 'npc' ? 'kein Kampf' : `${zeitlimitFuer(r.planetId)} s`}</td>
        <td><button type="button" class="gb-btn gx-mini" data-act="gx-station-edit" data-v="${esc(r.stationId)}">Im Stationseditor</button></td>
      </tr>`;
    }).join('');
    return `<p class="gb-lead"><b>${MARK}</b> · Filter für Galaxie, Planet, Station, Schwierigkeitsgrad, Typ und Aktivstatus. Die Auswahl reicht bis Station 9 und zu später angelegten Welten.</p>
      <section class="gb-card gx-filterbox">
        <div class="gx-filters">
          <div class="gx-f"><span>Galaxie</span>${liste('gx-filter', 'galaxie', filter.galaxie, gOpts, 'Filter Galaxie')}</div>
          <div class="gx-f"><span>Planet</span>${liste('gx-filter', 'planet', filter.planet, pOpts, 'Filter Planet')}</div>
          <div class="gx-f"><span>Station</span>${liste('gx-filter', 'station', filter.station, sOpts, 'Filter Station')}</div>
          <div class="gx-f"><span>Schwierigkeitsgrad</span>${liste('gx-filter', 'grad', filter.grad, gradOpts, 'Filter Schwierigkeitsgrad')}</div>
          <div class="gx-f"><span>Typ</span>${liste('gx-filter', 'typ', filter.typ, typOpts, 'Filter Typ')}</div>
          <div class="gx-f"><span>Aktivstatus</span>${liste('gx-filter', 'aktiv', filter.aktiv, aktivOpts, 'Filter Aktivstatus')}</div>
          <label class="gb-field gx-search"><span>Suche</span><input class="gb-input" type="search" data-text="suche" value="${esc(filter.suche)}" placeholder="Name, Planet, Kennung …" maxlength="60"></label>
        </div>
        <p class="gb-hint">${rows.length} von ${draft.galaxien.reduce((n, g) => n + g.planeten.length, 0)} Zuordnungen · Grad ${esc(GRAD_INFO[grad].name)}: ${GRAD_INFO[grad].text} · Zusatz: ${esc(zusatzZielFuer(planets[0]?.id ?? 'moosmond').text)}</p>
      </section>
      <div class="gx-tablewrap"><table class="gx-table"><thead><tr><th>Galaxie</th><th>Planet</th><th>Station</th><th>Typ</th><th>Status</th><th>Grad / Zeit</th><th></th></tr></thead>
      <tbody>${zeilen || '<tr><td colspan="7" class="gx-empty">Keine Treffer – Filter zurücksetzen oder Suche ändern.</td></tr>'}</tbody></table></div>`;
  };

  const rechnerTab = (): string => {
    const r = fortschrittsRechner();
    const ms = draft.galaxien.filter((g) => g.aktiv).map((g) => {
      const stand = galaxieSterne(g.id);
      const meilen = g.meilensteine.map((m) => `<li><b>${m.schwelle}</b> ${esc(m.belohnung)} ${stand >= m.schwelle ? '✓ erreicht' : '– offen'}</li>`).join('');
      const planeten = g.planeten.map((pid) => `<li>${esc(planetDef(pid)?.name ?? pid)}: <b>${planetSterne(pid)}/9</b> Sterne</li>`).join('');
      return `<article class="gb-card gx-calc" data-calc="${esc(g.id)}"><h4>${esc(g.name)} <small>${stand}/${galaxieMaxSterne(g.id, draft)} Sterne · ${esc(galaxieSchwelleText(g.id))}</small></h4>
        <ul class="gx-milestones">${meilen}</ul><details><summary>Planeten (${g.planeten.length})</summary><ul>${planeten}</ul></details></article>`;
    }).join('');
    return `<p class="gb-lead"><b>${MARK}</b> · Fortschrittsrechner und Teststand. Die Zahlen kommen aus dem gespeicherten Spielstand; „+3“ setzt Teststerne für einen Planeten/Grad (Demo).</p>
      <section class="gb-card gx-sum"><h4>Gesamt: ${r.gesamt}/${r.max} Sterne</h4><p>${esc(r.naechsteGrenze)}</p>
        <p>${r.galaxien.map((g) => `<span class="gx-pill${g.offen ? ' on' : ''}">${esc(g.name)} ${g.sterne}/${g.max} · ${esc(g.bedingung)}${g.beitrag.length ? ` (${g.beitrag.map(esc).join(', ')})` : ''}</span>`).join(' ')}</p></section>
      ${ms}
      <section class="gb-card gx-testbox"><h4>Testprofile</h4><p class="gb-hint">Getrennte Testprofile verwaltet der GM unter „Testprofile &amp; Seed“; dieser Rechner zeigt den aktuellen Profilstand und verändert keine echten Sterne. Für Probeläufe sind keine echten Spielstände nötig.</p></section>`;
  };

  /** Overnight 01: ist ein Set an seinen Quellenstationen freigeschaltet? (beide Teile in mindestens einer Quellenstation erlaubt) */
  const ovSetAktiv = (stId: string): boolean => {
    const st = OVERNIGHT_SETS.find((x) => x.planet === stId); if (!st) return false;
    return st.quellenStationen.some((sid) => { const m = stationKonfigById(sid)?.mutationen ?? []; return st.mutationen.every((x) => m.includes(x.id as PartId)); });
  };
  const inhalteTab = (): string => {
    const teile = new Map(OVERNIGHT_SET_PARTS.map((p) => [p.id, p]));
    const sets = OVERNIGHT_SETS.map((st) => {
      const an = ovSetAktiv(st.planet);
      const ersatz = OVERNIGHT_SET_BONI[st.planet]?.ersatz ?? '';
      const wirk = st.mutationen.map((m) => {
        const t = teile.get(m.id);
        return `${esc(m.name)} (${esc(m.quelle)}): ${t ? (t.art === 'passiv' ? `passiv – ${esc(t.text)}` : `aktiv – ${esc(t.ability ?? '')}`) : ''}`;
      }).join(' · ');
      return `<article class="gb-card gx-gcard${an ? '' : ' gx-ov-off'}" data-set="${esc(st.planet)}" data-ov-aktiv="${an ? '1' : '0'}" style="--gc:#7dff8a"><h4>${esc(st.planet)} · ${esc(st.name)} <em class="gx-mark">${OVERNIGHT_MARK}</em> <em class="gx-mark">${an ? 'aktiv' : 'aus'}</em></h4>
        <p class="gx-gline">Quellen: ${esc(st.mutationen[0].quelle)} (${esc(st.mutationen[0].name)}) auf ${esc(st.quellenStationen[0])} · ${esc(st.mutationen[1].quelle)} (${esc(st.mutationen[1].name)}) auf ${esc(st.quellenStationen[1])}</p>
        <small>Karten: ${wirk}</small>
        <small class="gx-ov-bonus">Set-Idee: ${esc(st.bonus)}${ersatz ? ` · spielbar: ${esc(ersatz)}` : ''}</small>
        <button type="button" class="gb-btn gx-mini" data-act="gx-ov-set" data-v="${esc(st.planet)}">${an ? 'Set deaktivieren' : 'Set aktivieren'}</button></article>`;
    }).join('');
    const arts = OVERNIGHT_ARTEFAKT_IDS.map((id) => {
      const a = (ARTEFACTS as Record<string, { name: string; text: string }>)[id];
      return `<tr data-artefakt="${esc(id)}"><td><b>${esc(a?.name ?? id)}</b><br><small>${esc(id)}</small></td><td>${esc(a?.text ?? '')}</td><td>Overnight 01 · im Fundpool / GM-Artefakte</td></tr>`;
    }).join('');
    const encs = OVERNIGHT_BEGEGNUNGEN.map((b) => {
      const live = begegnungById(b.id);
      const zustand = !live ? 'entfernt' : live.aktiv === false ? 'aus' : 'aktiv';
      const schalter = live ? `<button type="button" class="gb-btn gx-mini" data-act="gx-ov-enc" data-v="${esc(b.id)}">${live.aktiv === false ? 'Aktivieren' : 'Deaktivieren'}</button>` : '<small>im GM unter NPCs neu anlegbar</small>';
      return `<tr data-begegnung="${esc(b.id)}" data-ov-aktiv="${zustand === 'aktiv' ? '1' : '0'}"><td>${esc(b.name)}<br><small>${esc(b.npcId)}</small></td><td>${esc(b.planet)} · ${esc(b.stationId)}</td><td>${esc(b.zeitpunkt)}</td><td>${b.chance} %</td><td>${esc(b.angebot)}<br><small>${esc(b.wirkung)}</small></td><td><em class="gx-mark">${zustand}</em><br>${schalter}</td></tr>`;
    }).join('');
    return `<p class="gb-lead"><b>${OVERNIGHT_MARK}</b> · Katalog der Welten-Inhalte. Die 20 Artefakte sind im Fundpool und im GM unter „Artefakte“ einzeln bearbeitbar; die 15 Sets und 10 Platzierungen sind spielbar und hier einzeln de-/aktivierbar (Sets über die Quellenstationen, Platzierungen über ihr Aktivfeld).</p>
      <section class="gb-card"><h4>Mutations-Sets (${OVERNIGHT_SETS.length}) <em class="gx-mark">${OVERNIGHT_MARK}</em></h4><div class="gx-glist">${sets}</div></section>
      <section class="gb-card"><h4>Artefakte (${OVERNIGHT_ARTEFAKT_IDS.length}) <em class="gx-mark">${OVERNIGHT_MARK}</em></h4><div class="gx-tablewrap"><table class="gx-table"><thead><tr><th>ID / Name</th><th>Wirkung</th><th>Status</th></tr></thead><tbody>${arts}</tbody></table></div></section>
      <section class="gb-card"><h4>Beispielbegegnungen (${OVERNIGHT_BEGEGNUNGEN.length}) <em class="gx-mark">${OVERNIGHT_MARK}</em></h4><div class="gx-tablewrap"><table class="gx-table"><thead><tr><th>NPC</th><th>Ort</th><th>Zeitpunkt</th><th>Chance</th><th>Angebot</th><th>Status</th></tr></thead><tbody>${encs}</tbody></table></div></section>`;
  };

  const seiteObj = seite(root, d, {
    colour: '#b46cff', icon: ICON.planet(), title: 'Galaxien & Planetensterne', line: `${MARK} · Galaxien, Sterne und Meilensteine`,
    lead: 'Drei Galaxien, 15 Planeten und ihre Sterne. Alles aus Overnight 01 ist hier zentral bearbeitbar und einzeln deaktivierbar.',
    tabs: TABS, tab,
  }, {
    draw(t) {
      if (t === 'tabelle') return confirmBox() + tabelleTab();
      if (t === 'rechner') return confirmBox() + rechnerTab();
      if (t === 'inhalte') return confirmBox() + inhalteTab();
      return galaxienTab();
    },
    tools() {
      return `<div class="gx-tools">
        <button type="button" class="gb-btn gx-mini" data-act="gx-preview">${preview ? 'Vorschau ausblenden' : 'Vorschau'}</button>
        <button type="button" class="gb-btn gx-mini" data-act="gx-save"${dirty() ? '' : ' disabled'}>Änderungen speichern</button>
        <button type="button" class="gb-btn gx-mini" data-act="gx-discard"${dirty() ? '' : ' disabled'}>Änderungen verwerfen</button>
        <button type="button" class="gb-btn gx-mini" data-act="ask" data-v="reset">Auf Werk zurücksetzen</button>
        ${d.stationen ? '<button type="button" class="gb-btn gx-mini" data-act="gx-stations">Stationseditor öffnen</button>' : ''}
      </div>`;
    },
    act(a, el) {
      const v = el.dataset.v ?? '', t = el.dataset.t ?? '';
      const edit = editId ? draft.galaxien.find((g) => g.id === editId) : null;
      switch (a) {
        case 'gx-preview': preview = !preview; audio.play('tap', 0.6, 1.0); S.render(); return;
        case 'gx-save': {
          if (!dirty()) return;
          draft = clone(speichereGalaxien(draft)); saved = clone(draft);
          audio.play('reveal', 0.5, 1.0);
          S.say('Galaxien gespeichert – dauerhaft im GM-Speicher, gilt ab dem nächsten Öffnen der Lobby.', 'good');
          S.render(); return;
        }
        case 'gx-discard': draft = clone(saved); editId = null; preview = false; audio.play('tap', 0.6, 0.9); S.say('Entwurf verworfen – gespeicherte Galaxien bleiben unverändert.', 'good'); S.render(); return;
        case 'gx-add': {
          if (draft.galaxien.length >= 12) { S.say('Mehr als 12 Galaxien sind nicht vorgesehen.', 'warn'); return; }
          let n = 1; while (draft.galaxien.some((g) => g.id === `galaxie-${n}`)) n++;
          const neu: GalaxieDef = {
            id: `galaxie-${n}`, nummer: draft.galaxien.length + 1, name: (newName.trim() || `Galaxie ${n}`).slice(0, 32), thema: 'Eigene Galaxie',
            farben: { staub: '#8fdcff', riss: '#d17a4a', bogen: '#bfefff', hintergrund: '#0b1828' }, aktiv: true, schwelle: 0, beitragende: [], planeten: [],
            meilensteine: GALAXIEN_STANDARD[0].meilensteine.map((m) => ({ ...m, belohnung: m.belohnung })),
          };
          draft.galaxien.push(neu); newName = ''; audio.play('grow', 0.55, 1.05); S.say(`Galaxie „${neu.name}“ als Entwurf angelegt (${MARK}).`, 'good'); S.render(); return;
        }
        case 'gx-edit': editId = v; preview = false; audio.play('reveal', 0.35, 1.05); S.render(); S.body.scrollTop = 0; return;
        case 'gx-edit-back': editId = null; S.render(); S.body.scrollTop = 0; return;
        case 'gx-move': {
          const i = Number(t), dir = Number(v);
          if (!(dir === -1 || dir === 1)) return;
          const g = draft.galaxien[i]; const j = i + dir; if (!g || j < 0 || j >= draft.galaxien.length) return;
          [draft.galaxien[i], draft.galaxien[j]] = [draft.galaxien[j], draft.galaxien[i]];
          draft.galaxien.forEach((x, k) => { x.nummer = k + 1; }); audio.play('tap', 0.55, 0.95); S.render(); return;
        }
        case 'gx-dup': {
          const src = draft.galaxien.find((g) => g.id === v); if (!src) return;
          let n = 1; while (draft.galaxien.some((g) => g.id === `${src.id}-kopie-${n}`)) n++;
          const kopie = clone(src); kopie.id = `${src.id}-kopie-${n}`; kopie.name = `${src.name} (Kopie)`.slice(0, 32); kopie.nummer = draft.galaxien.length + 1;
          kopie.planeten = []; kopie.beitragende = []; kopie.aktiv = false;
          draft.galaxien.push(kopie); audio.play('grow', 0.55, 1.05); S.say(`„${src.name}“ als inaktive Vorlage kopiert.`, 'good'); S.render(); return;
        }
        case 'gx-toggle': { const g = draft.galaxien.find((x) => x.id === v); if (!g) return; g.aktiv = !g.aktiv; audio.play('tap', 0.55, 1.0); S.render(); return; }
        case 'gx-aktiv': if (edit) { edit.aktiv = !edit.aktiv; S.render(); } return;
        case 'gx-beitrag': if (edit) { const i = edit.beitragende.indexOf(v); if (i >= 0) edit.beitragende.splice(i, 1); else edit.beitragende.push(v); audio.play('tap', 0.55, 1.0); S.render(); } return;
        case 'gx-planet': if (edit) {
          if (edit.planeten.includes(v)) edit.planeten = edit.planeten.filter((p) => p !== v);
          else { edit.planeten.push(v); for (const g of draft.galaxien) if (g.id !== edit.id) g.planeten = g.planeten.filter((p) => p !== v); }
          audio.play('tap', 0.55, 1.0); S.render(); return;
        }
        case 'gx-filter': { filter = { ...filter, [t]: v }; normalisiereFilter(); audio.play('tap', 0.5, 1.05); S.render(); return; }
        case 'gx-station-edit': {
          if (d.stationen) { audio.play('tap', 0.7, 1.05); d.stationen(); }
          else S.say('Öffne den Stationseditor über die GM-Übersicht.', 'warn');
          return;
        }
        case 'gx-stations': if (d.stationen) { audio.play('tap', 0.7, 1.05); d.stationen(); } return;
        case 'gx-ov-set': {
          const st = OVERNIGHT_SETS.find((x) => x.planet === v); if (!st) return;
          const an = !ovSetAktiv(st.planet);
          const ids = st.mutationen.map((m) => m.id as PartId);
          aendereStationenGm((d) => {
            for (const sid of st.quellenStationen) {
              const e = d.stationen[sid]; if (!e) continue;
              if (an) for (const id of ids) { if (!e.config.mutationen.includes(id)) e.config.mutationen.push(id); }
              else e.config.mutationen = e.config.mutationen.filter((id) => !ids.includes(id));
            }
          });
          audio.play('tap', 0.55, an ? 1.1 : 0.9);
          S.say(`Set „${st.name}“ (${st.planet}) ${an ? 'aktiviert – die Quellenstationen bieten die beiden Teile wieder an' : 'deaktiviert – die Quellenstationen bieten die beiden Teile nicht mehr an'}.`, 'good');
          S.render(); return;
        }
        case 'gx-ov-enc': {
          const b = begegnungById(v);
          if (!b) { S.say('Diese Platzierung ist im GM entfernt – im NPC-Editor neu anlegen, um sie wieder zu aktivieren.', 'warn'); S.render(); return; }
          const neu = b.aktiv === false;
          begegnungAendern(v, (x) => { if (neu) x.aktiv = true; else x.aktiv = false; });
          audio.play('tap', 0.55, neu ? 1.1 : 0.9);
          S.say(`Begegnung „${v}“ ${neu ? 'aktiviert' : 'deaktiviert'} – gilt ab dem nächsten Besuch.`, 'good');
          S.render(); return;
        }
        default: break;
      }
    },
    answer(key, el) {
      el?.closest?.('.gb-ask');
      if (key === 'reset') {
        saved = clone(galaxienZurueck()); draft = clone(saved); editId = null; preview = false;
        audio.play('reveal', 0.5, 0.9); S.say('Galaxien auf Werk zurückgesetzt. Spielersterne und Freischaltungen bleiben erhalten.', 'good'); return;
      }
      if (key.startsWith('del:')) {
        const id = key.slice(4); const g = draft.galaxien.find((x) => x.id === id); if (!g) return;
        draft.galaxien = draft.galaxien.filter((x) => x.id !== id);
        for (const x of draft.galaxien) x.beitragende = x.beitragende.filter((b) => b !== id);
        draft.galaxien.forEach((x, i) => { x.nummer = i + 1; });
        if (editId === id) editId = null;
        audio.play('tap', 0.55, 0.85); S.say(`Galaxie „${g.name}“ aus dem Entwurf entfernt. Ihre Planeten sind jetzt unzugeordnet – bitte neu zuordnen.`, 'warn'); S.render();
      }
    },
    input(el) {
      const key = el.dataset.text ?? '';
      if (key === 'suche') { filter = { ...filter, suche: el.value }; S.render(); return; }
      if (key === 'new-galaxy') { newName = el.value; return; }
      if (!editId) return;
      const g = draft.galaxien.find((x) => x.id === editId); if (!g) return;
      if (key === 'name') { g.name = el.value.slice(0, 32); return; }
      if (key === 'thema') { g.thema = el.value.slice(0, 80); return; }
      if (key === 'schwelle') { const n = Number(el.value); if (Number.isFinite(n)) g.schwelle = Math.max(0, Math.min(999, Math.round(n))); return; }
      if (key.startsWith('farbe:')) { const k = key.slice(6) as keyof GalaxieDef['farben']; if (/^#[0-9a-fA-F]{6}$/.test(el.value)) g.farben[k] = el.value; return; }
      if (key.startsWith('ms:')) { const s = Number(key.slice(3)); const m = g.meilensteine.find((x) => x.schwelle === s); if (m) m.belohnung = el.value.slice(0, 40); return; }
    },
    change(el) { if ((el.dataset.text ?? '') === 'new-galaxy') newName = el.value; },
    escape() { if (editId) { editId = null; return true; } if (preview) { preview = false; return true; } return false; },
  });
  S = seiteObj;
  // start tab from options? mount uses initial S.tab; sync tab before render
  void dirtyTab;
  return () => S.stop();
}
