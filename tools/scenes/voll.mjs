/** an honest run from the title to the end without cheats, then all menus, a restart and the desktop layout */
export default async function ({ page, play, shot, wait, js }) {
  await wait(800);
  await page.click('[data-go]');
  // the real loop for a moment, then by hand
  await wait(2500);
  console.log('Echtzeit-Phase nach 2,5 s:', await js('window.__ab.game.phase'), await js('document.getElementById("fps").textContent'));
  await js('window.__ab.manual(true)');
  let levelups = 0;
  for (let i = 0; i < 400; i++) {
    const phase = await js('window.__ab.game.phase');
    if (phase === 'over') break;
    if (phase === 'levelup') {
      await wait(850);
      await page.click(`.pick[data-i="${levelups % 3}"]`);
      levelups++;
      await wait(550);
    }
    await js('(() => { const g = window.__ab.game, s = g.sim; if (g.phase === "play") { const b = s.main; if (b.hp / b.max < 0.5) s.heal(); if (s.enemies.filter(e => e.aggro).length >= 4) s.split(); } })()');
    await js('(() => { for (let k = 0; k < 40; k++) { if (window.__ab.game.phase === "levelup" || window.__ab.game.phase === "over") break; window.__ab.frame(1 / 30, k % 20 === 19); } })()');
    if (i === 30) await shot('20-mitte');
    if (i === 55) await shot('21-spaeter');
  }
  console.log('Ende:', await js('JSON.stringify({ phase: window.__ab.game.phase, over: window.__ab.game.sim.over, zeit: Math.round(window.__ab.game.sim.time), level: window.__ab.game.sim.level, teile: [...window.__ab.game.sim.parts], artefakte: [...window.__ab.game.sim.artefacts], rest: window.__ab.game.sim.remaining })'), 'Level-ups', levelups);
  await play(3);
  await wait(1800);
  await shot('22-ende');
  await page.click('.overlay [data-x]');
  await play(4.5);
  await wait(400);
  console.log('Neustart:', await js('JSON.stringify({ phase: window.__ab.game.phase, level: window.__ab.game.sim.level, kills: window.__ab.game.sim.kills })'));
  await page.click('[data-a="pause"]');
  await wait(700);
  await shot('23-pause');
  console.log('angehalten:', await js('window.__ab.game.paused'));
  await page.click('[data-x="go"]');
  await wait(400);
  await page.click('[data-a="settings"]');
  await wait(700);
  await shot('24-einstellungen');
  await page.click('.overlay [data-x]');
  await wait(400);
  await page.setViewportSize({ width: 360, height: 640 });
  await wait(300);
  await js('window.dispatchEvent(new Event("resize"))');
  await play(1.5);
  await wait(300);
  await shot('26-kleines-handy');
}
