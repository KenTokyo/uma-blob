/** draw calls, triangles and processor time per picture in a full fight */
export default async function ({ js, wait }) {
  await js('window.__ab.manual(true)');
  await wait(500);
  const result = await js(`(() => {
    const g = window.__ab.game, r = g.screen.renderer;
    g.hud.close(false); g.start(false);
    for (let i = 0; i < 96; i++) window.__ab.frame(1 / 30, false);
    for (const p of ['schere','fluegel','panzer','sporen','fuehler']) g.sim.parts.set(p, 2);
    g.sim.level = 8; g.sim.main.max = g.sim.main.hp = 1e6;
    for (let i = 0; i < 240; i++) window.__ab.frame(1 / 30, false);
    r.info.autoReset = false;
    let calls = 0, tris = 0, n = 0, cpu = 0;
    for (let i = 0; i < 60; i++) {
      r.info.reset();
      const t = performance.now();
      window.__ab.frame(1 / 60, true);
      cpu += performance.now() - t;
      calls = Math.max(calls, r.info.render.calls); tris = Math.max(tris, r.info.render.triangles); n++;
    }
    r.info.autoReset = true;
    return { zeichenaufrufe: calls, dreiecke: tris, prozessor_ms_je_bild: +(cpu / n).toFixed(2), programme: r.info.programs.length };
  })()`);
  console.log('Kosten je Bild:', JSON.stringify(result));
}
