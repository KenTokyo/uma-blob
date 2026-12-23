// A screenshot: the game's frame plus the interface as it stands, never the panel, and where that was.
// Taken synchronously; the JPEG is developed a moment later.
import type { GameHost, Whereabouts } from './host.ts';

export interface Moment {
  at: Date;
  image: Promise<Blob>;
  here: Whereabouts;
  /** taken by opening, not by a press: alone it is not worth keeping as a draft */
  auto: boolean;
}

export function takeMoment(host: Pick<GameHost, 'frame' | 'stage' | 'whereabouts'>, auto = false): Moment {
  const frame = host.frame();
  const ui = freeze(host.stage);
  return { here: host.whereabouts(), auto, at: new Date(), image: develop(frame, ui, window.innerWidth, window.innerHeight) };
}

/* ------------------------------------------------------------------ the interface, drawn into the picture */

const ANIMATED = ['opacity', 'transform', 'translate', 'stroke-dashoffset', 'letter-spacing', 'color', 'filter', 'text-shadow'];

/** a copy of the interface that keeps the look of anything mid-animation */
function freeze(stage: HTMLElement): HTMLElement {
  const live = [stage, ...stage.querySelectorAll('*')];
  const copy = stage.cloneNode(true) as HTMLElement;
  const twin = [copy, ...copy.querySelectorAll('*')] as HTMLElement[];
  live.forEach((el, i) => {
    if (!el.getAnimations().length) return;
    const now = getComputedStyle(el);
    for (const p of ANIMATED) twin[i].style.setProperty(p, now.getPropertyValue(p));
  });
  copy.querySelectorAll('canvas, [data-nocapture]').forEach((n) => n.remove());
  // font and colour the page hands down to the interface (set on body) would be lost in the picture
  const around = getComputedStyle(stage);
  for (const p of ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color']) copy.style.setProperty(p, around.getPropertyValue(p));
  // while the panel is open it hides parts of the interface: the picture shows the game as it is without it
  copy.classList.remove('nm-open');
  return copy;
}

const inlined = new Map<string, Promise<string>>();
function dataUrl(url: string) {
  let p = inlined.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => r.blob())
      .then((b) => new Promise<string>((done, fail) => {
        const f = new FileReader();
        f.onload = () => done(f.result as string);
        f.onerror = () => fail(f.error);
        f.readAsDataURL(b);
      }));
    inlined.set(url, p);
  }
  return p;
}

let sheet: Promise<string> | null = null;
/** the page's own styles with fonts folded in (an SVG picture cannot load anything from outside) */
function styles() {
  sheet ??= (async () => {
    const rules: string[] = [];
    for (const s of Array.from(document.styleSheets)) {
      let own: CSSRuleList;
      try {
        own = s.cssRules;
      } catch {
        continue; // a style sheet from elsewhere may not be read
      }
      for (const r of Array.from(own)) {
        const text = r.cssText;
        if (r instanceof CSSFontFaceRule && !/latin-?(ext)?-/.test(text)) continue;
        if (r instanceof CSSStyleRule && r.selectorText.startsWith('.nm-')) continue; // the panel is never in the picture
        // addresses in a style sheet count from where the sheet lies (a built game keeps it in assets/), not from the page
        rules.push(s.href ? text.replace(/url\("?((?!data:|#)[^")]+)"?\)/g, (_, to: string) => `url("${new URL(to, s.href!).href}")`) : text);
      }
    }
    let css = rules.join('\n');
    const urls = [...new Set([...css.matchAll(/url\("?((?!data:|#)[^")]+)"?\)/g)].map((m) => m[1]))];
    for (const u of urls) {
      const d = await dataUrl(u).catch(() => '');
      if (d) css = css.split(u).join(d);
    }
    return css;
  })();
  return sheet;
}

/** call once at rest so the first picture is quick */
export function warmMoment(stage: HTMLElement) {
  void styles();
  for (const img of Array.from(stage.querySelectorAll('image'))) {
    const href = img.getAttribute('href');
    if (href && !href.startsWith('data:')) void dataUrl(href).catch(() => {});
  }
}

async function drawInterface(ui: HTMLElement, w: number, h: number) {
  const css = await styles();
  for (const img of Array.from(ui.querySelectorAll('image'))) {
    const href = img.getAttribute('href');
    if (href && !href.startsWith('data:')) img.setAttribute('href', await dataUrl(href));
  }
  ui.setAttribute('style', `${ui.getAttribute('style') ?? ''};position:relative;width:${w}px;height:${h}px;background:transparent`);
  const body = new XMLSerializer().serializeToString(ui);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%">` +
    `<div xmlns="http://www.w3.org/1999/xhtml"><style><![CDATA[${css}\n*{animation:none!important;transition:none!important}]]></style>${body}</div>` +
    `</foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  return image;
}

async function develop(frame: HTMLCanvasElement, ui: HTMLElement, w: number, h: number): Promise<Blob> {
  const scale = Math.min(1, 1920 / frame.width);
  const out = document.createElement('canvas');
  out.width = Math.round(frame.width * scale);
  out.height = Math.round(frame.height * scale);
  const pen = out.getContext('2d')!;
  pen.drawImage(frame, 0, 0, out.width, out.height);
  try {
    pen.drawImage(await drawInterface(ui, w, h), 0, 0, out.width, out.height);
  } catch (e) {
    console.warn('screenshot without interface', e);
  }
  return new Promise((done, fail) => out.toBlob((b) => (b ? done(b) : fail(new Error('picture failed'))), 'image/jpeg', 0.9));
}
