/** real input in the running loop: tap an enemy, double speed, music choice survives a reload, hidden tab stops */
export default async function ({ page, wait, js }) {
  await wait(500);
  await page.click('[data-go]');
  // the opening flight and the crash have to be over, otherwise a tap only skips them
  await page.waitForFunction('window.__ab.game.phase === "play"', null, { timeout: 30_000 });
  await wait(300);
  console.log('Musik ab Werk:', await js('window.__ab.game.audio.musicOn'), '· Geräusche ab Werk:', await js('window.__ab.game.audio.sfxOn'));
  const at = await js(`(() => {
    const g = window.__ab.game, h = (e) => g.rig.project(e.x, 0.6, e.z);
    const list = g.sim.enemies.filter((e) => e.alive).map((e) => ({ id: e.id, p: h(e) })).filter((e) => e.p[0] > 40 && e.p[0] < 280 && e.p[1] > 180 && e.p[1] < 540);
    return list[0] ?? null;
  })()`);
  if (at) {
    await page.mouse.click(at.p[0], at.p[1]);
    console.log('Antippen → Ziel', await js('window.__ab.game.sim.focus'), '(erwartet', at.id + ' oder Nachbar)');
  } else console.log('Antippen: kein Gegner frei im Bild');
  const rate = async () => { const a = await js('window.__ab.game.sim.time'); await wait(1500); return (await js('window.__ab.game.sim.time')) - a; };
  const one = await rate();
  await js(`(() => { const s = document.querySelector('[data-r="speed"]'); s.value = '2'; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const two = await rate();
  console.log('Spielzeit in 1,5 s:', one.toFixed(2), '→ bei 2×', two.toFixed(2));
  await js(`(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  console.log('verdeckter Tab, Spielzeit in 1,5 s:', (await rate()).toFixed(2));
  await js(`(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  await page.click('[data-a="settings"]');
  await wait(600);
  await page.click('.switch:has([data-s="music"])');
  await wait(300);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 60_000 });
  console.log('nach Neuladen Musik an:', await js('window.__ab.game.audio.musicOn'));
  await js('localStorage.clear()');
}
