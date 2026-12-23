/** counts broken (not-a-number) pixels in the rendered scene while every body part fights */
export default async function ({ js, wait, play }) {
  await js('window.__ab.manual(true)');
  await wait(500);
  await js('window.__ab.game.hud.close(false); window.__ab.game.start(false)');
  await play(3.2);
  await js(`(() => { const g = window.__ab.game; for (const p of ['schere','fluegel','panzer','sporen','fuehler']) g.sim.parts.set(p, 2); g.sim.artefacts.add('sterne'); g.sim.main.max = g.sim.main.hp = 5000; })()`);
  const result = await js(`(() => {
    const g = window.__ab.game, r = g.screen.renderer, t = g.screen.main;
    const buf = new Uint16Array(t.width * t.height * 4);
    let frames = 0, bad = 0, worst = 0;
    const end = performance.now() + 25000;
    for (let i = 0; i < 900 && performance.now() < end; i++) {
      if (g.phase === 'levelup') { g.sim.pending = 0; g.hud.close(false); g.phase = 'play'; }
      if (i === 60 || i === 450) g.sim.split();
      const look = i % 3 === 0;
      window.__ab.frame(1 / 30, look);
      if (!look) continue;
      r.readRenderTargetPixels(t, 0, 0, t.width, t.height, buf);
      let n = 0;
      for (let k = 0; k < buf.length; k++) { const v = buf[k]; if ((v & 0x7c00) === 0x7c00) n++; }
      frames++;
      if (n) bad++;
      worst = Math.max(worst, n);
    }
    return { frames, bad, worst, size: t.width + 'x' + t.height };
  })()`);
  console.log('NaN-Prüfung:', JSON.stringify(result));
}
