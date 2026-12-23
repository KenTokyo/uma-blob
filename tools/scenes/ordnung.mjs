/** an honest hunt without cheats: shows the sights, and checks every picture that no news and no numbers lie on each other */
export default async function ({ page, shot, wait, js }) {
  await js('window.__ab.manual(true)');
  await wait(700);
  await js('window.__ab.game.hud.close(false); window.__ab.game.start()');
  await js(`window.__check = { pictures: 0, overlaps: 0, worst: '', maxNews: 0 };
    window.__look = () => {
      const g = window.__ab.game, c = window.__check;
      const seen = (e) => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.35; };
      const boxes = [...document.querySelectorAll('.num')].filter(seen).map((e) => [e.textContent, e.getBoundingClientRect()]);
      const news = [...document.querySelectorAll('.msg, .encore')];
      c.maxNews = Math.max(c.maxNews, news.length);
      for (const n of news) boxes.push(['Meldung', n.getBoundingClientRect()]);
      c.pictures++;
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i][1], b = boxes[j][1];
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 8 && h > 8) { c.overlaps++; c.worst = boxes[i][0] + ' / ' + boxes[j][0]; }
      }
    };`);
  const taken = new Set();
  let levelups = 0;
  for (let i = 0; i < 700; i++) {
    const s = await js(`(() => { const g = window.__ab.game; return { phase: g.phase, cine: g.cine ? g.cine.t : -1, pond: g.seen.has('pond'), worm: g.seen.has('worm'), swarm: g.sim.swarmed, near: g.sim.enemies.filter((e) => e.alive && Math.hypot(e.x - g.sim.main.x, e.z - g.sim.main.z) < 3).length, t: g.sim.time }; })()`);
    if (s.phase === 'over') break;
    if (s.phase === 'levelup') { await wait(850); await page.click(`.pick[data-i="${levelups++ % 3}"]`); await wait(550); }
    if (s.cine > 0.9) {
      const name = s.swarm ? 'o-schwarm' : s.worm && taken.has('o-teich') ? 'o-raupe' : 'o-teich';
      if (!taken.has(name)) { taken.add(name); await wait(700); await shot(name); }
    }
    if (!taken.has('o-kampf') && s.phase === 'play' && s.near >= 2 && s.t > 25 && s.cine < 0) { taken.add('o-kampf'); await wait(900); await shot('o-kampf'); }
    await js(`(() => { const g = window.__ab.game; if (g.phase === 'play' && !g.cine) { const b = g.sim.main; if (b.hp / b.max < 0.5) g.sim.heal(); if (g.sim.enemies.filter((e) => e.aggro).length >= 4) g.sim.split(); } for (let k = 0; k < 8; k++) { if (g.phase === 'levelup' || g.phase === 'over') break; window.__ab.frame(1 / 30, k === 7); window.__look(); } })()`);
  }
  console.log('Ordnung:', await js('JSON.stringify(window.__check)'));
  console.log('Ende:', await js('JSON.stringify({ over: window.__ab.game.sim.over, zeit: Math.round(window.__ab.game.sim.time), gesehen: [...window.__ab.game.seen] })'), 'Level-ups', levelups);
}
