// A game pad in the chat: View or Menu opens it, the stick or cross moves between the buttons, A presses, B goes
// back, X sends, Y speaks. Polled only while a pad is plugged in.

export interface PadApi {
  isOpen(): boolean;
  retaking(): boolean;
  open(): void;
  close(): void;
  back(): void;
  send(): void;
  mic(): void;
  snap(): void;
  cancel(): void;
  /** the buttons that can be reached, in reading order */
  reach(): HTMLElement[];
  moved(): void;
}

export function watchPad(api: PadApi): () => void {
  let raf = 0;
  let before: boolean[] | null = null;
  let hold = 0;
  const poll = (t: number) => {
    const pad = Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected);
    if (!pad) return (raf = 0);
    raf = requestAnimationFrame(poll);
    const now = pad.buttons.map((b) => b.pressed || b.value > 0.5);
    const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
    now[12] ||= ay < -0.6;
    now[13] ||= ay > 0.6;
    now[14] ||= ax < -0.6;
    now[15] ||= ax > 0.6;
    const was = before;
    before = now;
    if (!was) return;
    const edge = (i: number) => now[i] && !was[i];
    const again = (i: number, every: number) => {
      if (edge(i)) return ((hold = t + 350), true);
      if (!now[i] || t < hold) return false;
      return ((hold = t + every), true);
    };
    if (api.retaking()) {
      if (edge(8) || edge(0)) api.snap();
      else if (edge(1) || edge(9)) api.cancel();
      return;
    }
    if (!api.isOpen()) {
      if (edge(8) || edge(9)) api.open();
      return;
    }
    const all = api.reach();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const move = (d: number) => {
      all[at < 0 ? 0 : (at + d + all.length) % all.length]?.focus();
      api.moved();
    };
    if (edge(1)) api.back();
    else if (edge(9)) api.close();
    else if (edge(0)) (document.activeElement as HTMLElement | null)?.click?.();
    else if (edge(2)) api.send();
    else if (edge(3)) api.mic();
    else if (again(13, 130) || again(15, 130)) move(1);
    else if (again(12, 130) || again(14, 130)) move(-1);
  };
  const wake = () => {
    if (!raf) (before = null), (raf = requestAnimationFrame(poll));
  };
  window.addEventListener('gamepadconnected', wake);
  if (Array.from(navigator.getGamepads?.() ?? []).some((g) => g?.connected)) wake();
  return () => {
    window.removeEventListener('gamepadconnected', wake);
    cancelAnimationFrame(raf);
  };
}
