/** Auftrag 006 Schritt 3: Dialog- und Begegnungsoberfläche für NPCs (Händler, Artefaktsammler, Blob).
 *
 * `mountNpcFlow(container, deps)` löst die Begegnungen am Ort/Zeitpunkt genau einmal über `npcBegegnungFuerBesuch` (deterministisch
 * mit `seed` + eindeutigem `visitKey`) auf und baut ein Dialogblatt im Glas-/Terminal-Look:
 *   - erscheint ein NPC: Name, Funktion, Dialog, Sortiment mit Preisen und freiwilligen Kaufknöpfen bzw. Belohnung/Freischaltung;
 *     jeder Kauf nutzt `npcKaufen` (DNA/Kristalle/Sterne, Heilung im Lauf, Artefakt im Lauf oder als Startgeschenk), jede Belohnung
 *     `npcBelohnungAbholen` (einmalig je Spielstand/Run, kein erneutes Farmen).
 *   - erscheint keiner oder ist die Voraussetzung nicht erfüllt: direkter „Weiter“-Knopf ohne NPC/Shop.
 *   - „Weiter“, ×, Esc und Tipp daneben schließen und rufen `onClose` einmal; der Aufrufer entscheidet, wohin es zurückgeht
 *     (Karte bei NPC-Stationen, Kampfstart nach „vorKampf“, Auswertung nach „nachSieg“).
 * Wird von Lobby (reine NPC-Station), Game (vorKampf/nachSieg) und den Prüfungen ohne Browser genutzt. */
import type { Audio } from '../audio/audio.ts';
import { ARTEFACTS, PARTS } from '../game/data.ts';
import { dnaKonto } from '../game/dna.ts';
import { lobbyWerte, sterneKonto } from '../game/freischalt.ts';
import { NPC_FUNKTION_NAMEN, NPC_WAEHRUNG_NAMEN, type NpcBegegnung, type NpcDef, type NpcWare, type NpcZeitpunkt } from '../game/npcs.ts';
import { npcKaufen, npcBelohnungAbholen, npcBelohnungStatus, type NpcKaufErgebnis } from '../game/npcbegegnungen.ts';
import { npcOvernightGewaehlt, npcOvernightOptionen, npcOvernightWaehlen } from '../game/npcbegegnungen.ts';
import { OVERNIGHT_BEGEGNUNGEN } from '../game/overnightInhalte.ts';
import { npcBegegnungFuerBesuch, type NpcBesuchErgebnis } from '../game/npcflow.ts';
import type { Sim } from '../game/sim.ts';
import './npcdialog.css';

const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const nice = (n: number) => n.toLocaleString('de-DE');

export interface NpcFlowDeps {
  audio: Pick<Audio, 'play'> & { unlock?(): void };
  planet: string;
  stationId: string;
  zeitpunkt: NpcZeitpunkt;
  stationName?: string;
  planetName?: string;
  stationNr?: number;
  stationAnzahl?: number;
  seed: number;
  runId?: string;
  /** eindeutiger Besuchsschlüssel je Besuch (aus dem Kern bzw. vom Aufrufer) */
  visitKey: string;
  sim?: Sim | null;
  /** einmaliges Schließen; danach ist das Blatt entfernt */
  onClose?: (ergebnis: NpcBesuchErgebnis) => void;
  /** optionale Vorab-Auflösung (Tests/Animationssteuerung); sonst wird genau einmal beim Öffnen aufgelöst */
  ergebnis?: NpcBesuchErgebnis;
}
export interface NpcFlowHandle {
  /** beendet das Blatt, ohne `onClose` zu rufen (Abbau durch den Aufrufer) */
  stop(): void;
  /** das einmalig ausgewertete Besuchsergebnis (erscheint/kein NPC, Grund, NPC) */
  readonly ergebnis: NpcBesuchErgebnis;
  readonly element: HTMLElement;
  /** Kauf-/Belohnungsmeldung der letzten Aktion (für Prüfungen) */
  readonly meldung: string;
}

const grundText = (grund: string): string => {
  if (grund === 'voraussetzung') return 'Die Voraussetzung für diese Begegnung ist nicht erfüllt.';
  if (grund === 'chance') return 'Niemand lässt sich gerade blicken.';
  if (grund === 'limit') return 'Diese Begegnung ist für diesen Besuch schon vorbei.';
  if (grund === 'keine-begegnung') return 'Hier ist keine Begegnung eingetragen.';
  return 'Hier ist gerade niemand.';
};
const wertText = (w: NpcWare, sim: Sim | null): string => {
  if (w.art === 'heilung') return `${String(w.wert)} % Leben im Lauf`;
  if (w.art === 'artefakt') return ARTEFACTS[w.wert as keyof typeof ARTEFACTS]?.name ?? String(w.wert);
  if (w.art === 'dna') return `+${String(w.wert)} DNA`;
  return `+${String(w.wert)} Kristalle`;
};
const preisText = (w: NpcWare): string => `${nice(w.preis)} ${NPC_WAEHRUNG_NAMEN[w.waehrung]}`;

/** Baut das NPC-Dialogblatt in `container` (z. B. Lobby-Wurzel oder HUD-Blatt). */
export function mountNpcFlow(container: HTMLElement, deps: NpcFlowDeps): NpcFlowHandle {
  const { audio } = deps;
  const sim = deps.sim ?? null;
  const besuch = deps.ergebnis ?? npcBegegnungFuerBesuch(deps.planet, deps.stationId, deps.zeitpunkt, {
    seed: deps.seed, runId: deps.runId, visitKey: deps.visitKey, sim,
  });
  let stopped = false, closed = false, meldung = '';
  const hidden = [...container.children].filter((el) => !el.hasAttribute('inert'));
  for (const el of hidden) el.setAttribute('inert', '');
  const backdrop = document.createElement('div');
  backdrop.className = 'npc-flow-backdrop';
  container.appendChild(backdrop);
  const kopfStation = [deps.planetName, deps.stationNr && deps.stationAnzahl ? `Station ${deps.stationNr}/${deps.stationAnzahl}` : '', deps.stationName].filter(Boolean).join(' · ');

  const walletHtml = () => `<span class="npc-wallet" data-npc="wallet">DNA ${nice(dnaKonto())} · Kristalle ${nice(lobbyWerte().kristalle)} · Sterne ${nice(sterneKonto())}</span>`;

  const wareHtml = (w: NpcWare): string => {
    const nurImLauf = w.art === 'heilung' && !sim;
    const kauf = nurImLauf
      ? '<span class="npc-note">Nur im Lauf heilbar</span>'
      : `<button type="button" class="npc-buy" data-npc="buy" data-ware="${esc(w.id)}">Kaufen · ${esc(preisText(w))}</button>`;
    return `<li class="npc-ware" data-ware-id="${esc(w.id)}">
      <div class="npc-ware-main"><b class="npc-ware-name">${esc(w.name)}</b><span class="npc-ware-text">${esc(w.text || wertText(w, sim))}</span></div>
      ${kauf}
    </li>`;
  };

  const html = (): string => {
    const kopf = `<header class="npc-head">
      <div class="npc-head-txt"><small class="npc-kicker">${esc(kopfStation || deps.stationId)}${deps.zeitpunkt === 'station' ? ' · NPC-Station' : ''}</small>
        <h2 class="npc-title" id="npc-title">${besuch.erscheint && besuch.npc ? esc(besuch.npc.name) : 'Begegnung'}</h2></div>
      <button type="button" class="npc-x" data-npc="close" aria-label="Schließen">×</button>
    </header>`;
    const msg = meldung ? `<p class="npc-msg" data-npc="msg" role="status">${esc(meldung)}</p>` : '';
    const foot = `<footer class="npc-foot">${msg}<div class="npc-foot-row">${walletHtml()}<button type="button" class="npc-weiter" data-npc="weiter">Weiter</button></div></footer>`;
    if (!besuch.erscheint || !besuch.npc || !besuch.begegnung) {
      return `<section class="npc-sheet npc-empty" role="dialog" aria-modal="true" aria-labelledby="npc-title" data-npc-erscheint="false" data-npc-grund="${esc(besuch.grund)}">
        ${kopf}
        <div class="npc-body">
          <p class="npc-empty-title">Hier ist gerade niemand.</p>
          <p class="npc-empty-text">${esc(grundText(besuch.grund))}</p>
        </div>
        ${foot}
      </section>`;
    }
    const npc: NpcDef = besuch.npc, enc: NpcBegegnung = besuch.begegnung;
    const funktion = NPC_FUNKTION_NAMEN[npc.funktion] ?? npc.funktion;
    const wares = npc.sortiment.length
      ? `<section class="npc-section npc-shop" data-npc-shop><h3>Sortiment <small>Kauf ist immer freiwillig</small></h3><ul class="npc-wares">${npc.sortiment.map(wareHtml).join('')}</ul></section>`
      : '';
    const status = npcBelohnungStatus(enc.id, { runId: deps.runId, visitKey: deps.visitKey });
    const rewardLines: string[] = [];
    if (npc.belohnung.dna > 0) rewardLines.push(`+${nice(npc.belohnung.dna)} DNA`);
    if (npc.belohnung.kristalle > 0) rewardLines.push(`+${nice(npc.belohnung.kristalle)} Kristalle`);
    if (npc.belohnung.sterne > 0) rewardLines.push(`+${nice(npc.belohnung.sterne)} Sterne`);
    if (npc.freischaltung.art !== 'keine') rewardLines.push(npc.freischaltung.text || (npc.freischaltung.art === 'planet' ? `Planet ${npc.freischaltung.id} freigeschaltet` : npc.freischaltung.art === 'mutation' ? `Mutation ${npc.freischaltung.id} freigeschaltet` : 'Freischaltung erhalten'));
    const gift = status.hat
      ? `<section class="npc-section npc-gift" data-npc-gift>
          <h3>Belohnung &amp; Freischaltung</h3>
          <ul class="npc-gift-list">${rewardLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
          ${status.offen
            ? `<button type="button" class="npc-claim" data-npc="claim">Belohnung abholen</button>`
            : '<p class="npc-note" data-npc="claimed">Schon abgeholt – einmalige Belohnung, kein zweites Mal.</p>'}
        </section>`
      : '';
    // Overnight 01: besondere Begegnung mit eigenen Entscheidungen (Angebot, Wirkung, einmalige Wahl je Besuch)
    const ovDef = OVERNIGHT_BEGEGNUNGEN.find((o) => o.id === enc.id) ?? null;
    const ovOpts = ovDef ? npcOvernightOptionen(enc, { sim, visitKey: deps.visitKey }) : [];
    const ovGewaehlt = ovDef ? npcOvernightGewaehlt(enc, { sim, visitKey: deps.visitKey }) : null;
    const ovSection = ovDef && ovOpts.length ? `<section class="npc-section npc-ov" data-npc-ov data-ov-enc="${esc(enc.id)}">
        <h3>Angebot <small>Entscheidung einmalig je Besuch</small></h3>
        <p class="npc-ov-angebot" data-npc-ov-angebot>${esc(ovDef.angebot)}</p>
        <ul class="npc-ov-opts">${ovOpts.map((o) => `<li class="npc-ov-opt-li"><button type="button" class="npc-ov-opt${ovGewaehlt === o.id ? ' chosen' : ''}" data-npc="ov-opt" data-opt="${esc(o.id)}"${o.disabled || ovGewaehlt ? ' disabled' : ''} aria-pressed="${ovGewaehlt === o.id ? 'true' : 'false'}"><b>${esc(o.label)}</b><span>${esc(o.text)}</span>${o.disabled ? `<small>${esc(o.disabled)}</small>` : ''}</button></li>`).join('')}</ul>
        ${ovGewaehlt ? `<p class="npc-note" data-npc="ov-gewaehlt">Gewählt – gilt für diesen Besuch.</p>` : ''}
        <p class="npc-note npc-ov-regel">${esc(ovDef.wirkung)}${ovDef.test ? ' · Overnight 01' : ''}</p>
      </section>` : '';
    const body = `<div class="npc-body">
      <p class="npc-funktion" data-npc-funktion="${esc(npc.funktion)}">${esc(funktion)}</p>
      ${npc.beschreibung ? `<p class="npc-desc">${esc(npc.beschreibung)}</p>` : ''}
      <blockquote class="npc-say" data-npc-dialog>„${esc(npc.dialog)}“</blockquote>
      ${ovSection}${wares}${gift}
    </div>`;
    return `<section class="npc-sheet" role="dialog" aria-modal="true" aria-labelledby="npc-title" data-npc-erscheint="true" data-npc-id="${esc(npc.id)}" data-npc-funktion="${esc(npc.funktion)}" data-begegnung-id="${esc(enc.id)}">
      ${kopf}${body}${foot}
    </section>`;
  };
  const paint = () => { backdrop.innerHTML = html(); };
  paint();

  const close = (notify = true) => {
    if (closed) return;
    closed = true;
    stopped = true;
    window.removeEventListener('keydown', onKey);
    backdrop.removeEventListener('click', onClick);
    backdrop.remove();
    for (const el of hidden) el.removeAttribute('inert');
    if (notify && !calledClose) { calledClose = true; deps.onClose?.(besuch); }
  };
  let calledClose = false;
  const onClick = (ev: Event) => {
    if (stopped) return;
    const target = ev.target as Element;
    if (target === backdrop) { close(); return; }
    const b = target.closest?.<HTMLElement>('[data-npc]');
    if (!b) return;
    const act = b.dataset.npc;
    if (act === 'close' || act === 'weiter') {
      audio.play('tap', 0.7, 0.95);
      close();
      return;
    }
    if (act === 'buy') {
      const wareId = b.dataset.ware ?? '';
      const pair = besuch.begegnung;
      if (!pair) return;
      const res: NpcKaufErgebnis = npcKaufen(pair.id, wareId, { sim, runId: deps.runId, visitKey: deps.visitKey });
      meldung = res.text;
      audio.play(res.ok ? 'reveal' : 'crack', 0.45, res.ok ? 1.15 : 0.65);
      paint();
      return;
    }
    if (act === 'ov-opt') {
      const pair = besuch.begegnung;
      if (!pair) return;
      const res = npcOvernightWaehlen(pair, b.dataset.opt ?? '', { sim, runId: deps.runId, visitKey: deps.visitKey });
      meldung = res.text;
      audio.play(res.ok ? 'reveal' : 'crack', 0.5, res.ok ? 1.2 : 0.7);
      paint();
      return;
    }
    if (act === 'claim') {
      const pair = besuch.begegnung;
      if (!pair) return;
      const res = npcBelohnungAbholen(pair.id, { sim, runId: deps.runId, visitKey: deps.visitKey });
      meldung = res.text;
      audio.play(res.ok ? 'reveal' : 'tap', 0.5, res.ok ? 1.25 : 0.75);
      paint();
    }
  };
  const onKey = (ev: KeyboardEvent) => {
    if (stopped) return;
    if (ev.key === 'Escape') {
      ev.preventDefault?.();
      audio.play('tap', 0.7, 0.9);
      close();
    }
  };
  backdrop.addEventListener('click', onClick);
  window.addEventListener('keydown', onKey);
  const handle: NpcFlowHandle = {
    stop() { close(false); },
    get ergebnis() { return besuch; },
    get element() { return backdrop; },
    get meldung() { return meldung; },
  };
  return handle;
}
