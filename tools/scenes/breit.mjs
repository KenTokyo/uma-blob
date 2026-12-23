export default async function ({ page, play, until, shot, wait, js }) {
  await js('window.__ab.manual(true)');
  await wait(900);
  await js('window.__ab.game.hud.close(false); window.__ab.game.start(false)');
  await play(3.2);
  await until('g.phase === "levelup"', 60);
  await wait(1500);
  await play(1.2);
  await shot('30-breit-levelup');
  await page.click('.pick[data-i="0"]');
  await wait(600);
  await play(4.2);
  await js(`(() => { const g = window.__ab.game; for (const p of ['schere','fluegel','sporen','fuehler']) g.sim.parts.set(p, 2); })()`);
  await play(3);
  await wait(600);
  await play(0.1);
  await shot('31-breit-spiel');
  await page.click('[data-a="pause"]');
  await wait(700);
  await shot('32-breit-pause');
}
