import type { Audio } from '../audio/audio.ts';
import {
  MODI, MODUS_IDS, ersteOffene, planetStationen, setzeStart, stationFertig, stationFrei,
  type SpielModus,
} from '../game/spielmodi.ts';
import { planetTitle, type PlanetDef } from './lobbydata.ts';
import { lock } from './lobbyicons.ts';
import './startwahl.css';

interface StartwahlDeps {
  planet: PlanetDef;
  audio: Pick<Audio, 'play'>;
  from: HTMLElement;
  weiter(): void;
  closed(): void;
}

export interface Startwahl { stop(): void }

function route(planet: string, stationen: ReturnType<typeof planetStationen>) {
  return stationen.map(({ nr, name }) => {
    const frei = stationFrei(planet, nr);
    const fertig = stationFertig(planet, nr);
    const zustand = !frei ? 'gesperrt' : fertig ? 'geschafft' : 'offen';
    const zeichen = !frei ? lock() : fertig ? '✓' : '<i></i>';
    return `<button type="button" data-station="${nr}" data-zustand="${zustand}">
      <span class="sw-nr">${nr}</span><b>${name}</b>
      <small><span aria-hidden="true">${zeichen}</span>${zustand}</small>
    </button>`;
  }).join('');
}

export function openStartwahl(host: HTMLElement, d: StartwahlDeps): Startwahl {
  const planet = d.planet.id;
  const stationen = planetStationen(planet);
  let modus: SpielModus = 'expedition';
  let einzel = ersteOffene(planet);
  const sheet = document.createElement('div');
  sheet.className = 'sw-sheet';
  sheet.innerHTML = `<section class="sw-panel" role="dialog" aria-modal="true" aria-labelledby="sw-title">
    <header><small>${planetTitle(d.planet)}</small><h2 id="sw-title">Stationsauswahl</h2></header>
    <div class="sw-scroll">
      <div class="sw-modi" role="group" aria-label="Spielmodus">
        ${MODUS_IDS.map(id => `<button type="button" data-modus="${id}"><b>${MODI[id].name}</b><small>${MODI[id].kurz}</small></button>`).join('')}
      </div>
      <p class="sw-text" aria-live="polite"></p>
      <div class="sw-route" role="group" aria-label="Stationen">${route(planet, stationen)}</div>
    </div>
    <footer>
      <p class="sw-info" role="status"></p>
      <button type="button" data-sw-back>Zurück</button>
      <button type="button" data-sw-go>Weiter <span aria-hidden="true">›</span></button>
    </footer>
  </section>`;
  const hidden = [...host.children].filter(el => !el.hasAttribute('inert'));
  for (const el of hidden) el.setAttribute('inert', '');
  host.appendChild(sheet);

  const modes = [...sheet.querySelectorAll<HTMLButtonElement>('[data-modus]')];
  const nodes = [...sheet.querySelectorAll<HTMLButtonElement>('[data-station]')];
  const text = sheet.querySelector<HTMLElement>('.sw-text')!;
  const info = sheet.querySelector<HTMLElement>('.sw-info')!;
  const go = sheet.querySelector<HTMLButtonElement>('[data-sw-go]')!;
  const station = () => modus === 'expedition' ? 1 : einzel;

  function paint() {
    const alle = modus === 'expedition';
    sheet.dataset.moduswahl = modus;
    for (const btn of modes) btn.setAttribute('aria-pressed', String(btn.dataset.modus === modus));
    text.textContent = MODI[modus].text;
    for (const [i, btn] of nodes.entries()) {
      btn.disabled = alle;
      btn.setAttribute('aria-disabled', String(alle || btn.dataset.zustand === 'gesperrt'));
      btn.setAttribute('aria-pressed', String(alle || i + 1 === einzel));
      btn.classList.toggle('sw-start', i + 1 === station());
    }
    info.classList.remove('sw-hint');
    info.textContent = alle ? 'Start bei Station 1 · Ziel bei Station 7'
      : `Station ${einzel} · ${stationen[einzel - 1].name}`;
  }

  function pick(nr: number) {
    if (!stationFrei(planet, nr)) {
      info.classList.add('sw-hint');
      info.textContent = `Schließe zuerst Station ${nr - 1} ab.`;
      d.audio.play('crack', 0.4, 0.7);
      return;
    }
    einzel = nr;
    paint();
    d.audio.play('tap', 0.65);
  }

  function stop() {
    window.removeEventListener('keydown', onKey);
    sheet.removeEventListener('click', onClick);
    sheet.remove();
    for (const el of hidden) el.removeAttribute('inert');
  }
  function back() {
    stop();
    d.from.focus({ preventScroll: true });
    d.audio.play('tap', 0.8);
    d.closed();
  }
  function weiter() {
    if (modus === 'einzelmission' && !stationFrei(planet, einzel)) { pick(einzel); return; }
    setzeStart({ modus, planet, station: station() });
    stop();
    d.weiter();
  }
  function onClick(ev: Event) {
    const target = ev.target as HTMLElement;
    const btn = target.closest('button');
    if (target === sheet || btn?.hasAttribute('data-sw-back')) { back(); return; }
    if (btn === go) { weiter(); return; }
    if (btn?.dataset.modus) {
      modus = btn.dataset.modus as SpielModus;
      paint();
      d.audio.play('tap', 0.8);
    } else if (modus === 'einzelmission' && btn?.dataset.station) pick(Number(btn.dataset.station));
  }
  function onKey(ev: KeyboardEvent) {
    const t = ev.target as HTMLElement;
    if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || (t !== document.body && !host.contains(t))) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      back();
    } else if (ev.key === 'Enter') {
      // Tab + Enter bedient auch die übrigen Knöpfe nativ.
      if (t !== document.body && t !== go && t.getAttribute('aria-pressed') !== 'true') return;
      ev.preventDefault();
      if (!ev.repeat) weiter();
    } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      if (modus === 'expedition') {
        modus = 'einzelmission';
        paint();
      } else {
        const frei = stationen.filter(s => stationFrei(planet, s.nr));
        const index = frei.findIndex(s => s.nr === einzel);
        const next = (index + (ev.key === 'ArrowLeft' ? -1 : 1) + frei.length) % frei.length;
        pick(frei[next].nr);
      }
      nodes[einzel - 1].focus();
    }
  }

  paint();
  sheet.addEventListener('click', onClick);
  window.addEventListener('keydown', onKey);
  go.focus({ preventScroll: true });
  return { stop };
}
