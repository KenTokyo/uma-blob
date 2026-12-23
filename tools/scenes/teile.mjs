/** Step 4: the 3D parts of the workshop's changes in the running game.
 * Every species wears six changes (set through the saved workshop state, then the page is loaded again), the workshop shows the pictures with
 * the parts, and a short fight shows the beetles in the game camera.
 *   node tools/shot.mjs docs/ansehen tools/scenes/teile.mjs 390 844 2        (needs the server: pnpm dev) */
const KEY = 'ab.aliens.v1';
const STATE = '{"v":1,"aliens":{"zwick":{"slots":{"kopf":"hoerner","koerper":"riese","hand":"scheren","ruecken":"stacheln","fuesse":"flink","spezial":"wut"}},"falter":{"slots":{"kopf":"augen","koerper":"leucht","hand":"gift","ruecken":"platten","fuesse":"sprung","spezial":"ruft"}},"panzer":{"slots":{"kopf":"helm","koerper":"dickhaut","hand":"saugnapf","ruecken":"fluegelchen","fuesse":"saugfuesse","spezial":"explosion"}},"spucker":{"slots":{"kopf":"hoerner","koerper":"glas","hand":"scheren","ruecken":"stacheln","fuesse":"sprung","spezial":"teilen"}},"heiler":{"slots":{"kopf":"augen","koerper":"riese","hand":"gift","ruecken":"platten","fuesse":"flink","spezial":"ruft"}}}}';

export default async function ({ page, play, until, shot, wait, js }) {
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, STATE]);
  // the workshop is the game master's: this device counts as unlocked for the scene
  await page.evaluate(() => localStorage.setItem('ab.gm.v1', '{"v":1,"open":true}'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 60_000 });
  await js('window.__ab.manual(true)');
  await play(0.5);
  await wait(1600);
  await play(0.1);
  // the workshop (through the game master's area): the picture of each species wears its parts
  await page.keyboard.press('Control+Shift+G');
  await wait(600);
  await page.click('[data-werk]');
  await wait(700);
  await shot('teile-01-werkstatt');
  await page.click('[data-more="falter"]');
  await wait(700);
  await shot('teile-02-werkstatt-falter');
  await page.click('[data-back]');
  await wait(300);
  await page.click('[data-x]');
  await wait(500);
  await page.click('.gm-back');
  await wait(700);
  // the fight
  await page.click('[data-go]');
  await play(1.5);
  await play(3);
  await wait(900);
  await play(0.1);
  await shot('teile-03-spiel');
  await until('g.sim.kills >= 1', 40);
  await shot('teile-04-kampf');
}
