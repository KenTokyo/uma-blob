/** encore of wings and shell, command menu, swarm, meteor, results */
export default async function ({ page, play, until, shot, wait, js }) {
  await js('window.__ab.manual(true)');
  await wait(600);
  await js('window.__ab.game.hud.close(false); window.__ab.game.start(false)');
  await play(3.2);
  await until('g.phase === "levelup"', 60);
  await wait(1000);
  await page.click('.pick[data-i="1"]');
  await wait(600);
  await play(0.9);
  await wait(500);
  await play(0.2);
  await shot('10-zugabe-fluegel');
  await until('g.phase === "play"', 8);
  await js(`(() => { const g = window.__ab.game; for (const p of ['schere','panzer','sporen','fuehler']) g.sim.parts.set(p, 2); })()`);
  await play(1.2);
  await js('window.__ab.game.sim.main.hp = 60; window.__ab.game.sim.heal()');
  await play(0.4);
  await shot('11-heilung');
  await js(`(() => { const g = window.__ab.game, b = g.sim.main, m = g.sim.meteors[0]; b.x = m.x - 1.7; b.z = m.z + 0.6; for (const e of g.sim.enemies) if (Math.hypot(e.x - b.x, e.z - b.z) < 6) { e.x += 12; e.aggro = false; } })()`);
  await until('g.sim.meteors[0].burst', 20);
  await play(0.35);
  await shot('12-meteor');
  await play(1.4);
  await wait(500);
  await play(0.05);
  await shot('13-artefakt');
  await js(`(() => { const g = window.__ab.game; g.sim.enemies.splice(0, g.sim.enemies.length - 4); const b = g.sim.main; b.x = -1; b.z = -9; })()`);
  await until('g.sim.swarmed && g.sim.enemies.length >= 8', 30);
  await play(1.0);
  await wait(600);
  await play(0.05);
  await shot('14-schwarm');
  while (await js('window.__ab.game.phase !== "play"')) {
    if (await js('window.__ab.game.phase === "levelup"')) { await wait(900); await page.click('.pick[data-i="0"]'); await wait(600); }
    await play(1);
  }
  await js('window.__ab.game.sim.level = 8');
  await page.click('[data-a="order"]');
  await wait(700);
  await shot('15-befehl');
  await page.click('[data-c="heiler"]');
  await wait(300);
  await js(`(() => { const g = window.__ab.game; g.sim.level = 8; for (const e of g.sim.enemies) e.hp = 1; })()`);
  await until('g.phase === "over"', 40);
  await play(2.6);
  await wait(2200);
  await play(0.05);
  await shot('16-sieg');
}
