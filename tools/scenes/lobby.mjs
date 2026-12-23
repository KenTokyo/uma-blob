/** The start lobby in the browser: build-up, the full lobby, the eight preview pages one after another (each opened, looked at, left by the button on top, the one
 * at the foot, Esc or a tap beside the page in turn), the planet choice (every planet in turn,
 * "Starten" on a locked one, a swipe on the planet, the dots), the hidden game master (the brand held, the code sheet, the area, the workshop in it
 * and back), the stamp of the build, and "Starten".
 * The game master's code is reset for the scene (localStorage `ab.gm.v1`), so the code sheet always shows.
 * The sizes the wish names:
 *   node tools/shot.mjs docs/ansehen tools/scenes/lobby.mjs 375 750 2        (phone, upright)
 *   node tools/shot.mjs docs/ansehen tools/scenes/lobby.mjs 1875 923 1       (desk)
 *   node tools/shot.mjs docs/ansehen tools/scenes/lobby.mjs 2515 1283 1      (wide screen)
 * (needs the server: pnpm dev; the pictures are named lobby-NN-… and overwrite each other per size, so give each size its own folder) */
export default async function ({ page, play, shot, wait, js }) {
  await js('window.__ab.manual(true)');
  await play(0.5);
  // the build-up: frames open, the terminal types, the tiles come one after another
  await wait(450);
  await shot('lobby-01-aufbau');
  await wait(2200);
  await shot('lobby-02-fertig');
  // does anything overlap or stick out? (the page may scroll on a short screen, but nothing may hang over the edge sideways)
  const wide = await js('document.querySelector(".lob-body").scrollWidth > document.querySelector(".lob-body").clientWidth + 1');
  console.log(wide ? 'FEHLER: Lobby ragt seitlich über den Rand' : 'Lobby: seitlich alles im Rand');
  const high = await js('(() => { const b = document.querySelector(".lob-body"); return b.scrollHeight - b.clientHeight; })()');
  console.log(high > 1 ? `Hinweis: Lobby ist ${high} px höher als der Bildschirm (sie scrollt)` : 'Lobby: passt in die Höhe');
  // the eight preview pages: open, look, report overflow and height, and go back in a different way each time
  const ids = ['blobs', 'uma', 'freunde', 'rangliste', 'erfolge', 'talente', 'punkteshop', 'skinshop'];
  const ways = [
    () => page.click('.pg-back'),
    async () => { await page.locator('.pg-down').scrollIntoViewIfNeeded(); await page.click('.pg-down'); },
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(4, 400),
  ];
  for (const [n, id] of ids.entries()) {
    const soon = await js(`document.querySelector('[data-tile="${id}"]').classList.contains('soon')`);
    if (soon) console.log(`FEHLER: Kachel ${id} trägt noch „bald“`);
    await page.click(`[data-tile="${id}"]`);
    await wait(1100);
    await shot(`lobby-03-seite-${id}`);
    const side = await js('document.querySelector(".pg-body").scrollWidth > document.querySelector(".pg-body").clientWidth + 1');
    const over = await js('(() => { const b = document.querySelector(".pg-body"); return b.scrollHeight - b.clientHeight; })()');
    console.log(`Seite ${id}: ${side ? 'FEHLER: ragt seitlich über den Rand' : 'seitlich im Rand'}, ${over > 1 ? `scrollt (${over} px höher als der Bildschirm)` : 'passt in die Höhe'}`);
    if (over > 1) { await js('document.querySelector(".pg-body").scrollTo(0, 99999)'); await wait(300); await shot(`lobby-03-seite-${id}-unten`); }
    await ways[n % ways.length]();
    await wait(900);
    const back = await js('!!document.querySelector(".overlay.lobby:not(.leave)") && !document.querySelector(".overlay.seite:not(.leave)")');
    console.log(back ? `Seite ${id}: zurück in der Lobby` : `FEHLER: Seite ${id}: der Weg zurück führt nicht in die Lobby`);
  }
  // the planet choice: the arrows fly the planets in one after another; a locked one shows its plaque and the button a padlock
  const planetNames = [];
  for (let i = 2; i <= 5; i++) {
    await page.click('[data-lob="next"]');
    await wait(1200);
    planetNames.push(await js('document.querySelector("[data-pname]").textContent'));
    await shot(`lobby-04-planet-${i}`);
    if (i === 2) {
      // "Starten" on a locked planet only answers with a hint in the terminal
      const locked = await js('document.querySelector("[data-go]").getAttribute("aria-disabled")');
      console.log(locked === 'true' ? 'Starten ist auf Planet 2 gesperrt' : 'FEHLER: Starten ist auf Planet 2 nicht gesperrt');
      await page.click('[data-go]');
      await wait(600);
      await shot('lobby-04-planet-2-start-gesperrt');
    }
  }
  console.log('Planeten: ' + planetNames.join(' | '));
  // is a 3D planet on the stage (a canvas), or did the CSS planet stay? (WebGL missing, a program that did not compile)
  const is3d = await js('!!document.querySelector(".lob-gl.live")');
  console.log(is3d ? 'Planet: 3D (eigene Zeichenfläche auf der Bühne)' : 'Hinweis: der CSS-Planet steht (kein 3D)');
  // a swipe on the planet flies on to the next one (planet 5 → planet 1), then the dots jump
  const box = await page.locator('.lob-gl').boundingBox().catch(() => null);
  if (box) {
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.45, { steps: 8 });
    await page.mouse.up();
    await wait(1200);
    await shot('lobby-04-wischen');
    console.log('nach dem Wischen: ' + await js('document.querySelector("[data-pname]").textContent'));
  }
  await page.click('[data-i="2"]');
  await wait(1200);
  await shot('lobby-04-punkt-3');
  await page.click('[data-i="0"]');
  await wait(1200);
  await shot('lobby-04-planet-1');
  console.log('Stand-Stempel: ' + await js('document.querySelector("[data-stamp]").textContent'));
  // the game master: hold the brand (the one in the header on a desk, the one at the foot on a phone), the ring fills, the code sheet, the area, the workshop
  await js('localStorage.removeItem("ab.gm.v1")');
  const holdSel = await js('getComputedStyle(document.querySelector(".lob-brand")).display === "none" ? ".lob-mark" : ".lob-brand"');
  await page.locator(holdSel).scrollIntoViewIfNeeded();
  const hb = await page.locator(holdSel).boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await wait(700);
  await shot('lobby-05-gm-halten');
  await wait(800);
  await page.mouse.up();
  await wait(600);
  await shot('lobby-05-gm-code');
  await page.fill('[data-code]', '1111');
  await page.click('[data-ok]');
  await wait(500);
  await shot('lobby-05-gm-falsch');
  await page.fill('[data-code]', '2580');
  await page.click('[data-ok]');
  await wait(900);
  await shot('lobby-05-gm-bereich');
  console.log(await js('document.querySelector(".gm-body").scrollWidth > document.querySelector(".gm-body").clientWidth + 1') ? 'FEHLER: Game-Master-Bereich ragt seitlich über den Rand' : 'Game-Master-Bereich: seitlich alles im Rand');
  await page.click('[data-gm="code"]');
  await wait(500);
  await shot('lobby-05-gm-code-aendern');
  await page.click('[data-werk]');
  await wait(900);
  await shot('lobby-05-werkstatt');
  await page.click('[data-x]');
  await wait(900);
  await page.click('.gm-back');
  await wait(900);
  await shot('lobby-06-zurueck');
  await js('localStorage.removeItem("ab.gm.v1")');
  // the help
  await page.click('[data-tile="hilfe"]');
  await wait(800);
  await shot('lobby-07-hilfe');
  await page.click('[data-x]');
  await wait(900);
  // the way out: "Starten"
  await page.click('[data-go]');
  await wait(250);
  await shot('lobby-08-starten');
  await play(1.5);
  await shot('lobby-09-landung');
}
