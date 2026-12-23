/**
 * Drives the game by hand in the shared test browser and takes pictures of its states.
 *   node tools/shot.mjs <out-folder> <scenario.mjs> [width height scale]
 * The scenario gets { page, play(seconds), until(js, maxSeconds), shot(name), js(expr) }.
 */
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const lib = join(homedir(), 'Documents/React Projects/notetree-tanstack/scripts/pruefbrowser/browser.mjs');
const { starte } = await import(pathToFileURL(lib).href);

const [out, scenario, w = '390', h = '844', scale = '2'] = process.argv.slice(2);
mkdirSync(resolve(out), { recursive: true });
const { default: run } = await import(pathToFileURL(resolve(scenario)).href);

const { browser, pc } = await starte({ kurz: process.env.PRUEFBROWSER_KURZ === '1' });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +scale, hasTouch: +w < 900 });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 600)); });
  await page.goto(process.env.URL_GAME ?? 'http://127.0.0.1:5930/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 60_000 }).catch(() => errors.push('never ready'));
  const js = (expr) => page.evaluate(expr);
  const api = {
    page, js, errors,
    /** advance the game by hand; only the last picture is drawn */
    play: (seconds, step = 1 / 30) => js(`(() => { const n = Math.max(1, Math.round(${seconds} / ${step})); for (let i = 0; i < n; i++) window.__ab.frame(${step}, i === n - 1); })()`),
    until: (expr, max = 60) => js(`(() => { for (let i = 0; i < ${max} * 30; i++) { const g = window.__ab.game; if (${expr}) { window.__ab.frame(1 / 30, true); return true; } window.__ab.frame(1 / 30, false); } return false; })()`),
    wait: (ms) => page.waitForTimeout(ms),
    shot: async (name) => { await page.screenshot({ path: join(resolve(out), `${name}.png`) }); console.log('shot', name); },
  };
  await run(api);
} finally {
  await browser.close();
  console.log(pc ? 'auf dem Zweit-PC' : 'auf dem Mac');
  if (errors.length) console.log('FEHLER:\n' + [...new Set(errors)].slice(0, 20).join('\n'));
}
