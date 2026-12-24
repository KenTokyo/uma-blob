/** Die Urzeit-Schicht (Gespräch 6, src/world/urzeit/) without a browser:
 *  - every planet (and an unknown one = Moosmond's style) builds its layer on the factory level: the plants in at most 8 draw calls and under
 *    ~110 000 triangles, the whole layer with the prints of abdruecke.ts in at most 12 and 150 000, every material is the lit one, the same planet strews the same every time, at most 16 standing lights;
 *  - on the near edge between the eye and the blob nothing stands high, in the field nothing stands higher than about a metre;
 *  - `dichte` 0 turns the plants off;
 *  - a big map (48 × 60) stays in the budget too (the strewing is capped there);
 *  - the world (src/world/world.ts) hangs the layer in, puts its lights behind the others and frees it with the rest.
 *   node tools/urzeit-check.mts */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

const THREE = await import('three');
const L = await import('../src/game/layout.ts');
const K = await import('../src/game/karte.ts');
const { spieleKarte } = await import('../src/game/kartenspiel.ts');
const { urzeitSchicht } = await import('../src/world/urzeit/index.ts');
const P = await import('../src/world/urzeit/pflanzen.ts');
const { World } = await import('../src/world/world.ts');
const { Pond } = await import('../src/world/pond.ts');
const { Caterpillar } = await import('../src/world/caterpillar.ts');

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; return cond; };

/** draw calls, triangles, a fingerprint, the highest corner above the ground in the field and on the near edge */
function measure(g: THREE.Group) {
  let allCalls = 0, allTris = 0, calls = 0, tris = 0, n = 0, sx = 0, sy = 0, sz = 0, sc = 0, field = 0, near = 0, lit = true;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry, t = (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
    allCalls++; allTris += t;
    // the plants (src/world/urzeit/pflanzen.ts); the prints of abdruecke.ts only count for the whole layer
    if (!m.name.startsWith('urzeit-')) return;
    calls++; tris += t;
    if (!(m.material as THREE.ShaderMaterial).uniforms?.uSway) lit = false;
    const p = geo.getAttribute('position'), c = geo.getAttribute('color');
    n += p.count;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      sx += x * (i % 7 + 1); sy += y; sz += z * (i % 5 + 1); sc += c.getX(i) + c.getY(i) * 2 + c.getZ(i) * 3;
      const h = y - L.groundHeight(x, z);
      if (Math.abs(x) < L.HALF_X - 0.3 && Math.abs(z) < L.HALF_Z - 0.3) field = Math.max(field, h);
      else if (z > L.HALF_Z + 0.3 && Math.abs(x) < L.HALF_X) near = Math.max(near, h);
    }
  });
  return { allCalls, allTris: Math.round(allTris), calls, tris: Math.round(tris), print: `${n} ${sx.toFixed(3)} ${sy.toFixed(3)} ${sz.toFixed(3)} ${sc.toFixed(3)}`, field, near, lit };
}
const free = (g: THREE.Group) => g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });

// ================================================================ the factory level, every planet
spieleKarte(null);
const planets = [...Object.keys(P.URZEIT_STILE), 'unbekannt'];
for (const id of planets) {
  const t0 = performance.now();
  const a = urzeitSchicht(id);
  const ms = performance.now() - t0;
  const m = measure(a.group);
  const b = urzeitSchicht(id);
  const m2 = measure(b.group);
  console.log(`  ${id}: Pflanzen ${m.calls} Zeichenaufrufe, ${m.tris} Dreiecke (ganze Schicht mit Abdrücken ${m.allCalls} / ${m.allTris}), ${a.glows.length} Lichter, höchstens ${m.field.toFixed(2)} m im Feld, ${m.near.toFixed(2)} m an der nahen Kante (${ms.toFixed(0)} ms)`);
  ok(m.calls <= 8 && m.tris <= 110_000, `${id}: Pflanzen im Rahmen (≤ 8 Zeichenaufrufe, ≤ 110 000 Dreiecke)`);
  ok(m.allCalls <= 12 && m.allTris <= 150_000, `${id}: ganze Schicht im Rahmen (≤ 12 Zeichenaufrufe, ≤ 150 000 Dreiecke)`);
  ok(m.lit, `${id}: Pflanzen im beleuchteten Material (Farben, Glanz, Glühen, Wiegen)`);
  ok(m.print === m2.print && a.glows.length === b.glows.length, `${id}: gleiche Streuung bei jedem Bau`);
  ok(a.glows.length <= 16, `${id}: höchstens 16 Lichter`);
  ok(m.near < 0.8, `${id}: an der nahen Kante nichts Hohes (${m.near.toFixed(2)} m)`);
  ok(m.field < 1.15, `${id}: im Feld nur Niedriges (${m.field.toFixed(2)} m)`);
  free(a.group); free(b.group);
}
{
  const glut = urzeitSchicht('glutklumpen'), moos = urzeitSchicht('moosmond');
  ok(glut.glows.length > 0 && moos.glows.length === 0, `Glutklumpen hat glühende Zapfen mit Licht (${glut.glows.length}), Moosmond keine`);
  ok(measure(glut.group).print !== measure(moos.group).print, 'Glutklumpen sieht anders aus als Moosmond');
  free(glut.group); free(moos.group);
  const saved = P.URZEIT_STILE.sturmriese.dichte;
  (P.URZEIT_STILE.sturmriese as { dichte: number }).dichte = 0;
  const off = urzeitSchicht('sturmriese');
  ok(measure(off.group).calls === 0 && off.glows.length === 0, 'Dichte 0: keine Pflanzen');
  (P.URZEIT_STILE.sturmriese as { dichte: number }).dichte = saved;
  free(off.group);
}

// ================================================================ a big map
{
  const gross = K.leereKarte(48, 60);
  for (let cz = 2; cz < 58; cz += 3) for (let cx = 1; cx < 24; cx += 3) K.malen(gross, cx, cz, 'wasser', 3);
  for (let cz = 30; cz < 58; cz += 3) for (let cx = 30; cx < 47; cx += 3) K.malen(gross, cx, cz, (['sand', 'fels', 'eis', 'moor', 'gift'] as const)[(cx + cz) % 5], 3);
  spieleKarte(gross);
  const a = urzeitSchicht('moosmond');
  const m = measure(a.group);
  console.log(`  große Karte: Pflanzen ${m.calls} Zeichenaufrufe, ${m.tris} Dreiecke (ganze Schicht ${m.allCalls} / ${m.allTris})`);
  ok(m.calls <= 4 && m.tris <= 200_000, 'große Karte: Pflanzen weiter in vier Vierteln, Dreiecke gedeckelt (≤ 200 000)');
  free(a.group);
  spieleKarte(null);
}

// ================================================================ in the world
{
  const pond = new Pond(), caterpillar = new Caterpillar();
  const w = new World(null, new THREE.Texture(), new THREE.Vector4(), new THREE.Texture(), new THREE.Vector4(), pond, caterpillar);
  for (const id of ['moosmond', 'glutklumpen']) {
    w.setPlanet(id);
    const u = w.group.children.find((o) => o.name === 'urzeit');
    ok(!!u && u.children.length > 0, `${id}: die Welt hängt die Schicht ein`);
    const glows = (w as unknown as { glowList: unknown[] }).glowList.length;
    // the world asks with its theme's id (a planet without its own theme yet plays in Moosmond's – and so in Moosmond's prehistoric style)
    const own = urzeitSchicht(w.thema.id);
    const props = w.thema.gegenstaende();
    ok(glows === props.glows.length + own.glows.length, `${id}: ihre Lichter hinten an den anderen (${own.glows.length} von ${glows})`);
    free(own.group); free(props.group);
  }
  const meshes: THREE.Mesh[] = [];
  w.group.children.find((o) => o.name === 'urzeit')!.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  let freed = 0;
  for (const m of meshes) { m.geometry.addEventListener('dispose', () => { freed++; }); (m.material as THREE.Material).addEventListener('dispose', () => { freed++; }); }
  w.dispose();
  const mats = new Set(meshes.map((m) => m.material)).size;
  ok(freed >= meshes.length + mats && meshes.length > 0, `dispose(): die Schicht wird mit freigegeben (${meshes.length} Netze, ${mats} Material)`);
}

console.log(bad ? `\n${bad} Prüfung(en) rot` : '\nalles grün');
process.exit(bad ? 1 : 0);
