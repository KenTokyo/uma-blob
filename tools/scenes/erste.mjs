export default async function ({ page, play, until, shot, wait, js }) {
  await js('window.__ab.manual(true)');
  await play(0.5);
  await wait(1600);
  await play(0.1);
  await shot('01-titel');
  await page.click('[data-go]');
  await play(1.5);
  await shot('02-landung');
  await play(2.5);
  await wait(900);
  await play(0.1);
  await shot('03-spiel');
  await until('g.sim.kills >= 1', 40);
  await shot('04-kampf');
}
