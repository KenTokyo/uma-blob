// The three quiet pages of the panel: sign-in, the list of conversations, the settings.
import type { Hub, Invite } from '../hub.ts';
import { ask, permission } from '../notice.ts';
import { prefs, type Prefs } from '../prefs.ts';
import type { Talks } from '../talks/store.ts';
import { reportWords } from './report.ts';
import { h, lazyPicture, order, sign, SIGN, type Play } from './ui.ts';
import type { Words } from './words.ts';

export type Door =
  | { state: 'closed' | 'starting' | 'expired' | 'refused' }
  | { state: 'waiting'; invite: Invite }
  | { state: 'trouble'; line: string };

export function drawDoor(door: Door, w: Words, play: Play, signIn: () => void, cancel: () => void) {
  const box = h('div', { class: 'sk-door' }, h('div', { class: 'sk-emblem', 'aria-hidden': 'true', style: order(0) }, sign(SIGN.spark), sign(SIGN.chat)));
  const add = (node: HTMLElement, i: number) => (node.setAttribute('style', order(i)), box.append(node));
  if (door.state === 'waiting') {
    const invite = door.invite;
    add(h('small', { class: 'sk-label' }, w.code), 1);
    add(h('p', { class: 'sk-code', 'aria-label': `${w.code} ${invite.code}` }, ...[...invite.code].map((c, i) => h('span', { class: c === '-' ? 'dash' : '', style: `--i:${i}` }, c))), 2);
    add(h('button', { class: 'sk-cta', type: 'button', onclick: () => (play('click'), window.open(invite.url, '_blank', 'noopener')) }, w.openLink), 3);
    add(h('p', { class: 'sk-wait', role: 'status' }, w.waitingBrowser, h('i', {}), h('i', {}), h('i', {})), 4);
    add(h('button', { class: 'sk-link', type: 'button', onclick: () => (play('close'), cancel()) }, w.cancel), 5);
    return box;
  }
  const line = door.state === 'trouble' ? w.trouble(door.line) : door.state === 'expired' ? `${w.expired} ${w.freshCode}` : door.state === 'refused' ? w.refused : w.signInLine;
  add(h('p', { class: `sk-lead ${door.state === 'trouble' ? 'trouble' : ''}`, role: 'status' }, line), 1);
  add(h('button', { class: 'sk-cta', type: 'button', disabled: door.state === 'starting', onclick: signIn },
    door.state === 'starting' ? w.oneMoment : door.state === 'closed' ? w.signIn : w.tryAgain), 2);
  add(h('p', { class: 'sk-note' }, w.signInNote), 3);
  return box;
}

/** `report`: opens "Problem with the chat?" (a NoteTree ticket); without it the quiet link stays away */
export function drawList(talks: Talks, hub: Hub, w: Words, play: Play, go: (id: string) => void, report?: () => void) {
  const rows = talks.rows();
  const list = h('ol', { class: 'sk-talks' });
  rows.forEach((r, i) => {
    const state = r.waiting ? (talks.trouble ? w.notSent : w.sending) : r.lage ? w.short[r.lage] : '';
    const head = r.title === 'New talk' ? w.newTalk : r.title || w.newTalk;
    const preview = r.preview === 'picture' ? w.picture : r.preview;
    const who = r.draft ? h('em', {}, `${w.draft}: `) : `${r.mine ? w.you : w.lead}: `;
    let face: Node = sign(SIGN.chat);
    if (r.picture) {
      const img = h('img', { alt: '' });
      if (r.picture.src) img.src = r.picture.src;
      else lazyPicture(hub, r.picture.id!, img);
      face = img;
    }
    list.append(h('li', { style: order(i) },
      h('button', { type: 'button', class: `sk-talk ${r.lage ?? ''} ${r.unread ? 'unread' : ''}`, 'data-talk': r.id, onclick: () => (play('tab'), go(r.id)) },
        h('span', { class: 'sk-face' }, face),
        h('span', { class: 'sk-talk-main' }, h('b', {}, head), h('span', { class: 'sk-preview' }, preview ? who : null, preview)),
        h('span', { class: 'sk-talk-side' },
          h('time', {}, w.ago(r.at)),
          state ? h('em', { class: `sk-state ${r.waiting ? 'wait' : r.lage}` }, state, r.steps && r.lage === 'arbeitet' ? ` ${r.steps.done}/${r.steps.total}` : '') : null,
          r.unread > 0 ? h('i', { class: 'sk-unread', 'aria-label': w.unread(r.unread) }, String(r.unread)) : null))));
  });
  return h('div', { class: 'sk-list' },
    h('div', { class: 'sk-list-head' },
      h('div', {}, h('b', { class: 'sk-h' }, w.yourTalks), h('small', { class: 'sk-label' }, talks.name ? w.signedInAs(talks.name) : w.signedIn)),
      h('button', { class: 'sk-cta small', type: 'button', onclick: () => (play('click'), go(crypto.randomUUID())) }, sign(SIGN.plus), w.newTalk)),
    talks.trouble ? h('p', { class: 'sk-note trouble', role: 'status' }, h('b', {}, w.trouble(talks.trouble)), ` ${w.offlineKept}`) : null,
    rows.length ? list : h('p', { class: 'sk-note' }, talks.listed || talks.trouble ? w.nothingYet : w.looking),
    talks.more ? h('p', { class: 'sk-note' }, w.olderTalks) : null,
    report ? h('button', { type: 'button', class: 'sk-link sk-report-link', onclick: () => (play('tab'), report()) }, reportWords(w).listLink) : null);
}

export function drawSettings(w: Words, play: Play, name: string, redraw: () => void, signOut: () => void, report?: () => void) {
  const p = prefs.get();
  let i = 0;
  const toggle = (key: keyof Prefs, label: string, line: string) =>
    h('button', { type: 'button', class: `sk-toggle ${p[key] ? 'on' : ''}`, role: 'switch', 'aria-checked': String(p[key]), 'data-key': key, style: order(i++), onclick: () => (play(p[key] ? 'off' : 'on'), prefs.set({ [key]: !p[key] }), redraw()) },
      h('i', { class: 'sk-switch' }), h('span', {}, h('b', {}, label), h('small', {}, line)));
  const asked = permission();
  const chrome = !p.notices ? null
    : asked === 'granted' ? h('p', { class: 'sk-note' }, w.chromeOn)
      : asked === 'denied' ? h('p', { class: 'sk-note trouble' }, w.chromeBlocked)
        : asked === 'unsupported' ? h('p', { class: 'sk-note' }, w.chromeMissing)
          : h('button', { type: 'button', class: 'sk-link', onclick: () => (play('click'), void ask(true).then(redraw)) }, w.chromeAsk);
  return h('div', { class: 'sk-settings' },
    toggle('notices', w.notices, w.noticesLine),
    chrome,
    toggle('listen', w.listenOpen, w.listenOpenLine),
    toggle('shot', w.shotOpen, w.shotOpenLine),
    toggle('along', w.along, w.alongLine),
    report ? h('button', { type: 'button', class: 'sk-toggle sk-report-entry', style: order(i++), onclick: () => (play('tab'), report()) },
      sign(SIGN.chat), h('span', {}, h('b', {}, reportWords(w).entry), h('small', {}, reportWords(w).entryLine))) : null,
    h('p', { class: 'sk-label' }, name ? w.signedInAs(name) : w.signedIn),
    h('button', { type: 'button', class: 'sk-link', onclick: () => (play('off'), signOut()) }, w.signOut));
}
