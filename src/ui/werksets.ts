/** Gespräch 5 (Lowkey): the set bar in the alien workshop ("Genauer" of one species, src/ui/hud.ts `workshop`).
 *
 * A row of set cards (src/game/alienSets.ts), sideways to swipe on the phone: name, six place signs in the parts' colours (dashed = this place
 * is emptied), one line. A tap on a card lays the set on the open species – all six places at once. "Auf alle Arten" asks first, then lays it on
 * every species. Below: "Als Set speichern" keeps the six places of the open species as an own set (with a name); own sets can be renamed
 * and deleted (asks first), factory sets not. "Zurücksetzen" of the species stays as it was (its head in the workshop).
 *
 * The workshop calls `zeige(sp)` after every change (it draws only when something differs, so a field being typed in keeps its focus) and
 * hands every click to `klick(target)` first (true = it was ours). Look: src/ui/werksets.css (also the set mutant's name tag in the fight). */
import type { Species } from '../game/data.ts';
import { SPECIES } from '../game/data.ts';
import { SLOT_IDS, SLOT_NAMES, SPECIES_IDS, modDef, type SlotId } from '../game/aliens.ts';
import { SET_LIMITS, allSets, applySet, applySetToAll, deleteSet, modsNow, onAlienSets, renameSet, saveSetFrom, setById, slotOfSet, wearsSet, type AlienSetDef } from '../game/alienSets.ts';
import './werksets.css';

export interface WerkSetsDeps {
  audio: { play(name: string, vol?: number, rate?: number): void };
  /** a short line at the foot of the workshop */
  say: (text: string, ton: 'warn' | 'gut') => void;
  /** the workshop's sign of a place (filled in a colour, or dashed when empty) */
  shape: (slot: SlotId, colour: string | null) => string;
  /** the places changed: the workshop draws its pictures, dots and lists again */
  changed: () => void;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** the place in the workshop's detail view where the bar goes */
export const werkSetsHtml = () => '<section class="wsets" data-wsets aria-label="Alien-Sets"></section>';

export function werkSets(root: HTMLElement, d: WerkSetsDeps) {
  /** `ask`: 'all:<id>' / 'del:<id>' waits for yes; `ren`: the own set being renamed; typed text that is not saved yet */
  const ui = { sp: null as Species | null, ask: '', ren: '', renText: '', newName: '', drawn: '' };

  const parts = (s: AlienSetDef) => SLOT_IDS.map((slot) => { const id = slotOfSet(s, slot); return id ? modDef(id)!.name : `${SLOT_NAMES[slot]} leer`; }).join(' · ');
  const card = (sp: Species, s: AlienSetDef) => {
    const on = wearsSet(sp, s.id);
    const dots = SLOT_IDS.map((slot) => d.shape(slot, modDef(slotOfSet(s, slot))?.colour ?? null)).join('');
    const label = `${s.name} auf ${SPECIES[sp].name} legen: ${SLOT_IDS.map((slot) => `${SLOT_NAMES[slot]} ${modDef(slotOfSet(s, slot))?.name ?? 'leer'}`).join(', ')}`;
    const ask = ui.ask === `all:${s.id}`
      ? `<div class="ws-ask" role="group"><p>„${esc(s.name)}“ auf alle ${SPECIES_IDS.length} Arten legen? Ihre sechs Plätze werden ersetzt.</p><div class="ws-acts"><button class="mini ws-yes" data-ws="all" data-id="${s.id}">Ja, auf alle</button><button class="mini" data-ws="no">Nein</button></div></div>`
      : ui.ask === `del:${s.id}`
        ? `<div class="ws-ask" role="group"><p>Eigenes Set „${esc(s.name)}“ löschen? Die Arten behalten, was sie tragen.</p><div class="ws-acts"><button class="mini ws-yes ws-danger" data-ws="del" data-id="${s.id}">Ja, löschen</button><button class="mini" data-ws="no">Nein</button></div></div>`
        : '';
    const ren = ui.ren === s.id
      ? `<div class="ws-ren"><input data-ws-ren maxlength="${SET_LIMITS.name}" value="${esc(ui.renText)}" aria-label="Neuer Name für ${esc(s.name)}" autocomplete="off" spellcheck="false"><button class="mini ws-yes" data-ws="ren-ok" data-id="${s.id}">OK</button><button class="mini" data-ws="no">Abbrechen</button></div>`
      : '';
    return `<div class="ws-card${on ? ' on' : ''}${s.own ? ' own' : ''}" style="--s:${s.colour}" role="listitem" data-ws-card="${s.id}">
      <button class="ws-main" data-ws="apply" data-id="${s.id}" aria-pressed="${on}" aria-label="${esc(label)}">
        <span class="ws-top"><b>${esc(s.name)}</b><em>${on ? '✓ trägt es' : s.own ? 'Eigenes' : 'Werk'}</em></span>
        <span class="dots ws-dots" aria-hidden="true">${dots}</span>
        ${s.text ? `<small>${esc(s.text)}</small>` : ''}<small class="ws-parts">${esc(parts(s))}</small>
      </button>
      <div class="ws-acts"><button class="mini" data-ws="ask-all" data-id="${s.id}">Auf alle Arten</button>${s.own ? `<button class="mini" data-ws="ren" data-id="${s.id}">Umbenennen</button><button class="mini" data-ws="ask-del" data-id="${s.id}">Löschen</button>` : ''}</div>
      ${ask}${ren}
    </div>`;
  };
  const html = (sp: Species) => {
    const sets = allSets(), empty = modsNow(sp).length === 0;
    return `<h4>Alien-Sets</h4>
      <p class="why">Ein Tipp auf ein Set legt alle sechs Plätze von ${esc(SPECIES[sp].name)} auf einmal. Ein gestrichelter Platz im Set wird <b>geleert</b>. Danach kannst du jeden Platz weiter einzeln ändern; „Zurücksetzen“ oben bringt den Werkszustand.</p>
      <div class="ws-row" role="list">${sets.map((s) => card(sp, s)).join('')}</div>
      <div class="ws-save">
        <label class="ws-lab"><span>Die sechs Plätze von ${esc(SPECIES[sp].name)} als eigenes Set</span>
          <input data-ws-name maxlength="${SET_LIMITS.name}" placeholder="Name, z. B. Tzrak" value="${esc(ui.newName)}" autocomplete="off" spellcheck="false"></label>
        <button class="soft ws-savebtn" data-ws="save"${empty ? ' disabled' : ''}>Als Set speichern</button>
      </div>`;
  };
  const zeige = (sp: Species) => {
    ui.sp = sp;
    const box = root.querySelector<HTMLElement>('[data-wsets]');
    if (!box) return;
    const h = html(sp);
    if (h === ui.drawn && box.innerHTML) return;
    box.innerHTML = h;
    ui.drawn = h;
  };
  const again = () => { if (ui.sp) { ui.drawn = ''; zeige(ui.sp); } };

  const save = () => {
    const sp = ui.sp;
    if (!sp) return;
    const r = saveSetFrom(sp, ui.newName);
    if (typeof r === 'string') { d.audio.play('crack', 0.4, 0.7); d.say(r, 'warn'); again(); return; }
    d.audio.play('reveal', 0.5, 1.2);
    ui.newName = '';
    d.say(`Set „${r.name}“ gespeichert – es steht jetzt hinten in der Reihe.`, 'gut');
    again();
    root.querySelector<HTMLElement>(`[data-ws-card="${r.id}"]`)?.scrollIntoView?.({ behavior: 'smooth', inline: 'end', block: 'nearest' });
  };
  const rename = (id: string) => {
    const no = renameSet(id, ui.renText);
    if (no) { d.audio.play('crack', 0.4, 0.7); d.say(no, 'warn'); return; }
    d.audio.play('pick', 0.6, 1.1);
    ui.ren = ''; ui.renText = '';
    d.say(`Umbenannt in „${setById(id)?.name ?? ''}“.`, 'gut');
    again();
  };

  /** a click in the workshop: true when it was one of ours */
  const klick = (t: Element): boolean => {
    const b = t.closest?.<HTMLElement>('[data-ws]');
    if (!b || !root.contains(b) || (b as HTMLButtonElement).disabled) return !!t.closest?.('[data-wsets]');
    const sp = ui.sp, id = b.dataset.id ?? '', s = setById(id);
    switch (b.dataset.ws) {
      case 'apply':
        if (!sp || !s) return true;
        ui.ask = '';
        applySet(sp, id);
        d.audio.play('pick', 0.7, 1.15);
        d.say(`${s.name} liegt jetzt auf ${SPECIES[sp].name}: alle sechs Plätze gesetzt.`, 'gut');
        d.changed();
        return true;
      case 'ask-all': case 'ask-del':
        d.audio.play('tap', 0.7, 0.9);
        ui.ask = ui.ask === `${b.dataset.ws.slice(4)}:${id}` ? '' : `${b.dataset.ws.slice(4)}:${id}`;
        ui.ren = '';
        again();
        return true;
      case 'no':
        d.audio.play('tap', 0.6, 0.9);
        ui.ask = ''; ui.ren = ''; ui.renText = '';
        again();
        return true;
      case 'all': {
        ui.ask = '';
        const n = s ? applySetToAll(id) : 0;
        d.audio.play('reveal', 0.5, 1.1);
        d.say(n ? `${s!.name} liegt jetzt auf allen ${n} Arten.` : 'Dieses Set gibt es nicht mehr.', n ? 'gut' : 'warn');
        d.changed();
        return true;
      }
      case 'del':
        ui.ask = '';
        if (deleteSet(id)) { d.audio.play('tap', 0.8, 0.75); d.say(`Set „${s?.name ?? ''}“ gelöscht.`, 'gut'); }
        again();
        return true;
      case 'ren':
        d.audio.play('tap', 0.7, 1.05);
        ui.ask = ''; ui.ren = id; ui.renText = s?.name ?? '';
        again();
        root.querySelector<HTMLInputElement>('[data-ws-ren]')?.focus?.();
        return true;
      case 'ren-ok': rename(id); return true;
      case 'save': save(); return true;
    }
    return true;
  };

  const onInput = (ev: Event) => {
    const el = ev.target as HTMLInputElement;
    if (el.matches?.('[data-ws-name]')) ui.newName = el.value;
    else if (el.matches?.('[data-ws-ren]')) ui.renText = el.value;
  };
  const onKey = (ev: Event) => {
    const k = ev as KeyboardEvent, el = k.target as HTMLElement;
    if (k.key !== 'Enter') return;
    if (el.matches?.('[data-ws-name]')) { k.preventDefault(); save(); }
    else if (el.matches?.('[data-ws-ren]') && ui.ren) { k.preventDefault(); rename(ui.ren); }
  };
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onKey);
  // another tab or a check changed the own sets: show them
  const stopSets = onAlienSets(() => again());

  return {
    zeige,
    klick,
    stop() { root.removeEventListener('input', onInput); root.removeEventListener('keydown', onKey); stopSets(); },
  };
}
