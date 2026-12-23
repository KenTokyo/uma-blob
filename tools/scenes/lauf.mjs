/** one pass through fight, treasure, encore, abilities and the end */
export default async function ({ page, play, until, shot, wait, js }) {
  await js('window.__ab.manual(true)');
  await wait(1200);
  await js('window.__ab.game.hud.close(false); window.__ab.game.start(false)');
  await play(3.2);
  await wait(900);
  await play(0.1);
  await shot('03-spiel');
  await until('g.phase === "levelup"', 60);
  await wait(1500);
  await play(0.3);
  await shot('05-levelup');
  await page.click('.pick[data-i="0"]');
  await wait(600);
  await play(1.0);
  await wait(500);
  await play(0.15);
  await shot('06-zugabe');
  await until('g.phase === "play"', 8);
  // grow everything at once to see the loaded blob
  await js(`(() => { const g = window.__ab.game; for (const p of ['schere','fluegel','panzer','sporen','fuehler']) g.sim.parts.set(p, 2); g.sim.artefacts.add('sterne'); })()`);
  await until('g.sim.enemies.filter(e => e.alive && Math.hypot(e.x - g.sim.main.x, e.z - g.sim.main.z) < 3).length >= 2', 40);
  await wait(900);
  await play(0.5);
  await shot('07-alles');
  await js('window.__ab.game.sim.main.hp = 40; window.__ab.game.sim.heal()');
  await play(0.45);
  await shot('08-heilung');
  await js('window.__ab.game.sim.split()');
  await play(1.4);
  await shot('09-teilung');
}
