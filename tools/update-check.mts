/** No network: exercise the entry guard, Vite middleware and both reload buttons in Node. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import config from '../vite.config.ts';
import { hasUpdate, reloadUrl, startUpdates } from '../src/ui/updates.ts?notice';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const href = 'https://example.test/spiel/?a=1&a=2&name=Moos+Mond&v=7#karte';
assert.equal(reloadUrl(reloadUrl(href, 'alt'), 'neu'), href.replace('#', '&_uma=neu#'));
for (const id of ['a', '', ' ', null, undefined, 1, {}]) assert.equal(hasUpdate('a', id), false);
assert.equal(hasUpdate('a', 'b'), true);

const fresh = 'no-cache, no-store, must-revalidate';
const headers = read('public/_headers').split(/\n(?=\/)/);
for (const path of ['/', '/index.html', '/version.json', '/assets/*', '/audio/*']) {
  const expected = path === '/assets/*' ? 'public, max-age=31536000, immutable'
    : path === '/audio/*' ? 'public, max-age=86400' : fresh;
  assert.equal(headers.find(h => h.startsWith(path + '\n'))?.trim(), path + '\n  Cache-Control: ' + expected);
}

const plugin = config.plugins.find(p => p.name === 'uma-version');
let served;
const responseHeaders = new Map();
plugin.configureServer({ middlewares: { use(path, handler) {
  assert.equal(path, '/version.json');
  handler({}, {
    setHeader: (key, value) => responseHeaders.set(key, value),
    end: data => { served = JSON.parse(data); },
  });
} } });
assert.equal(responseHeaders.get('Cache-Control'), fresh);
assert.deepEqual(served, { id: JSON.parse(config.define.__BUILD_ID__), built: JSON.parse(config.define.__BUILD_TIME__) });
console.log('✓ Kennung, URL, Kopfzeilen und Entwicklungsserver');

function checkHtml(file: string) {
  const html = read(file);
  assert.ok(html.includes('http-equiv="Cache-Control" content="' + fresh + '"'));
  const script = html.match(/<script>([\s\S]*?)<\/script>/);
  const entry = html.match(/<script type="module"[^>]*src="([^"]+)"/);
  assert.ok(script && entry && script.index! < entry.index!, file);
  const target = { tagName: 'SCRIPT', type: 'module', src: entry[1] };
  const replacements: string[] = [], cleaned: string[] = [];
  function page(url: string) {
    const events = new Map();
    runInNewContext(script![1], {
      URL, location: { href: url, replace: value => replacements.push(value) },
      history: { replaceState: (_, __, value) => cleaned.push(value) },
      document: { querySelector: () => target },
      window: { addEventListener(type, listener, capture) {
        assert.equal(capture, true);
        events.set(type, listener);
      } },
    });
    return (type: string, el = target) => events.get(type)?.({ target: el });
  }
  page(href)('load');
  const fire = page(href);
  fire('error', { ...target, src: '/@vite/client' });
  fire('error', { tagName: 'IMG' });
  assert.deepEqual(replacements, []);
  fire('error');
  fire('error');
  assert.equal(replacements.length, 1);
  const retry = new URL(replacements[0]);
  assert.ok(retry.searchParams.get('_umaRetry'));
  retry.searchParams.delete('_umaRetry');
  assert.equal(retry.href, href);
  page(replacements[0])('error');
  assert.equal(replacements.length, 1);
  page(replacements[0])('load');
  assert.deepEqual(cleaned, [href]);
  console.log('✓ ' + file + ' – nur der Moduleintrag löst genau einen neuen Versuch aus');
  return entry[1];
}
checkHtml('index.html');
if (existsSync(new URL('../dist/', import.meta.url))) {
  const bundle = read('dist/' + checkHtml('dist/index.html'));
  const { id, built } = JSON.parse(read('dist/version.json'));
  assert.match(id, /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
  assert.ok(['"', "'", '`'].some(quote => bundle.includes(quote + id + quote)), 'Bau-Kennung im Startbündel');
  assert.equal(new Date(built).toISOString(), built);
  assert.ok(bundle.includes(built));
  assert.notEqual(id, served.id);
  console.log('✓ dist/version.json stimmt mit Startbündel und Stand überein');
} else console.log('Ohne dist – für den Bündelvergleich zuerst pnpm build ausführen.');

const { body, doc, clock } = installDom();
const host = body.appendChild(new FakeEl('main'));
const events = new FakeEl('window');
Object.assign(window, { addEventListener: events.addEventListener.bind(events) });
Object.assign(doc, { addEventListener: body.addEventListener.bind(body) });
const navigations: string[] = [];
Object.assign(window, { location: { href, replace: url => navigations.push(url) } });
const calls: { url: string; cache: string; signal: AbortSignal }[] = [];
let reply = 'a';
globalThis.fetch = async (url, opts) => {
  calls.push({ url, cache: opts.cache, signal: opts.signal });
  if (reply === 'offline') throw new Error('offline');
  if (reply === 'timeout') return new Promise((_, reject) => opts.signal.addEventListener('abort', reject));
  return { ok: true, json: async () => ({ id: reply }) };
};
const settle = () => new Promise<void>(resolve => setImmediate(resolve));
let resized = 0;
startUpdates(host, 'a', () => resized++);
await settle();
assert.equal(calls.length, 1);
assert.equal(body.querySelector('button'), null);
reply = 'offline';
events.dispatchEvent(new FakeEvent('focus'));
await settle();
assert.equal(calls.length, 2);
assert.equal(body.querySelector('button'), null);
reply = 'timeout';
events.dispatchEvent(new FakeEvent('pageshow'));
clock.tick(5000);
await settle();
assert.ok(calls[2].signal.aborted);
assert.equal(body.querySelector('button'), null);
reply = 'b';
doc.hidden = true;
body.dispatchEvent(new FakeEvent('visibilitychange'));
assert.equal(calls.length, 3);
doc.hidden = false;
body.dispatchEvent(new FakeEvent('visibilitychange'));
await settle();
assert.equal(calls.length, 4);
const button = body.querySelector('button')!;
assert.equal(button.textContent, 'Neue Fassung – jetzt laden');
assert.ok(host.classList.contains('update-ready') && !button.disabled);
clock.tick(20_000);
await settle();
assert.equal(calls.length, 5);
assert.ok(calls.every(c => c.url === './version.json' && c.cache === 'no-store'));
assert.equal(body.querySelectorAll('button').length, 1);
assert.equal(resized, 1);
function doubleTap(btn: FakeEl) {
  assert.deepEqual(navigations, []);
  btn.click();
  btn.click();
  assert.equal(navigations.length, 1);
  assert.ok(btn.disabled);
  assert.equal(btn.textContent, 'Lade neue Fassung …');
  const nonce = new URL(navigations[0]).searchParams.get('_uma');
  assert.ok(nonce);
  assert.equal(navigations.pop(), reloadUrl(href, nonce));
}
doubleTap(button);
console.log('✓ Start, Fokus, Rückkehr, Intervall, Offline, Zeitgrenze, Hinweis und Doppeltipp');

// Fresh module instance for a new page, with the real lobby click handler.
registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});
const { Lobby } = await import('../src/ui/lobby.ts');
const lobby = new Lobby({ audio: {}, art: { hero: 'h', species: {} }, fx: {}, hooks: {} });
const stop = lobby.mount(host, true);
const manual = host.querySelector('[data-lob="reload"]')!;
assert.equal(manual.textContent, 'Neu laden');
doubleTap(manual);
stop();
console.log('✓ Neu laden in der Lobby auch ohne Update-Erkennung');
