/** the opening flight, the two sights and a loaded fight */
export default async function ({ page, play, until, shot, wait, js }) {
  await js('window.__ab.manual(true)');
  await wait(700);
  await js('window.__ab.game.hud.close(false); window.__ab.game.start()');
  await play(1.15);
  await shot('b1-raupe');
  await play(1.2);
  await shot('b2-teich');
  await play(4.0);
  await wait(600);
  await play(0.1);
  await shot('b3-start');
  await until('g.seen.has("pond") && g.cine && g.cine.t > 0.55', 60);
  await wait(700);
  await play(0.05);
  await shot('b4-teich-im-level');
  await until('g.phase === "levelup"', 60);
  await wait(900);
  await page.click('.pick[data-i="0"]');
  await wait(700);
  await until('g.phase === "play"', 12);
  await js(`(() => { const g = window.__ab.game; for (const p of ['schere','fluegel','sporen','fuehler']) g.sim.parts.set(p, 2); g.sim.level = 8; g.sim.main.max = g.sim.main.hp = 400; })()`);
  await until('g.sim.enemies.filter(e => e.alive && Math.hypot(e.x - g.sim.main.x, e.z - g.sim.main.z) < 2.6).length >= 2 && !g.cine', 60);
  await wait(1500);
  await play(0.35);
  await shot('b5-kampf');
  await play(0.45);
  await shot('b6-kampf');
  await play(0.7);
  await shot('b7-kampf');
  await js('window.__ab.game.seen.delete("worm"); window.__ab.game.sim.main.x = 2.5; window.__ab.game.sim.main.z = -3.5');
  await until('g.cine && g.cine.t > 0.8', 20);
  await wait(500);
  await play(0.05);
  await shot('b8-raupe-im-level');
}
