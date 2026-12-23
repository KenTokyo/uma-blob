// Small shared bits of the ready-made panel: elements, drawn signs, pictures that load when seen.
import type { Hub } from '../hub.ts';
import type { Cue } from '../sound.ts';
import type { Words } from './words.ts';

export type Play = (cue: Cue) => void;

type Kid = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'style') el.setAttribute('style', String(v));
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el && k !== 'list') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}

export const SIGN = {
  chat: 'M4 5.5C4 4.1 5.1 3 6.5 3h11C18.9 3 20 4.1 20 5.5v8c0 1.4-1.1 2.5-2.5 2.5H11l-4.6 3.8c-.5.4-1.2 0-1.2-.6V16h0C4.5 16 4 15.4 4 14.7zM9 9.6h.01M12 9.6h.01M15 9.6h.01',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  gear: 'M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8zM12 2.8l1.6 2.4 2.8-.7.7 2.8 2.4 1.6-1.2 2.6 1.2 2.6-2.4 1.6-.7 2.8-2.8-.7L12 21.2l-1.6-2.4-2.8.7-.7-2.8-2.4-1.6L5.7 12 4.5 9.4l2.4-1.6.7-2.8 2.8.7z',
  plus: 'M12 5v14M5 12h14',
  camera: 'M4 8.5C4 7.7 4.7 7 5.5 7h2.2l1.5-2h5.6l1.5 2h2.2c.8 0 1.5.7 1.5 1.5v9c0 .8-.7 1.5-1.5 1.5h-13C4.7 19 4 18.3 4 17.5zM12 10a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z',
  image: 'M5.5 4h13C19.3 4 20 4.7 20 5.5v13c0 .8-.7 1.5-1.5 1.5h-13C4.7 20 4 19.3 4 18.5v-13C4 4.7 4.7 4 5.5 4zM4.5 17l4.8-5 4 4 2.4-2.3 4 4M15 8.6h.01',
  mic: 'M12 3.5a3 3 0 0 0-3 3V12a3 3 0 0 0 6 0V6.5a3 3 0 0 0-3-3zM5.8 11.5a6.2 6.2 0 0 0 12.4 0M12 17.7v3M9 21h6',
  pin: 'M12 21s-6.5-5.6-6.5-10.6a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21zM12 8.2a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
  send: 'M4 12l15-7-4.5 14-3-5.5z',
  down: 'M6 9l6 6 6-6',
  spark: 'M12 3c.6 4.6 3.9 8 8.6 9-4.7 1-8 4.4-8.6 9-.6-4.6-3.9-8-8.6-9 4.7-1 8-4.4 8.6-9z',
} as const;

/** a small drawn sign; paths only, no images */
export const sign = (d: string, cls = 'sk-sign') => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
};

/** entrance order for staggered motion */
export const order = (i: number) => `--i:${Math.min(i, 8)}`;

export const clock = (at: string, w: Words) => new Date(at).toLocaleTimeString(w.locale, { hour: '2-digit', minute: '2-digit' });

/** pictures need the access key: fetched only once they come into view */
export function lazyPicture(hub: Hub, id: string, img: HTMLImageElement) {
  const eye = new IntersectionObserver(
    (seen) => {
      if (!seen.some((s) => s.isIntersecting)) return;
      eye.disconnect();
      void hub.picture(id).then((url) => (img.src = url), () => {});
    },
    { rootMargin: '300px' },
  );
  eye.observe(img);
  return img;
}
