// The ready-made F2 chat for any game, no framework: `mountPanel(host, { theme })` and it is there. A labelled
// button opens it (phones and desktop), F2 on a keyboard, View on a pad. The look comes from the game: CSS variables
// under its theme class. Everything from the server is shown as plain text (textContent), never as markup.
// The pieces: compose.ts (writing, pictures, voice), thread.ts (one talk), now.ts (state, plan, Stop),
// views.ts (sign-in, list, settings), pad.ts, sparks.ts.
import { newerOnline } from '../fresh.ts';
import { HubError, Hub } from '../hub.ts';
import type { GameHost } from '../host.ts';
import { takeMoment, warmMoment } from '../moment.ts';
import { badge, Notices, permission, setBadgeLook, troubled, type BadgeLook, type News } from '../notice.ts';
import { imagesIn } from '../pictures.ts';
import { prefs } from '../prefs.ts';
import { PanelSound, type Cue, type SoundFiles } from '../sound.ts';
import { Talks, type Unsent } from '../talks/store.ts';
import { Composer } from './compose.ts';
import { NowBox } from './now.ts';
import { watchPad } from './pad.ts';
import { ReportView, reportWords } from './report.ts';
import { Sparks } from './sparks.ts';
import { ThreadView } from './thread.ts';
import { h, sign, SIGN } from './ui.ts';
import { drawDoor, drawList, drawSettings, type Door } from './views.ts';
import { german, type Words } from './words.ts';
import './panel.css';

export interface PanelOptions {
  /** class on the panel for the game's look; its variables live in the game's stylesheet */
  theme?: string;
  words?: Words;
  /** the game's own panel sounds (Sound Studio); see SoundFiles */
  sounds?: SoundFiles;
  /** the colours of the unread mark on the tab */
  badge?: Partial<BadgeLook>;
  /** resolves when the game stands (used to come back into the chat after loading a newer version) */
  ready?: Promise<unknown>;
}

/** the cues this panel plays; nothing else is fetched */
const USED: Cue[] = ['open', 'close', 'tab', 'hover', 'click', 'on', 'off', 'micOn', 'micOff', 'shot', 'send', 'error', 'remove', 'zoom', 'signedIn', 'reply', 'done', 'problem'];

export interface PanelHandle {
  open(talk?: string): void;
  close(): void;
  toggle(): void;
  readonly isOpen: boolean;
  destroy(): void;
}

const TOAST_MS = 6500;
const PHONE = '(max-width: 720px), (pointer: coarse) and (max-height: 559px)';

export function mountPanel(host: GameHost, options: PanelOptions = {}): PanelHandle {
  const w = options.words ?? german;
  const hub = new Hub(host.game);
  const talks = new Talks(hub);
  const sound = new PanelSound(host.audio, { only: USED, ...options.sounds });
  const play = (cue: Cue) => sound.play(cue);
  const fine = () => matchMedia('(pointer: fine)').matches;
  const BACK = `sk.back.${host.game}`;
  if (options.badge) setBadgeLook(options.badge);

  let isOpen = false;
  let settingsOpen = false;
  /** "Problem with the chat?": a report to NoteTree itself, not to the lead */
  let reportOpen = false;
  let reportTalk: string | null = null;
  let report: ReportView | null = null;
  let retaking = false;
  let build: 'same' | 'newer' | 'arrived' = 'same';
  let door: Door = { state: 'closed' };
  let doorTimer = 0;
  let shownView = '';
  let shownSig = '';
  let thread: ThreadView | null = null;
  let heard = 0;
  let every = 0;

  /* ------------------------------------------------------------------ the frame */
  const fabCount = h('b', { class: 'sk-fab-count', hidden: true });
  const fab = h('button', { class: 'sk-fab', type: 'button', 'aria-label': w.open, title: `${w.chat} (F2)`, onclick: () => (play('open'), open()) },
    sign(SIGN.chat), h('span', { class: 'sk-fab-label' }, w.chat), h('kbd', {}, 'F2'), fabCount);
  const toastText = h('span', { class: 'sk-toast-text' });
  const toastTitle = h('b', {});
  const toast = h('button', { class: 'sk-toast', type: 'button', hidden: true }, sign(SIGN.chat), h('span', { class: 'sk-toast-body' }, toastTitle, toastText));

  const title = h('b', { class: 'sk-title' }, w.chat);
  const titleRow = h('div', { class: 'sk-title-row' }, title);
  const subtitle = h('small', { class: 'sk-subtitle' });
  const backCount = h('b', { class: 'sk-back-count', hidden: true });
  const backBtn = h('button', { class: 'sk-icon sk-back', type: 'button', 'aria-label': w.back, title: w.back, onclick: () => back() }, sign(SIGN.back), backCount);
  const newBtn = h('button', { class: 'sk-icon sk-new', type: 'button', 'aria-label': w.newTalk, title: w.newTalk, onclick: () => (play('click'), go(crypto.randomUUID())) }, sign(SIGN.plus));
  const gearBtn = h('button', { class: 'sk-icon sk-gear', type: 'button', 'aria-label': w.settings, title: w.settings, onclick: () => (play('tab'), (settingsOpen = reportOpen || !settingsOpen), (reportOpen = false), draw()) }, sign(SIGN.gear));
  const closeBtn = h('button', { class: 'sk-icon sk-close', type: 'button', 'aria-label': w.close, title: `${w.close} (Esc)`, onclick: () => close() }, sign(SIGN.close));
  const head = h('div', { class: 'sk-head' }, h('i', { class: 'sk-grip', 'aria-hidden': 'true' }), backBtn, h('div', { class: 'sk-heading' }, titleRow, subtitle), newBtn, gearBtn, closeBtn);

  const freshBox = h('div', { class: 'sk-fresh', role: 'status', hidden: true });
  const now = new NowBox({ talks, w, play, redraw: () => draw(), done: (el) => requestAnimationFrame(() => {
    const r = el.getBoundingClientRect();
    sparks.burst(r.left + 20, r.top + 20, 34, 230);
  }) });
  const body = h('div', { class: 'sk-body' });
  const below = h('button', { class: 'sk-below', type: 'button', hidden: true }, sign(SIGN.down), w.newBelow);
  const composer = new Composer({ host, talks, w, play, enlarge: (url, from) => showLarge(url, from), retake: () => retake(), sent: (_id, from) => celebrate(from) });
  const hints = h('div', { class: 'sk-hints' });

  const panel = h('div', { class: 'sk-panel', role: 'dialog', 'aria-label': w.chat, 'aria-modal': 'false', tabIndex: -1 },
    head, freshBox, now.el, h('div', { class: 'sk-mid' }, body, below), composer.el, hints);
  const scrim = h('div', { class: 'sk-scrim', onclick: () => close() }, h('p', { class: 'sk-paused' }, h('i', {}), w.paused));
  const finder = h('div', { class: 'sk-finder', hidden: true },
    h('i', {}), h('i', {}), h('i', {}), h('i', {}),
    h('p', {}, h('b', {}, w.finder), h('small', {}, w.finderKeys)),
    h('div', { class: 'sk-finder-row' },
      h('button', { type: 'button', class: 'sk-shutter', onclick: () => endRetake(true) }, sign(SIGN.camera), h('span', {}, w.snap)),
      h('button', { type: 'button', class: 'sk-finder-cancel', onclick: () => (play('close'), endRetake(false)) }, w.cancel)));
  const large = h('div', { class: 'sk-large', hidden: true, role: 'dialog', 'aria-label': w.enlarge, onclick: () => closeLarge() });
  const flash = h('div', { class: 'sk-flash', 'aria-hidden': 'true' });
  const root = h('div', { class: `sk-root ${options.theme ?? ''}`, 'data-nocapture': '' }, scrim, fab, toast, panel, finder, large, flash);
  const sparks = new Sparks(root);
  root.append(sparks.canvas);
  host.stage.append(root);

  // the game must not see what happens in the chat: keys, drags, wheels stay here
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel', 'click', 'contextmenu'] as const)
    for (const el of [panel, scrim, large, finder]) el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  for (const type of ['pointerdown', 'touchstart', 'click'] as const) for (const el of [fab, toast]) el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'F2' && e.key !== 'Escape') e.stopPropagation();
  });
  panel.addEventListener('input', (e) => e.stopPropagation());
  // a mouse over a button ticks, once per button
  let over: Element | null = null;
  root.addEventListener('pointerover', (e) => {
    const b = (e.target as Element).closest('button');
    if (b !== over && b && e.pointerType === 'mouse') play('hover');
    over = b;
  });

  /* ------------------------------------------------------------------ news while he is not watching */
  const notices = new Notices(host.game, (n) => {
    play(troubled(n) ? 'problem' : 'done');
    if (!isOpen) showToast(n);
  }, (id) => openTalk(id));
  let toastTimer = 0;
  let toastCount = 0;
  function showToast(n: News) {
    // each line counts once (checks and screen readers see a new one even when one is still up)
    toast.dataset.n = String(++toastCount);
    toastTitle.textContent = n.title || w.lead;
    toastText.textContent = n.text;
    toast.classList.toggle('trouble', troubled(n));
    toast.onclick = () => (play('click'), openTalk(n.talk));
    toast.hidden = false;
    toast.classList.remove('out');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.classList.add('out');
      toastTimer = window.setTimeout(() => (toast.hidden = true), 400);
    }, TOAST_MS);
  }
  function openTalk(id: string) {
    toast.hidden = true;
    open(id);
  }
  talks.onNews = async (news) => {
    // A reply waiting on sign-in should not time out behind the loading screen.
    await options.ready;
    if (hub.signedIn && root.isConnected) notices.tell(news);
  };
  talks.onRejected = (m: Unsent, why: string) => void composer.giveBack(m, w.trouble(why));

  /* ------------------------------------------------------------------ signing in */
  hub.onKey = () => {
    if (hub.signedIn) talks.start();
    else {
      notices.clearPending();
      toast.hidden = true;
      composer.drop();
      talks.forget();
    }
    talks.watch(isOpen && hub.signedIn);
    draw();
  };
  if (hub.signedIn) talks.start();
  async function signIn() {
    play('click');
    door = { state: 'starting' };
    draw();
    try {
      door = { state: 'waiting', invite: await hub.begin() };
      pollDoor();
    } catch (e) {
      door = { state: 'trouble', line: (e as Error).message };
      play('error');
    }
    draw();
  }
  function pollDoor() {
    window.clearTimeout(doorTimer);
    if (door.state !== 'waiting' || !isOpen) return;
    const invite = door.invite;
    doorTimer = window.setTimeout(async () => {
      if (door.state !== 'waiting' || door.invite !== invite) return;
      if (Date.now() > invite.until) return ((door = { state: 'expired' }), draw());
      try {
        const r = await hub.ask(invite);
        if (r === 'done') {
          door = { state: 'closed' };
          play('signedIn');
        } else if (r !== 'waiting') door = { state: r };
        else return pollDoor();
      } catch (e) {
        if ((e as HubError).kind === 'no-access') door = { state: 'trouble', line: (e as Error).message };
        else return pollDoor();
      }
      draw();
    }, invite.everyMs);
  }

  /* ------------------------------------------------------------------ open, close, move around */
  function open(talk?: string) {
    if (retaking) endRetake(false);
    const arriving = !isOpen;
    if (arriving) {
      isOpen = true;
      keyboard();
      // the panel shows it all now: no line over it
      window.clearTimeout(toastTimer);
      toast.hidden = true;
      // where he stands and, if wanted, the picture: before anything changes
      composer.opened(true);
      host.hold(true);
      document.exitPointerLock?.();
      root.classList.add('open');
      void sound.load();
      talks.watch(hub.signedIn);
      if (door.state === 'waiting') pollDoor();
      warmMoment(host.stage);
      every = window.setInterval(() => (draw(), look()), 30_000);
      look();
    }
    // F2 goes straight into a conversation: an unread answer, else where he was, else a new one
    const into = () => {
      if (!isOpen) return;
      if (hub.signedIn) {
        const want = talk ?? (arriving ? talks.pick() : talks.open);
        if (want !== null && want !== talks.open) go(want);
        else draw();
      } else draw();
      if (!arriving) return;
      composer.arrived();
      // a mouse and keys: the cursor is in the note. A phone keeps its keyboard away until he taps
      window.setTimeout(() => (fine() && !composer.el.hidden ? composer.field : panel).focus({ preventScroll: true }), 60);
    };
    draw();
    if (hub.signedIn) void talks.loaded().then(into);
    else into();
  }

  function close() {
    if (!isOpen) return;
    play('close');
    composer.stash();
    composer.closed();
    isOpen = false;
    settingsOpen = false;
    reportOpen = false;
    if (build === 'arrived') build = 'same';
    closeLarge();
    root.classList.remove('open');
    panel.style.removeProperty('translate');
    talks.watch(false);
    window.clearTimeout(doorTimer);
    window.clearInterval(every);
    (document.activeElement as HTMLElement | null)?.blur();
    host.hold(false);
  }

  function go(to: string | null) {
    composer.stash();
    talks.show(to);
    settingsOpen = false;
    reportOpen = false;
    draw();
  }

  /** "Problem with the chat?": the talk he was in goes along, so the check knows where it happened */
  function openReport() {
    composer.stash();
    reportTalk = talks.open;
    reportOpen = true;
    draw();
    report?.opened();
  }

  /** how the chat stands right now: goes with a report so the check sees what he saw */
  function panelState(): Record<string, unknown> {
    const open = reportTalk;
    const status = open ? talks.thread(open).status : null;
    return {
      gespraeche: talks.list.length, offen: open ? (talks.title(open) || 'neu').slice(0, 80) : 'keins', lage: status?.lage ?? null,
      ungelesen: talks.unread, unterwegs: talks.outbox.length, liste: talks.listed ? 'geladen' : 'nicht geladen',
      netz: talks.trouble || (navigator.onLine === false ? 'offline' : 'ok'), fassung: build, seite: talks.test && talks.test.url === location.origin ? 'Testseite' : location.host, spiel: talks.game || host.game,
      browser: navigator.userAgent.slice(0, 160),
    };
  }

  /** one step back: from the settings or a conversation to the list, from there to the game */
  function back() {
    if (reportOpen) return (play('tab'), (reportOpen = false), draw());
    if (settingsOpen) return (play('tab'), (settingsOpen = false), draw());
    if (hub.signedIn && talks.open !== null && !talks.plain) return (play('tab'), go(null));
    close();
  }

  /* ------------------------------------------------------------------ take the picture again, from inside the game */
  function retake() {
    retaking = true;
    close();
    finder.hidden = false;
    root.classList.add('retaking');
  }
  function endRetake(snap: boolean) {
    if (!retaking) return;
    retaking = false;
    finder.hidden = true;
    root.classList.remove('retaking');
    let m = null;
    if (snap) {
      try {
        m = takeMoment(host);
        flash.classList.remove('go');
        void flash.offsetWidth;
        flash.classList.add('go');
        play('shot');
      } catch {
        play('error');
      }
    }
    const talk = talks.open;
    open(talk ?? undefined);
    if (m) composer.attach(m);
  }

  /* ------------------------------------------------------------------ a picture grows out of its thumbnail */
  function showLarge(url: string, from: HTMLElement) {
    const img = h('img', { alt: '', src: url });
    large.replaceChildren(img, h('p', {}, w.closePicture));
    large.hidden = false;
    play('zoom');
    const start = from.getBoundingClientRect();
    img.onload = () => {
      const end = img.getBoundingClientRect();
      if (!end.width) return;
      const s = start.width / end.width;
      img.animate([{ translate: `${start.left + start.width / 2 - end.left - end.width / 2}px ${start.top + start.height / 2 - end.top - end.height / 2}px`, scale: String(s), opacity: 0.4 }, { translate: '0 0', scale: '1', opacity: 1 }],
        { duration: 460, easing: 'cubic-bezier(0.2, 1.3, 0.4, 1)' });
    };
  }
  function closeLarge() {
    if (large.hidden) return false;
    large.hidden = true;
    large.replaceChildren();
    if (isOpen) play('close');
    return true;
  }

  /* ------------------------------------------------------------------ a wish leaves */
  function celebrate(from: DOMRect) {
    const x = from.left + from.width / 2, y = from.top + from.height / 2;
    sparks.burst(x, y, 30, 220);
    const stamp = h('b', { class: 'sk-stamp sk-sent', role: 'status' }, w.sent);
    composer.field.parentElement?.append(stamp);
    window.setTimeout(() => stamp.remove(), 1000);
    // lights carry it to its place in the talk
    window.setTimeout(() => {
      const mine = body.querySelectorAll('.sk-msg.mine');
      const r = mine[mine.length - 1]?.getBoundingClientRect();
      if (r) sparks.fly([x, y], [r.left + r.width * 0.7, r.top + r.height / 2], 18);
    }, 90);
  }

  /** a report left: lights from the button and the stamp */
  function reported(from: DOMRect) {
    const x = from.left + from.width / 2, y = from.top + from.height / 2;
    sparks.burst(x, y, 26, 200);
    const stamp = h('b', { class: 'sk-stamp', style: `left:${x}px;top:${y}px` }, reportWords(w).sent);
    root.append(stamp);
    window.setTimeout(() => stamp.remove(), 1400);
  }

  /* ------------------------------------------------------------------ a newer version online? */
  function look() {
    if (build !== 'same' || document.hidden) return;
    void newerOnline().then((yes) => {
      if (!yes || build !== 'same') return;
      build = 'newer';
      play('reply');
      draw();
    });
  }
  async function loadBuild() {
    play('send');
    composer.stash();
    await talks.save();
    try { sessionStorage.setItem(BACK, JSON.stringify({ talk: talks.open })); } catch { /* the game still opens */ }
    location.reload();
  }
  /** to the test page, signed in already; drafts are kept like before a reload */
  async function openTest(url: string) {
    play('send');
    composer.stash();
    await talks.save();
    location.assign(hub.testLink(url));
  }
  function drawFresh() {
    // on another page of the game (the public one) nothing finished is in: the one way is the test page
    const away = build === 'same' && hub.signedIn && talks.test && talks.test.url !== location.origin ? talks.test : null;
    const state = away ? `away-${away.number}` : build;
    freshBox.hidden = state === 'same';
    if (freshBox.dataset.state === state) return;
    freshBox.dataset.state = state;
    if (away) {
      freshBox.replaceChildren(sign(SIGN.spark), h('p', {}, h('b', {}, w.away(away.number)), h('small', {}, w.awayLine)),
        h('button', { type: 'button', class: 'sk-cta small', onclick: () => void openTest(away.url) }, w.openTest));
      return;
    }
    freshBox.replaceChildren(sign(SIGN.spark),
      h('p', {}, h('b', {}, build === 'newer' ? w.newer : w.arrived), h('small', {}, build === 'newer' ? w.newerLine : w.arrivedLine)),
      ...(build === 'newer' ? [h('button', { type: 'button', class: 'sk-cta small', onclick: () => void loadBuild() }, w.load)] : []));
  }

  /* ------------------------------------------------------------------ drawing */
  let queued = 0;
  talks.subscribe(() => {
    const count = hub.signedIn ? talks.unread : 0;
    // the tab title and icon count even while the panel is shut or the tab is hidden
    badge(count);
    fabCount.textContent = count > 9 ? '9+' : String(count);
    fabCount.hidden = count === 0;
    fab.classList.toggle('news', count > 0);
    notices.game = talks.game;
    if (isOpen && !queued) queued = requestAnimationFrame(() => ((queued = 0), draw()));
  });
  heard = talks.replies;

  function draw() {
    if (!isOpen) return;
    const signed = hub.signedIn;
    const view = !signed ? 'door' : reportOpen ? 'report' : settingsOpen ? 'settings' : talks.open === null ? 'list' : `talk:${talks.open}`;
    const kind = view.split(':')[0];
    const changed = view !== shownView;
    if (changed) {
      thread?.destroy();
      thread = null;
      body.replaceChildren();
      body.scrollTop = 0;
      shownSig = '';
      composer.show(kind === 'talk' ? talks.open : null);
    }
    shownView = view;
    panel.dataset.view = kind;

    const plain = talks.plain;
    backBtn.hidden = !signed || (plain && kind !== 'report') || (kind !== 'talk' && kind !== 'settings' && kind !== 'report');
    const others = talks.list.reduce((n, t) => n + (t.id === talks.open ? 0 : t.unread), 0);
    backCount.textContent = String(others);
    backCount.hidden = kind !== 'talk' || !others;
    gearBtn.hidden = !signed || (kind === 'settings' && !backBtn.hidden);
    gearBtn.classList.toggle('on', settingsOpen);
    const t = kind === 'talk' ? talks.thread(talks.open!) : null;
    newBtn.hidden = kind !== 'talk' || plain || !(t!.messages.length || talks.outbox.some((m) => m.talk === talks.open));
    const heading = kind === 'talk' ? talks.title(talks.open!) || w.newTalk : kind === 'settings' ? w.settings : kind === 'report' ? reportWords(w).title : w.chat;
    // The full wish is in the conversation. A sentence here would push the messages off small screens.
    const short = kind === 'talk' && heading.length > 18 ? w.lead : heading;
    if (title.textContent !== short) title.textContent = short;
    title.title = heading;
    subtitle.textContent = [talks.game, w.paused].filter(Boolean).join(' · ');
    drawFresh();
    now.update(kind === 'talk' ? talks.open : null, t?.status ?? null);
    // A bare completion fits beside the title. Plans, errors and actions keep their full width.
    const compact = now.el.querySelector('.sk-now.fertig .sk-now-head:only-child') && !now.el.querySelector('button');
    if (compact && now.el.parentNode !== titleRow) titleRow.append(now.el);
    else if (!compact && now.el.parentNode === titleRow) freshBox.after(now.el);
    composer.el.hidden = kind !== 'talk';
    if (kind === 'talk') composer.refresh();
    drawHints(kind);

    const top = body.scrollTop;
    if (kind === 'report') {
      below.hidden = true;
      report ??= new ReportView({ hub, host, w, play, panelState, talk: () => reportTalk, sent: reported });
      if (!body.contains(report.el)) body.replaceChildren(report.el);
      report.refresh();
    } else if (kind === 'talk') {
      thread ??= new ThreadView(talks.open!, { talks, hub, w, play, body, below, enlarge: showLarge });
      if (!body.contains(thread.el)) body.replaceChildren(thread.el);
      thread.update();
    } else {
      below.hidden = true;
      const minute = Math.floor(Date.now() / 60_000);
      const sig = kind === 'door' ? JSON.stringify(door) : kind === 'settings' ? JSON.stringify([prefs.get(), permission(), talks.name])
        : JSON.stringify([talks.rows(), talks.trouble, talks.more, talks.listed, talks.name, minute]);
      if (sig !== shownSig) {
        shownSig = sig;
        body.replaceChildren(kind === 'door' ? drawDoor(door, w, play, () => void signIn(), () => ((door = { state: 'closed' }), draw()))
          : kind === 'settings' ? drawSettings(w, play, talks.name, () => draw(), () => void hub.signOut().then(() => ((settingsOpen = false), draw())), openReport)
            : drawList(talks, hub, w, play, go, openReport));
        body.scrollTop = top;
      }
    }
    if (changed) {
      // the new page rises, line after line
      for (const el of [body, composer.el]) el.classList.remove('enter'), void el.offsetWidth, el.classList.add('enter');
      window.setTimeout(() => body.classList.remove('enter'), 900);
    }
    // the lead answered while he reads along
    if (talks.replies > heard) play('reply');
    heard = talks.replies;
  }

  let hintsFor = '';
  function drawHints(kind: string) {
    if (kind === hintsFor) return;
    hintsFor = kind;
    hints.replaceChildren(h('span', {}, h('kbd', {}, 'Esc'), ` ${w.backHint}`), ...(kind === 'talk' ? [h('span', {}, h('kbd', {}, '⇧ ⏎'), ` ${w.lineHint}`)] : []));
  }

  /* ------------------------------------------------------------------ keys, paste, drop */
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'F2') {
      e.preventDefault();
      if (e.repeat) return;
      if (retaking) endRetake(true);
      else if (isOpen) close();
      else (play('open'), open());
    } else if (e.key === 'Escape' && (isOpen || retaking)) {
      e.preventDefault();
      e.stopPropagation();
      if (closeLarge() || (isOpen && now.cancel())) return;
      if (retaking) return (play('close'), endRetake(false));
      close();
    } else if (e.key === 'Enter' && isOpen && !e.shiftKey && !e.isComposing && e.target === document.body) {
      e.preventDefault();
      void composer.send();
    }
  };
  window.addEventListener('keydown', onKey, true);
  /** pasted or dropped pictures; on the list they start a new conversation */
  const take = (data: DataTransfer | null, e: Event) => {
    const files = imagesIn(data);
    if (!files.length || !hub.signedIn || settingsOpen) return;
    e.preventDefault();
    if (talks.open === null) go(crypto.randomUUID());
    void composer.addFiles(files);
  };
  const onPaste = (e: ClipboardEvent) => isOpen && take(e.clipboardData, e);
  window.addEventListener('paste', onPaste);
  panel.addEventListener('dragover', (e) => (e.preventDefault(), panel.classList.add('dropping')));
  panel.addEventListener('dragleave', (e) => !panel.contains(e.relatedTarget as Node) && panel.classList.remove('dropping'));
  panel.addEventListener('drop', (e) => (e.preventDefault(), panel.classList.remove('dropping'), take(e.dataTransfer, e)));

  /* ------------------------------------------------------------------ phones: pull the sheet down, make room for the keyboard */
  let pull: { y: number; t: number; id: number } | null = null;
  let pulled = 0;
  head.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !matchMedia(PHONE).matches || (e.target as Element).closest('button')) return;
    pull = { y: e.clientY, t: performance.now(), id: e.pointerId };
    pulled = 0;
    head.setPointerCapture(e.pointerId);
    panel.classList.add('pulling');
  });
  head.addEventListener('pointermove', (e) => {
    if (!pull || e.pointerId !== pull.id) return;
    pulled = Math.max(0, e.clientY - pull.y);
    panel.style.translate = `0 ${pulled}px`;
  });
  const letGo = () => {
    if (!pull) return;
    const quick = pulled / Math.max(1, performance.now() - pull.t) > 0.5;
    pull = null;
    panel.classList.remove('pulling');
    panel.style.removeProperty('translate');
    if (pulled > 120 || (quick && pulled > 40)) close();
  };
  head.addEventListener('pointerup', letGo);
  head.addEventListener('pointercancel', letGo);
  const keyboard = () => {
    if (!isOpen) return;
    const v = window.visualViewport;
    const top = Math.max(0, v?.offsetTop ?? 0);
    const visible = v?.height ?? window.innerHeight;
    const hidden = v ? Math.max(0, window.innerHeight - v.height - v.offsetTop) : 0;
    panel.style.setProperty('--sk-kb', `${Math.round(hidden)}px`);
    panel.style.setProperty('--sk-top', Math.round(top) + 'px');
    panel.classList.toggle('typing', window.innerHeight - visible > 80 || visible < 280);
  };
  const resized = () => {
    if (!isOpen) return;
    keyboard();
    composer.refresh();
  };
  window.addEventListener('resize', resized);
  window.visualViewport?.addEventListener('resize', keyboard);
  window.visualViewport?.addEventListener('scroll', keyboard);

  /* ------------------------------------------------------------------ the pad */
  const stopPad = watchPad({
    isOpen: () => isOpen,
    retaking: () => retaking,
    open: () => (play('open'), open()),
    close,
    back: () => void (closeLarge() || (now.cancel() ? true : back())),
    send: () => void composer.send(),
    mic: () => composer.toggleMic(),
    snap: () => endRetake(true),
    cancel: () => endRetake(false),
    reach: () => Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]), textarea')).filter((el) => el.offsetParent !== null),
    moved: () => play('hover'),
  });

  // a tab that comes back redraws what changed while it was hidden
  const onVisible = () => !document.hidden && (draw(), isOpen && look());
  document.addEventListener('visibilitychange', onVisible);
  // the list grows while he scrolls down it
  body.addEventListener('scroll', () => {
    if (panel.dataset.view === 'list' && talks.more && body.scrollHeight - body.scrollTop - body.clientHeight < 240) void talks.readMoreTalks();
  }, { passive: true });

  // back after loading a newer version: the same conversation, drafts and all
  let kept: string | null = null;
  try {
    kept = sessionStorage.getItem(BACK);
    sessionStorage.removeItem(BACK);
  } catch { /* storage can be blocked inside another app */ }
  if (kept !== null) {
    void Promise.all([options.ready, talks.loaded()]).then(() => {
      build = 'arrived';
      open((JSON.parse(kept) as { talk: string | null }).talk ?? undefined);
    });
  }

  return {
    open: (talk?: string) => open(talk),
    close,
    toggle: () => (isOpen ? close() : open()),
    get isOpen() { return isOpen; },
    destroy() {
      notices.clearPending();
      window.clearTimeout(toastTimer);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('resize', resized);
      window.visualViewport?.removeEventListener('resize', keyboard);
      window.visualViewport?.removeEventListener('scroll', keyboard);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(every);
      stopPad();
      thread?.destroy();
      report?.destroy();
      composer.dispose();
      sparks.dispose();
      talks.watch(false);
      badge(0);
      root.remove();
    },
  };
}
