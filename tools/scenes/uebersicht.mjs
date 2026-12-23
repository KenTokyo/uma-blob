/** pictures for the overview next to the template: fight, treasure, three blobs */
export default async function ({ page, play, until, shot, wait, js }) {
  await js('window.__ab.manual(true)');
  await wait(700);
  await js('window.__ab.game.hud.close(false); window.__ab.game.start()');
  await play(3.2);
  await until('g.phase === "levelup"', 60);
  await wait(1500);
  await play(1.2);
  await wait(300);
  await shot('u-schatz');
  await page.click('.pick[data-i="0"]');
  await wait(700);
  await play(1.6);
  await wait(600);
  await play(0.2);
  await shot('u-zugabe');
  await until('g.phase === "play"', 8);
  await js(`(() => { const g = window.__ab.game; for (const p of ['schere','fluegel','sporen','fuehler']) g.sim.parts.set(p, 2); g.sim.main.max = g.sim.main.hp = 170; })()`);
  await until('g.sim.enemies.filter(e => e.alive && Math.hypot(e.x - g.sim.main.x, e.z - g.sim.main.z) < 3.5).length >= 2 && !g.cine && g.phase === "play"', 40);
  await wait(900);
  await play(0.4);
  await shot('u-kampf');
  await js('window.__ab.game.sim.split()');
  await play(1.3);
  await shot('u-teilung');
}
