/**
 * Records a short clip of the running game, picture by picture, with the sounds the game played.
 *   node tools/clip.mjs <out.mp4>
 * Time is virtual: game, page timers and CSS animations all move one step per picture.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const lib = join(homedir(), 'Documents/React Projects/notetree-tanstack/scripts/pruefbrowser');
const { starte } = await import(pathToFileURL(join(lib, 'browser.mjs')).href);
const { sparsam } = await import(pathToFileURL(join(lib, 'sparsam.mjs')).href);

const FPS = 30;
const out = resolve(process.argv[2] ?? 'docs/ansehen/alienblob-level1.mp4');
const silent = out.replace(/\.mp4$/, '.stumm.mp4');
const wav = out.replace(/\.mp4$/, '.wav');
mkdirSync(dirname(out), { recursive: true });

const encoder = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p', '-c:v', 'h264_videotoolbox', '-b:v', '9M', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
const encoded = new Promise((done, fail) => encoder.on('close', (code) => (code ? fail(new Error(`ffmpeg ${code}`)) : done())));

const takt = sparsam();
const { browser } = await starte();
const errors = [];
const segments = [];
let frames = 0;
let log = [];
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.6, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  await page.goto(process.env.URL_GAME ?? 'http://127.0.0.1:5930/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 60_000 });
  await page.waitForTimeout(500);

  await page.evaluate(() => {
    window.__ab.manual(true);
    const queue = new Map();
    const born = new WeakMap();
    let now = 0, id = 1e7;
    window.setTimeout = (fn, ms = 0, ...args) => { queue.set(++id, { at: now + ms, fn, args }); return id; };
    window.clearTimeout = (i) => { queue.delete(i); };
    window.__step = (draw) => {
      const ms = 1000 / 30;
      now += ms;
      for (const [i, t] of [...queue].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now) { queue.delete(i); t.fn(...t.args); }
      window.__ab.frame(ms / 1000, draw);
      for (const a of document.getAnimations()) {
        if (!born.has(a)) born.set(a, now);
        a.pause();
        a.currentTime = now - born.get(a);
      }
    };
    /** plays on without recording; picks a mutation when asked and helps like a player would */
    window.__skip = (until, max = 90) => {
      const g = window.__ab.game;
      let waiting = 0;
      for (let i = 0; i < max * 30; i++) {
        if (new Function('g', `return ${until}`)(g)) return true;
        if (g.phase === 'levelup') {
          if (++waiting > 36) { const picks = document.querySelectorAll('.pick'); picks[g.sim.level % picks.length]?.click(); waiting = 0; }
        } else if (g.phase === 'play') {
          if (g.sim.main.hp / g.sim.main.max < 0.5) g.sim.heal();
        }
        window.__step(i % 15 === 0);
      }
      return false;
    };
    window.__ab.game.audio.log = [];
  });

  const js = (code) => page.evaluate(code);
  const click = (sel) => js(`document.querySelector('${sel}')?.click()`);
  const skip = async (until, max) => { if (!(await js(`window.__skip(${JSON.stringify(until)}, ${max ?? 90})`))) console.log('nicht erreicht:', until); };
  const film = async (name, seconds, at = {}) => {
    const from = await js('window.__ab.game.audio.clock');
    const n = Math.round(seconds * FPS);
    segments.push({ from, at: frames / FPS, len: n / FPS });
    for (let i = 0; i < n; i++) {
      if (at[i]) await at[i]();
      await js('window.__step(true)');
      const jpg = await page.screenshot({ type: 'jpeg', quality: 93 });
      if (!encoder.stdin.write(jpg)) await new Promise((r) => encoder.stdin.once('drain', r));
      frames++;
      await takt.nachBild();
    }
    console.log('gefilmt', name, (frames / FPS).toFixed(1), 's');
  };

  // title, the flight past caterpillar and pond, the crash
  for (let i = 0; i < 45; i++) await js('window.__step(false)');
  await film('Auftakt', 5.4, { 15: () => click('[data-go]') });
  // the pond shows itself
  await skip('g.cine && g.seen.has("pond")', 40);
  await film('Teich', 1.9);
  // the first treasure, the pick and the encore
  await skip('g.sim.pending > 0');
  await film('Level-up', 2.1);
  await film('Zugabe', 3.0, { 0: () => click('.pick[data-i="1"]') });
  // a grown blob, split into three
  await skip('g.phase === "play" && !g.cine && g.sim.parts.size >= 3 && g.sim.splitLeft <= 0 && g.sim.pending === 0 && g.sim.enemies.filter(e => e.alive && Math.hypot(e.x - g.sim.main.x, e.z - g.sim.main.z) < 4).length >= 2');
  await film('Kampf', 3.2, { 20: () => js('window.__ab.game.sim.split()') });
  // the caterpillar calls the last swarm
  await skip('g.sim.swarmed && g.cine', 150);
  await film('Raupe', 2.1);
  // the end
  await skip('g.phase === "over" && g.overT > 1.3', 180);
  await film('Ende', 2.3);
  log = await js('window.__ab.game.audio.log');
} finally {
  encoder.stdin.end();
  await browser.close();
}
await encoded;
if (errors.length) console.log('FEHLER:\n' + errors.join('\n'));

// the sound track: the game's own files at the times the game played them
const RATE = 44100;
const total = Math.ceil((frames / FPS) * RATE);
const mix = new Float32Array(total * 2);
const decoded = new Map();
const sound = (file) => {
  if (!decoded.has(file)) {
    const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', `public/audio/${file}.mp3`, '-f', 'f32le', '-ac', '2', '-ar', String(RATE), '-'], { maxBuffer: 1 << 28 });
    const copy = new Uint8Array(r.stdout);
    decoded.set(file, new Float32Array(copy.buffer, 0, Math.floor(copy.length / 4)));
  }
  return decoded.get(file);
};
let used = 0;
for (const s of segments) {
  const end = Math.min(total, Math.round((s.at + s.len) * RATE));
  for (const e of log) {
    if (e.t < s.from - 0.001 || e.t >= s.from + s.len) continue;
    const data = sound(e.file);
    const start = Math.round((s.at + e.t - s.from) * RATE);
    const n = data.length / 2;
    used++;
    for (let i = 0; start + i < end; i++) {
      const p = i * e.rate, k = Math.floor(p), f = p - k;
      if (k + 1 >= n) break;
      // a short fade at the cut
      const fade = Math.min(1, (end - start - i) / (RATE * 0.06));
      for (let c = 0; c < 2; c++) mix[(start + i) * 2 + c] += (data[k * 2 + c] * (1 - f) + data[(k + 1) * 2 + c] * f) * e.gain * 0.9 * fade;
    }
  }
}
let peak = 0;
for (const v of mix) peak = Math.max(peak, Math.abs(v));
const pcm = Buffer.alloc(44 + total * 4);
pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + total * 4, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22); pcm.writeUInt32LE(RATE, 24); pcm.writeUInt32LE(RATE * 4, 28);
pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(total * 4, 40);
const gain = peak > 0 ? Math.min(2, 0.84 / peak) : 1;
for (let i = 0; i < total * 2; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix[i] * gain)) * 32767), 44 + i * 2);
writeFileSync(wav, pcm);
spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest', out], { stdio: 'inherit' });
readFileSync(out);
rmSync(silent);
rmSync(wav);
console.log('fertig', out, (frames / FPS).toFixed(1), 's,', used, 'Klänge');
