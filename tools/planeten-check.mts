/** The planets of the start lobby without a browser or a graphics chip (what can be checked without seeing it):
 *  - the data: 15 planets, five original surfaces and ten loans, colours, ring and moons that make sense
 *  - the shaders: every program the scene uses goes through the Khronos reference compiler (when `glslangValidator` is installed), every uniform
 *    a program declares is given a value, the number of programs is what the compile list promises
 *  - the scene: it builds and frees everything in Node; at rest one planet is drawn, in flight two; counts of draw calls and triangles; the carousel
 *    spring flies the short way, settles, and a finger pulls and lets go; nothing turns into NaN; planet, ring and moons fit the free band of the stage
 *    from a short phone to a wide screen
 *  - the plug-in: with a stand-in for the renderer it runs its whole life on the real lobby: contexts built once, a small canvas, the picture
 *    rate (a quiet planet 30 times a second, a moving one every frame), arrows / swipe / tap / resize, nothing runs after the lobby closed, the context is
 *    given back after the grace time, fallbacks to the CSS planet (no WebGL, a program that does not run, a lost context)
 * How it looks is judged on the screen by the owner (docs/ansehen/planet-*.png are the preview pictures of tools/vorschau-planet.mts). */
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';
import { glslangAvailable, validate } from './glsl-pruefen.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const dom = installDom({ fine: false });
const { clock } = dom;

const { PLANETS } = await import('../src/ui/lobbydata.ts');
const { PlanetStage, reach, spotDir } = await import('../src/gfx/planets.ts');
const { KIND_ID, BODY_VS, SURFACE_FS, CLOUD_FS, HALO_VS, HALO_FS, RING_FS } = await import('../src/gfx/planetshaders.ts');
const { Lobby } = await import('../src/ui/lobby.ts');
const { mountSeite } = await import('../src/ui/lobbyseiten.ts');
const L3 = await import('../src/ui/lobby3d.ts');

const HEX = /^#[0-9a-f]{6}$/i;
const finite = (n: number) => Number.isFinite(n);

// ================================================================ the data
const kinds = PLANETS.map((p) => p.world.kind);
const originals = ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese'];
const surfaces = ['moos', 'eis', 'lava', 'kristall', 'gas'];
const loans = [
  ['ewigschein', 'Ewigschein', 'Ewiger Tag und ewige Nacht', 'eis'],
  ['eisvii', 'Eis-VII-Mond', 'Hochdruckeis unter ewiger Kruste', 'eis'],
  ['quasarnarbe', 'Quasarnarbe', 'Glühende Narbe im Sternenstaub', 'lava'],
  ['pulsartakt', 'Pulsartakt', 'Im Takt des Pulsars', 'kristall'],
  ['eisenregen', 'Eisenregen', 'Eisendampf und Metallsturm', 'lava'],
  ['glaswind', 'Glaswind', 'Seitenwind aus scharfen Splittern', 'gas'],
  ['methanmond', 'Methanmond', 'Methanseen und Regen aus Gas', 'moos'],
  ['diamantschauer', 'Diamantschauer', 'Diamanten tief im Inneren', 'kristall'],
  ['eisfontaenen', 'Eisfontänen', 'Geysire aus Wasserdampf und Eis', 'eis'],
  ['sturmzonen', 'Sturmzonen', 'Wandernde Stürme über Morgen und Abend', 'gas'],
] as const;
ok(PLANETS.length === 15 && originals.every((id, i) => PLANETS[i].id === id && PLANETS[i].nr === i + 1 && kinds[i] === surfaces[i])
  && kinds.every((k) => surfaces.includes(k) && Object.hasOwn(KIND_ID, k)) && loans.every(([, , , kind], i) => kinds[i + 5] === kind),
  `15 Planeten: 5 alte mit eigener Oberfläche (${kinds.slice(0, 5).join(', ')}), 10 neue mit geliehener Oberfläche (${kinds.slice(5).join(', ')})`);
for (const [i, [id, name, sub, kind]] of loans.entries()) {
  const p = PLANETS[i + 5];
  ok(p?.id === id && p.nr === i + 6 && p.name === name && p.sub === sub && p.world.kind === kind && p.open === false,
    `Planet ${i + 6}: ${id}, Name, Unterzeile, Oberfläche und Sperre`);
}
ok(PLANETS.every(({ look: l }) => [l.light, l.mid, l.dark, l.patch, l.crater, l.rim, l.spot, l.glow].every((c) => HEX.test(c))
  && (l.ring === null || HEX.test(l.ring))), 'CSS-Planet: alle Farben gültig');
ok(PLANETS.every(({ world: w }) => [w.airK, w.lean, w.roll, w.spin, w.yaw].every(finite) && w.airK > 0
  && (w.cloud === null || finite(w.cloud.speed)) && w.moons.every((m) => [m.phase, m.speed, m.tilt].every(finite))
  && (!(w.kind === 'moos' || w.kind === 'gas') || (w.spot && finite(w.spot.lon) && finite(w.spot.lat)))),
  'Lufthülle, Drehung, Wolken- und Mondbewegung gültig, Teich oder Sturm bei Moos und Gas');
ok(PLANETS.every((p) => p.world.tones.length === 6 && p.world.tones.every((c) => HEX.test(c)) && p.world.extra.length === 2 && p.world.extra.every((c) => HEX.test(c)) && HEX.test(p.world.air)), 'jeder Planet: sechs Farben, zwei Zusatzfarben, Farbe der Lufthülle');
for (const key of ['world', 'look'] as const) {
  const seeds = PLANETS.map((p) => p[key].seed);
  ok(seeds.every(finite) && new Set(seeds).size === PLANETS.length, `${key}: jeder Planet hat seine eigene Zufallszahl`);
}
ok(PLANETS.every((p) => p.world.ring === null || (p.world.ring.inner > 1.1 && p.world.ring.outer > p.world.ring.inner + 0.25 && HEX.test(p.world.ring.a) && HEX.test(p.world.ring.b))), 'Ringe: innen außerhalb der Kugel, Breite sichtbar, Farben gültig');
ok(PLANETS.every((p) => p.world.moons.every((m) => m.orbit > m.size + 1.05 && m.size > 0.05 && m.size < 0.45 && m.tones.length === 3 && m.tones.every((c) => HEX.test(c)))), 'Monde: Bahn weit genug von der Kugel, vernünftige Größe, drei Farben');
ok(PLANETS.every((p) => p.world.cloud === null || (p.world.cloud.cover > 0 && p.world.cloud.cover < 1 && p.world.cloud.alpha > 0 && p.world.cloud.alpha <= 1 && HEX.test(p.world.cloud.color))), 'Wolken: Anteil und Deckkraft zwischen 0 und 1');
const moos = PLANETS[0];
ok(moos.world.kind === 'moos' && !!moos.world.spot && moos.world.ring !== null && moos.world.moons.length >= 1 && moos.world.cloud !== null, 'Planet 1: Moosmond mit Teich, Ring, Mond und Wolken');
const g = (hex: string) => { const c = new THREE.Color(hex); return { r: c.r, g: c.g, b: c.b }; };
const mossy = [moos.world.tones[1], moos.world.tones[2]].map(g);
ok(mossy.every((c) => c.g > c.r && c.g > c.b), 'Moosmond: die Moosfarben sind grün (wie die heutige Gegend)');
const pond = g(moos.world.extra[0]);
ok(pond.g > 0.6 && pond.b > 0.6 && pond.r < 0.5, 'Moosmond: der Teich leuchtet türkis');
const front = spotDir(moos.world.spot!.lon, moos.world.spot!.lat);
ok(Math.abs(front.length() - 1) < 1e-6 && front.z > 0.9, 'Moosmond: der Teich liegt vorn (zum Spieler gedreht)');
ok(PLANETS.every((p) => p.world.kind !== 'gas' || (!!p.world.spot && p.world.ring !== null)), 'Gasriese: Sturm und Ring');

// ================================================================ the shaders
const stage = new PlanetStage(PLANETS);
const mats: THREE.ShaderMaterial[] = [];
stage.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (m && m.isShaderMaterial) mats.push(m); });
const key = (m: THREE.ShaderMaterial) => `${m.vertexShader.length}:${m.fragmentShader.length}:${JSON.stringify(m.defines)}:${m.vertexShader.slice(0, 40)}:${m.fragmentShader.slice(0, 40)}`;
const programs = new Map<string, THREE.ShaderMaterial>();
for (const m of mats) programs.set(key(m), m);
const kindsOnBodies = new Set(PLANETS.flatMap((p) => [p.world.kind, ...p.world.moons.map((m) => m.kind)]));
ok(programs.size === kindsOnBodies.size + 5, `${programs.size} Programme in der Szene: eine Oberfläche je Art (${[...kindsOnBodies].join(', ')}), Wolken, Halo, Ring, Miniaturen, Atmosphären-Saum`);
ok(mats.length > programs.size * 2, `${mats.length} Materialien teilen sich ${programs.size} Programme (jedes Programm wird nur einmal gebaut)`);

const declared = (src: string) => [...src.replace(/\/\/.*$/gm, '').matchAll(/^\s*uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?\w+\s+([^;]+);/gm)].flatMap((m) => m[1].split(',').map((n) => n.trim().replace(/\[.*$/, '')));
const missing: string[] = [], dead: string[] = [];
for (const m of programs.values()) {
  const names = new Set([...declared(m.vertexShader), ...declared(m.fragmentShader), ...declared(`${BODY_VS}`.includes('uLight') ? '' : '')]);
  // the shared light chunk is part of the fragment source, so its uniforms are found there as well
  const given = Object.keys(m.uniforms);
  for (const n of names) if (!(n in m.uniforms)) missing.push(`${m.name || key(m).slice(-20)}:${n}`);
  for (const n of given) if (!names.has(n)) dead.push(n);
}
ok(missing.length === 0, 'jedes deklarierte Uniform bekommt einen Wert' + (missing.length ? ` – fehlt: ${[...new Set(missing)].join(', ')}` : ''));
ok(dead.every((n) => n === 'uTime' || n === 'uLight'), 'kein Uniform ohne Gegenstück im Shader (außer der gemeinsamen Zeit und dem Licht)' + (dead.length ? ` – übrig: ${[...new Set(dead)].join(', ')}` : ''));
ok(mats.every((m) => m.uniforms.uTime === undefined || m.uniforms.uTime === stage.shared.uTime), 'alle Programme teilen dieselbe Uhr (ein Wert, ein Schreibvorgang je Bild)');
ok([BODY_VS, SURFACE_FS, CLOUD_FS, HALO_VS, HALO_FS, RING_FS].every((src) => {
  const code = src.replace(/\/\/.*$/gm, '');
  return (code.match(/\{/g) ?? []).length === (code.match(/\}/g) ?? []).length && (code.match(/\(/g) ?? []).length === (code.match(/\)/g) ?? []).length && /void main\(\)/.test(code);
}), 'alle Shader: Klammern gehen auf, jeder hat main()');
ok(!/\b(sample|patch|common|active|filter|input|output|packed|resource|subroutine|superp|inline|noinline|asm|class|union|enum|typedef|template|this|goto|volatile|external|interface|long|short|half|fixed|unsigned|namespace|using|cast)\b\s*[=;,(]/.test([SURFACE_FS, CLOUD_FS, RING_FS, HALO_FS].join('\n').replace(/\/\/.*$/gm, '').replace(/\buniform\b[^;]*;/g, '')), 'Shader: kein reserviertes GLSL-Wort als Name');

if (glslangAvailable()) {
  let all = 0;
  const failures: string[] = [];
  for (const m of programs.values()) {
    const name = m.defines && 'KIND' in m.defines ? `surface${m.defines.KIND}` : m.fragmentShader.includes('uCloud') ? 'cloud' : m.fragmentShader.includes('uGlow') ? 'halo' : 'ring';
    const r = validate(name, m.vertexShader, m.fragmentShader, (m.defines ?? {}) as Record<string, string | number | boolean>);
    all++;
    if (!r.ok) failures.push(`${name}: ${(r.vertex.ok ? r.fragment.log : r.vertex.log).split('\n').slice(0, 4).join(' | ')}`);
  }
  ok(failures.length === 0, `GLSL-Prüfer (Khronos glslangValidator): alle ${all} Programme übersetzen als WebGL-2-Shader` + (failures.length ? ` – ${failures.join(' // ')}` : ''));
} else {
  console.log('– GLSL-Prüfer (glslangValidator) nicht installiert: Shader-Übersetzung nicht geprüft');
}

// ================================================================ the scene
const VIEWS: [string, number, number][] = [
  ['kurzes Handy', 300, 176], ['Handy 375×750', 337, 250], ['Handy quer', 520, 190], ['Tablet', 700, 420], ['Schreibtisch', 1100, 540], ['sehr breit 2515×1283', 1900, 640],
];
const band = (w: number, h: number) => ({ w, h, x0: w * 0.15, x1: w * 0.85, y0: 6, y1: h - 40 });
const counts = PLANETS.map((_, i) => { stage.select(i, true); stage.update(0.016); return stage.count(); });
ok(counts.every((c) => c.calls >= 4 && c.calls <= 12), `im Ruhezustand ${Math.min(...counts.map((c) => c.calls))}–${Math.max(...counts.map((c) => c.calls))} Zeichenaufrufe je Planet (Kugel, Wolken, Halo, Ring, Monde)`);
ok(counts.every((c) => c.tris > 4000 && c.tris < 24000), `${Math.min(...counts.map((c) => c.tris))}–${Math.max(...counts.map((c) => c.tris))} Dreiecke je Planet im Ruhezustand`);
stage.select(0, true); stage.update(0.016);
const visible = () => stage.bodies.map((b) => b.root.visible);
ok(visible().filter(Boolean).length === 1 && visible()[0] && !stage.moving, 'im Ruhezustand wird nur der gewählte Planet gezeichnet, nichts bewegt sich');

// the flight: the short way, two planets at once, settles
const sim = (secs: number, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) stage.update(dt); };
stage.select(1);
sim(0.15);
ok(stage.moving && visible().filter(Boolean).length === 2 && visible()[0] && visible()[1], 'im Flug: der alte und der neue Planet sind zu sehen, sonst keiner');
const mid = stage.count();
ok(mid.calls <= 24, `im Flug höchstens ${mid.calls} Zeichenaufrufe (zwei Planeten)`);
const xs = [stage.bodies[0].root.position.x, stage.bodies[1].root.position.x];
ok(xs[0] < 0 && xs[1] > 0, 'die Planeten fliegen aneinander vorbei: der alte nach links, der neue kommt von rechts');
sim(2.5);
ok(!stage.moving && visible().filter(Boolean).length === 1 && visible()[1] && stage.index === 1, 'nach dem Flug steht der neue Planet still; der alte ist nicht mehr da');
ok(Math.abs(stage.offset) < 0.003, 'die Feder setzt auf dem Platz des neuen Planeten ab');
stage.select(0); sim(2.5);
const last = PLANETS.length - 1;
stage.select(last); sim(0.1);
ok(stage.index === last && stage.offset > 0 && stage.offset <= 1.0001, 'von Planet 1 zum letzten: der Flug geht den kurzen Weg rückwärts (einen Platz, kein Flug über alle Planeten)');
sim(2.5);
ok(stage.index === last && Math.abs(stage.offset) < 0.003, `Planet ${last + 1} steht (Karussell läuft rund)`);
stage.select(0); sim(2.5);
ok(stage.index === 0 && Math.abs(stage.offset) < 0.003, 'zurück bei Planet 1 (wieder über den Rand)');

// overshoot: the spring is a little bouncy but not wild
stage.select(0, true); stage.select(1);
let peak = 0;
for (let t = 0; t < 3; t += 1 / 60) { stage.update(1 / 60); peak = Math.max(peak, stage.offset); }
ok(peak > 0.002 && peak < 0.2, `die Feder schwingt leicht über (${peak.toFixed(3)} Plätze), aber nicht wild`);
ok(Math.abs(stage.offset) < 0.003, '… und beruhigt sich');

// a finger pulls and lets go
stage.select(0, true); stage.update(0.016);
stage.dragBy(-0.3, 0.1);
sim(0.2);
ok(stage.moving && stage.offset > 0.1 && stage.offset <= 0.5 + 1e-9, 'Finger zieht: das Karussell folgt (höchstens ein halber Platz)');
stage.dragBy(-5, 5);
ok(Math.abs(stage.offset) <= 0.5 + 1e-9, 'wildes Ziehen bleibt auf einen halben Platz begrenzt');
stage.endDrag(0);
sim(3);
ok(!stage.moving && Math.abs(stage.offset) < 0.003 && stage.index === 0, 'Finger los: der Planet federt zurück, nichts bleibt hängen');
stage.dragBy(0.1, 0);
stage.update(0.5);
ok(stage.moving, 'solange der Finger liegt, gilt der Planet als bewegt (volle Bildrate)');
stage.endDrag(0); sim(3);

// poke
stage.poke(); sim(0.05);
ok(stage.moving, 'Tippen: der Planet hüpft (bewegt sich kurz)');
sim(3);
ok(!stage.moving && Math.abs(stage.bodies[0].root.scale.x / stage.bodies[0].unit - 1) < 0.01, 'danach ist er wieder in Ruhe und so groß wie vorher');

// less motion
stage.calm = true;
stage.select(1); sim(2.5);
ok(!stage.moving && stage.index === 1, 'wenig Bewegung: der Flug klingt trotzdem sauber aus');
stage.calm = false;

// fuzz: random choices, drags and pokes for a minute of game time, nothing may turn into NaN
let seed = 12345;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
for (let step = 0; step < 3600; step++) {
  const r = rnd();
  if (r < 0.01) stage.select(Math.floor(rnd() * PLANETS.length), rnd() < 0.1);
  else if (r < 0.02) stage.dragBy((rnd() - 0.5) * 2, (rnd() - 0.5) * 2);
  else if (r < 0.03) stage.endDrag((rnd() - 0.5) * 6);
  else if (r < 0.04) stage.poke();
  else if (r < 0.045) stage.setView(band(120 + rnd() * 2000, 80 + rnd() * 700));
  stage.update(rnd() < 0.05 ? 0.2 : 1 / 60);
}
stage.endDrag(0); sim(4);
const allNums: number[] = [];
stage.scene.traverse((o) => { allNums.push(...o.position.toArray(), ...o.scale.toArray(), o.rotation.x, o.rotation.y, o.rotation.z); });
for (const b of stage.bodies) allNums.push(b.angle, b.cloudAngle, b.boost, b.lock, b.uniforms.uRadius.value, ...b.uniforms.uCenter.value.toArray(), ...b.uniforms.uRingN.value.toArray());
ok(allNums.every(finite), `nach einer Minute wildem Spielen (3600 Schritte) ist keine Zahl der Szene ungültig (${allNums.length} geprüft)`);
ok(!stage.moving && stage.bodies.filter((b) => b.root.visible).length === 1, '… und die Szene kommt zur Ruhe');
ok(stage.bodies.every((b) => b.boost < 0.05) , 'das Mitdrehen nach einem Flug klingt ab');

// the lock: locked planets are grey, the open one is in colour; the value moves softly
stage.setView(band(337, 250));
stage.select(0, true); sim(3);
ok(stage.bodies[0].lock < 0.001 && stage.bodies.slice(1).every((b) => b.lock > 0.999), 'gesperrt = Farbe weg (uLock 1), offen = volle Farbe (uLock 0)');
stage.bodies[1].def.open = true;
stage.update(1 / 60);
const soft = stage.bodies[1].lock;
sim(2);
ok(soft > 0.9 && soft < 1 && stage.bodies[1].lock < 0.01, 'ein Planet, der aufgeht, bekommt seine Farbe sanft zurück (kein Sprung)');
stage.bodies[1].def.open = false; sim(3);

// fit: planet, ring and moons stay inside the stage from a short phone up to a very wide screen
const lines: string[] = [];
let fits = true;
for (const [name, w, h] of VIEWS) {
  const v = band(w, h);
  stage.setView(v);
  for (let i = 0; i < PLANETS.length; i++) {
    stage.select(i, true);
    sim(1.2);
    const checkFit = () => {
      const b = stage.bodies[i];
      const pts: THREE.Vector3[] = [];
      const R = b.def.world.ring;
      if (R) for (let t = 0; t < 48; t++) pts.push(b.ring!.localToWorld(new THREE.Vector3(Math.cos((t / 48) * Math.PI * 2) * R.outer, Math.sin((t / 48) * Math.PI * 2) * R.outer, 0)));
      for (const m of b.moons) {
        const c = m.mesh.getWorldPosition(new THREE.Vector3());
        const rr = m.def.size * b.root.scale.x * 1.62;
        pts.push(c.clone().add(new THREE.Vector3(rr, 0, 0)), c.clone().add(new THREE.Vector3(-rr, 0, 0)), c.clone().add(new THREE.Vector3(0, rr, 0)), c.clone().add(new THREE.Vector3(0, -rr, 0)));
      }
      const c0 = b.root.getWorldPosition(new THREE.Vector3());
      const rx = b.root.scale.x * 1.62, ry = rx; // the ball and its glow, sideways and up/down
      pts.push(c0.clone().add(new THREE.Vector3(rx, 0, 0)), c0.clone().add(new THREE.Vector3(-rx, 0, 0)), c0.clone().add(new THREE.Vector3(0, ry, 0)), c0.clone().add(new THREE.Vector3(0, -ry, 0)));
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of pts) {
        const q = p.clone().project(stage.camera);
        const sx = ((q.x + 1) / 2) * w, sy = ((1 - q.y) / 2) * h;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      const inside = x0 >= -1 && x1 <= w + 1 && y0 >= -1 && y1 <= h + 1;
      const inBand = y0 >= v.y0 && y1 <= v.y1 && x0 >= v.x0 - w * 0.12 && x1 <= v.x1 + w * 0.12;
      if (!inside || !inBand) { fits = false; lines.push(`${name} ${w}×${h} Planet ${i + 1}: x ${x0.toFixed(0)}–${x1.toFixed(0)}, y ${y0.toFixed(0)}–${y1.toFixed(0)}`); }
    };
    checkFit();
    // Align both extremes of the bob with a double tap near the peak of the hop.
    const time = stage.shared.uTime.value;
    stage.poke(); stage.poke(); sim(0.1);
    for (const phase of [Math.PI / 2, 3 * Math.PI / 2]) {
      stage.shared.uTime.value = (phase + 8 * Math.PI - i * 1.7) / 0.8;
      for (const dy of [0, -1, 1]) {
        stage.dragBy(0, dy);
        stage.update(0);
        checkFit();
      }
    }
    stage.dragBy(0, 0);
    stage.endDrag(0);
    stage.shared.uTime.value = time;
    sim(3);
  }
}
ok(fits, `Passform: ${PLANETS.length} Planeten mit Leuchten, Ring und Monden bleiben auch beim Schweben und Hüpfen bei ${VIEWS.length} Bühnengrößen (${VIEWS.map((v) => `${v[1]}×${v[2]}`).join(', ')}) im Bild und im freien Streifen` + (lines.length ? ` – ${lines.slice(0, 6).join('; ')}` : ''));
stage.setView(band(337, 250));
ok(stage.pixelsPerRadius > 40 && stage.pixelsPerRadius < 130, `auf dem Handy ist ein Planetenradius ${stage.pixelsPerRadius.toFixed(0)} Pixel groß`);
stage.setView(band(10, 10));
stage.update(0.016);
ok(finite(stage.camera.position.z) && finite(stage.pixelsPerRadius), 'winzige Bühne (10×10): keine ungültigen Zahlen');
stage.setView(band(337, 250)); stage.select(0, true);

// reach: ring and moons make the planet wider
ok(PLANETS.every((p) => reach(p.world) >= 1.3) && reach(PLANETS.find((p) => p.world.ring && p.world.ring.outer > 2)!.world) > 2, 'Reichweite: ein Planet mit breitem Ring braucht mehr Platz');

// everything is given back
const geos = new Set<THREE.BufferGeometry>(), mts = new Set<THREE.Material>();
stage.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { geos.add(m.geometry); mts.add(m.material as THREE.Material); } });
const owned = stage.owned;
let freedG = 0, freedM = 0;
geos.forEach((x) => x.addEventListener('dispose', () => freedG++));
mts.forEach((x) => x.addEventListener('dispose', () => freedM++));
stage.dispose();
ok(freedG === geos.size && freedM === mts.size && owned.geometries === geos.size && owned.materials === mts.size, `dispose gibt alles zurück: ${freedG} Geometrien, ${freedM} Materialien (so viele, wie die Bühne besitzt)`);
ok(stage.scene.children.length === 0 && stage.bodies.length === 0, '… und die Szene ist leer');

// ================================================================ the shaders run (the software preview of tools/vorschau-planet.mts)
// Every planet is drawn small by the real shader code on the processor; what can be measured of the picture is checked: no number goes bad, the planet is
// there, Planet 1 is green, a locked planet is greyer than an open one, and no two planets look alike.
{
  const { drawScene } = await import('./vorschau-planet.mts');
  const SW = 120, SH = 86;
  const look = (index: number, open: boolean) => {
    const st = new PlanetStage(PLANETS);
    st.setView({ w: SW, h: SH, x0: SW * 0.15, x1: SW * 0.85, y0: 3, y1: SH - 12 });
    st.select(index, true);
    st.bodies[index].def.open = open;
    st.bodies[index].lock = open ? 0 : 1;
    for (let t = 0; t < 1.5; t += 1 / 30) st.update(1 / 30);
    const f = drawScene(st, SW, SH);
    st.dispose();
    let n = 0, r = 0, g = 0, b = 0, sat = 0, chroma = 0, bad = 0, hi = 0;
    for (let i = 0; i < SW * SH; i++) {
      const R = f.rgba[i * 4], G = f.rgba[i * 4 + 1], B = f.rgba[i * 4 + 2], A = f.rgba[i * 4 + 3];
      if (![R, G, B, A].every(Number.isFinite)) { bad++; continue; }
      hi = Math.max(hi, R, G, B);
      if (A < 0.99) continue;
      n++; r += R; g += G; b += B;
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      sat += mx > 0 ? (mx - mn) / mx : 0;
      chroma += mx - mn;
    }
    return { cover: n / (SW * SH), bad, hi, r: r / n, g: g / n, b: b / n, sat: sat / n, chroma: chroma / n, lum: (0.299 * r + 0.587 * g + 0.114 * b) / n };
  };
  const t0 = Date.now();
  const open = PLANETS.map((_, i) => look(i, true));
  const shut = PLANETS.map((_, i) => look(i, false));
  const names = PLANETS.map((p) => p.name);
  ok([...open, ...shut].every((l) => l.bad === 0 && l.hi <= 1.0001), `Shader laufen (Software-Vorschau, ${((Date.now() - t0) / 1000).toFixed(1)} s): in allen ${open.length + shut.length} Bildern (${PLANETS.length} Planeten, offen und gesperrt) keine ungültige Zahl, kein Wert über 1`);
  ok([...open, ...shut].every((l) => l.cover > 0.06 && l.cover < 0.5), `der Planet ist in jedem Bild da und füllt es nicht aus (${Math.round(Math.min(...open.map((l) => l.cover)) * 100)}–${Math.round(Math.max(...open.map((l) => l.cover)) * 100)} % der Fläche)`);
  ok(open[0].g > open[0].r + 0.05 && open[0].g > open[0].b + 0.05 && open[0].sat > 0.3, `Planet 1 ist moosgrün: mittlere Farbe (${[open[0].r, open[0].g, open[0].b].map((v) => v.toFixed(2)).join(', ')}), Sättigung ${open[0].sat.toFixed(2)}`);
  ok(open.every((l) => l.sat > 0.25 && l.lum > 0.12 && l.lum < 0.85), `offene Farben: jeder Planet bunt (Sättigung ${open.map((l) => l.sat.toFixed(2)).join(' / ')}) und weder schwarz noch weiß (Helligkeit ${open.map((l) => l.lum.toFixed(2)).join(' / ')})`);
  ok(shut.every((l, i) => l.chroma < open[i].chroma * 0.55), `gesperrte Planeten sind (fast) farblos: Buntheit ${shut.map((l) => l.chroma.toFixed(2)).join(' / ')} gegen ${open.map((l) => l.chroma.toFixed(2)).join(' / ')} offen`);
  ok(shut.every((l, i) => l.lum < open[i].lum * 1.02 && l.lum < 0.62), `… und nie heller als offen (${shut.map((l) => l.lum.toFixed(2)).join(' / ')})`);
  const dist = (a: typeof open[number], b: typeof open[number]) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
  const pairs = open.flatMap((a, i) => open.slice(i + 1).map((b, j) => ({ d: dist(a, b), n: `${names[i]}/${names[i + 1 + j]}` })));
  const closest = pairs.reduce((m, p) => (p.d < m.d ? p : m));
  ok(closest.d > 0.07, `kein Planet gleicht dem anderen (kleinster Farbabstand ${closest.d.toFixed(2)}: ${closest.n})`);
  const lava = open[PLANETS.findIndex((p) => p.world.kind === 'lava')], ice = open[PLANETS.findIndex((p) => p.world.kind === 'eis')];
  ok(lava.r > lava.b + 0.1 && ice.b > ice.r + 0.1, 'Lava ist warm (mehr Rot als Blau), Eis ist kalt (mehr Blau als Rot)');
}

// ================================================================ the plug-in on the real lobby
class FakeRenderer implements L3.StageRenderer {
  pixelRatio: number[] = []; sizes: [number, number, boolean | undefined][] = []; renders = 0; compiled = 0; disposed = 0; lost = 0; clear: unknown[] = [];
  info: { programs: { diagnostics?: { runnable: boolean } }[] } = { programs: [] };
  lastScene: THREE.Scene | null = null;
  setPixelRatio(r: number) { this.pixelRatio.push(r); }
  setSize(w: number, h: number, u?: boolean) { this.sizes.push([w, h, u]); }
  setClearColor(c: unknown, a?: number) { this.clear = [c, a]; }
  render(scene: THREE.Scene) { this.renders++; this.lastScene = scene; }
  async compileAsync(scene: THREE.Object3D) { this.compiled++; return scene; }
  dispose() { this.disposed++; }
  forceContextLoss() { this.lost++; }
}
const made: { canvas: FakeEl; renderer: FakeRenderer }[] = [];
let failRenderer = false;
let runnable = true;
L3.useStageEnv({
  canvas: () => new FakeEl('canvas') as unknown as HTMLCanvasElement,
  renderer: (canvas) => {
    if (failRenderer) throw new Error('WebGL: Context creation failed');
    const renderer = new FakeRenderer();
    if (!runnable) renderer.info.programs = [{ diagnostics: { runnable: false } }];
    made.push({ canvas: canvas as unknown as FakeEl, renderer });
    return renderer;
  },
});
const observers: { cb: () => void; target: FakeEl | null; off: boolean }[] = [];
(globalThis as Record<string, unknown>).ResizeObserver = class {
  rec: { cb: () => void; target: FakeEl | null; off: boolean };
  constructor(cb: () => void) { this.rec = { cb, target: null, off: false }; observers.push(this.rec); }
  observe(t: FakeEl) { this.rec.target = t; }
  disconnect() { this.rec.off = true; }
};
const warns: string[] = [];
const realWarn = console.warn;
console.warn = (...a: unknown[]) => { warns.push(a.map(String).join(' ')); };

const audio = { sfxOn: true, musicOn: false, play() {}, unlock() {}, setSfx() {}, setMusic() {} };
const fx = new Proxy({}, { get: () => () => {} });
const art = { hero: 'h.png', heroWith: () => 'h2.png', speciesWith: () => 's.png', species: { zwick: 'z', falter: 'f', panzer: 'p', spucker: 's', heiler: 'h' } };
const lobby = new Lobby({ audio: audio as never, fx: fx as never, art: art as never, hooks: { start() {}, gm() {}, settings() {}, help() {}, page() {} } });
lobby.plug(L3.planetPlug());
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nothing for ${sel}`); return e; };
/** a lobby on a phone-sized stage: the numbers layout would give */
const open = (quick = false, size: [number, number] = [337, 250]) => {
  const root = new FakeEl('div');
  root.className = 'overlay lobby';
  dom.body.appendChild(root);
  const stop = lobby.mount(root, quick);
  const stageEl = q(root, '[data-stage]');
  const place = (w: number, h: number) => {
    stageEl.box.cw = w; stageEl.box.ch = h;
    const arrows = stageEl.querySelectorAll('.lob-arrow');
    arrows[0].box.ol = 8; arrows[0].box.ow = 62;
    arrows[1].box.ol = w - 8 - 62; arrows[1].box.ow = 62;
    q(stageEl, '.lob-dots').box.ot = h - 34;
  };
  place(...size);
  return { root, stop, stageEl, place, canvas: () => stageEl.querySelector('canvas') };
};
const PARK = L3.PARK_MS;
/** lets every promise that is ready run (the build of the planets finishes in a few steps) */
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

// before anything: nothing is built
ok(L3.planetStats().alive === 0 && made.length === 0, 'vor der Lobby ist nichts gebaut, kein Grafikkontext offen');

// the boot builds and compiles everything behind the loading screen
const prepared = await L3.prepareLobbyPlanets();
ok(prepared && made.length === 1 && made[0].renderer.compiled === 1 && L3.planetStats().alive === 1 && L3.planetStats().parked, 'Start im Hintergrund: ein Kontext gebaut, alle Programme vorübersetzt (compileAsync), wartet geparkt');
ok(made[0].renderer.clear[1] === 0 && made[0].canvas.className.includes('lob-gl'), 'der Canvas hat durchsichtigen Hintergrund und die Klasse lob-gl');
ok(await L3.prepareLobbyPlanets() && made.length === 1, 'ein zweites Vorbauen baut nichts doppelt');
clock.tick(PARK - 500);
ok(L3.planetStats().alive === 1, 'der geparkte Kontext hält bis zum Ablauf der Wartezeit');

// the lobby opens: it takes the ready context at once
let a = open();
const R = made[0].renderer;
const stg = L3.activeStage()!;
ok(made.length === 1 && !!stg && L3.planetStats().parked === false && a.canvas() === made[0].canvas as unknown, 'Lobby öffnet: sie übernimmt den fertigen Kontext (kein zweiter), der Canvas liegt auf der Bühne');
ok(a.stageEl.firstChild === made[0].canvas as unknown && made[0].canvas.classList.contains('live') && a.stageEl.classList.contains('taken'), 'der Canvas liegt ganz unten auf der Bühne (unter Pfeilen und Plakette), der Platzhalter-Planet tritt zur Seite');
ok(R.sizes.length >= 1 && R.sizes[R.sizes.length - 1][0] === 337 && R.sizes[R.sizes.length - 1][1] === 250 && R.sizes[R.sizes.length - 1][2] === false, 'Größe: so groß wie die Bühne (337×250), ohne Stil zu setzen');
const px = R.pixelRatio[R.pixelRatio.length - 1];
ok(px <= L3.MAX_SCALE + 1e-9 && 337 * 250 * px * px <= L3.MAX_PIXELS, `Auflösung: ${px} Pixel je CSS-Pixel, ${Math.round(337 * 250 * px * px).toLocaleString('de-DE')} Pixel (höchstens ${L3.MAX_PIXELS.toLocaleString('de-DE')})`);
ok(R.renders >= 1, 'das erste Bild wird gleich beim Öffnen gezeichnet (kein leerer Moment)');
const bigRatio = L3.pictureScale(2000, 1000, 3), tiny = L3.pictureScale(100, 100, 1);
ok(bigRatio * bigRatio * 2000 * 1000 <= L3.MAX_PIXELS * 1.001 && bigRatio >= 0.5 && tiny === 1, 'große Bühne: die Auflösung sinkt, so dass das Pixelbudget gilt; kleine Bühne: 1:1');

// the picture rate
const r0 = R.renders;
clock.tick(1000);
const quiet = R.renders - r0;
ok(quiet >= 26 && quiet <= 36, `ruhiger Planet: ${quiet} Bilder in der Sekunde (rund 30, nicht 60)`);
tapArrow('next');
function tapArrow(which: 'next' | 'prev') { q(a.root, `[data-lob="${which}"]`).click(); }
ok(stg.index === 1 && stg.moving, 'Pfeil rechts: die Bühne fliegt zu Planet 2');
const r1 = R.renders;
clock.tick(500);
const flying = R.renders - r1;
ok(flying >= 26 && flying <= 36, `im Flug: ${flying} Bilder in einer halben Sekunde (jedes Bild: volle Rate)`);
clock.tick(4000);
ok(!stg.moving, 'nach dem Flug ist die Bühne in Ruhe');
const r2 = R.renders;
clock.tick(1000);
ok(R.renders - r2 >= 26 && R.renders - r2 <= 36, 'wieder ruhig: wieder rund 30 Bilder in der Sekunde');

// swipes on the planet
const cv = made[0].canvas;
const ev = (type: string, x: number, y: number, t: number, extra: Record<string, unknown> = {}) => cv.dispatchEvent(new FakeEvent(type, { pointerId: 7, clientX: x, clientY: y, button: 0, pointerType: 'touch', timeStamp: t, ...extra }));
const swipe = (dx: number, ms: number, steps = 4, dy = 0) => {
  ev('pointerdown', 200, 100, 1000);
  for (let i = 1; i <= steps; i++) ev('pointermove', 200 + (dx * i) / steps, 100 + (dy * i) / steps, 1000 + (ms * i) / steps);
  ev('pointerup', 200 + dx, 100 + dy, 1000 + ms);
};
ok(cv.captured.length === 0, 'noch kein Finger: nichts gefangen');
const was = stg.index;
swipe(-130, 260);
ok(cv.captured.length === 1 && stg.index === (was + 1) % PLANETS.length && lobby.planet.id === PLANETS[stg.index].id, 'Wischen nach links: nächster Planet (die Lobby und die Bühne zeigen denselben)');
clock.tick(3000);
swipe(130, 260);
ok(stg.index === was && lobby.planet.id === PLANETS[was].id, 'Wischen nach rechts: voriger Planet');
clock.tick(3000);
swipe(-20, 300);
ok(stg.index === was && lobby.planet.id === PLANETS[was].id, 'kurzes, langsames Ziehen wählt keinen anderen Planeten');
ok(stg.moving, '… der Planet federt aber zurück (noch in Bewegung)');
clock.tick(3000);
ok(!stg.moving && Math.abs(stg.offset) < 0.004, '… und steht danach genau auf seinem Platz');
swipe(-38, 70, 3);
ok(stg.index !== was, 'schnelles kurzes Wischen (Schnipsen) wählt den nächsten Planeten');
clock.tick(3000);
swipe(0, 40, 0);
ok(stg.index === (was + 1) % PLANETS.length && stg.moving, 'Tippen auf den Planeten: er hüpft, wählt aber nichts anderes');
clock.tick(3000);
const beforeJitter = stg.index;
swipe(-130, 260, 4, 18);
ok(stg.index === (beforeJitter + 1) % PLANETS.length, 'Wischen mit leichtem Zittern nach unten wählt auch den nächsten Planeten');
clock.tick(3000);
// a cancelled touch (the page scrolls) lets go without choosing
const mark = stg.index;
ev('pointerdown', 200, 100, 5000); ev('pointermove', 150, 100, 5050); ev('pointercancel', 150, 100, 5060);
clock.tick(3000);
ok(stg.index === mark && !stg.moving, 'abgebrochene Berührung (die Seite scrollt): kein Planetenwechsel, die Bühne beruhigt sich');
// a mouse: only the left button turns
const idx0 = stg.index;
cv.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 9, clientX: 200, clientY: 100, button: 2, pointerType: 'mouse', timeStamp: 6000 }));
cv.dispatchEvent(new FakeEvent('pointermove', { pointerId: 9, clientX: 60, clientY: 100, button: 2, pointerType: 'mouse', timeStamp: 6100 }));
cv.dispatchEvent(new FakeEvent('pointerup', { pointerId: 9, clientX: 60, clientY: 100, button: 2, pointerType: 'mouse', timeStamp: 6200 }));
ok(stg.index === idx0, 'Maus: nur die linke Taste dreht den Planeten');
tapArrow('prev'); clock.tick(3000);

// the dots and the keys also fly the stage
q(a.root, '[data-i="3"]').click();
ok(stg.index === 3 && lobby.planet.id === PLANETS[3].id, 'Punkt antippen: die Bühne fliegt zu Planet 4');
clock.tick(3000);
dom.press('ArrowLeft');
ok(stg.index === 2, 'Pfeiltaste: die Bühne folgt');
clock.tick(3000);
q(a.root, '[data-i="0"]').click(); clock.tick(3000);

// resize
const rs = observers.find((o) => o.target === a.stageEl && !o.off)!;
ok(!!rs, 'Größenbeobachter hängt an der Bühne');
const sizesBefore = R.sizes.length, rendersBefore = R.renders;
a.place(1100, 540);
rs.cb();
ok(R.sizes.length === sizesBefore + 1 && R.sizes[R.sizes.length - 1][0] === 1100 && R.sizes[R.sizes.length - 1][1] === 540 && R.renders > rendersBefore, 'Größe geändert: Canvas neu bemessen und sofort neu gezeichnet (kein leeres Bild)');
const pxBig = R.pixelRatio[R.pixelRatio.length - 1];
ok(1100 * 540 * pxBig * pxBig <= L3.MAX_PIXELS * 1.001, `große Bühne (1100×540): ${pxBig.toFixed(2)} Pixel je CSS-Pixel, Budget gehalten`);
rs.cb();
ok(R.sizes.length === sizesBefore + 1, 'gleiche Größe noch einmal gemeldet: nichts wird neu bemessen');
const camNear = stg.camera.position.z;
a.place(300, 176); rs.cb();
ok(stg.camera.position.z !== camNear && finite(stg.camera.position.z) && stg.pixelsPerRadius < 80, 'kleine Bühne: die Kamera passt sich an');
// a stage that is not laid out yet (0 × 0) is ignored
const s2 = R.sizes.length;
a.place(0, 0); rs.cb();
ok(R.sizes.length === s2, 'Bühne ohne Größe (0 × 0, noch nicht gestaltet): wird übergangen');
a.place(337, 250); rs.cb();

// closing the lobby: nothing runs any more
const lobbyStop = a.stop;
lobbyStop();
const stopped = R.renders;
clock.tick(1000);
ok(R.renders === stopped && L3.activeStage() === null && rs.off, 'Lobby zu: kein Bild mehr, Größenbeobachter abgehängt');
ok(cv.listenerCount('pointerdown') === 0 && cv.listenerCount('pointermove') === 0 && cv.listenerCount('pointerup') === 0 && cv.listenerCount('pointercancel') === 0, 'Lobby zu: keine Zeigerlauscher am Canvas');
ok(L3.planetStats().alive === 1 && L3.planetStats().parked && clock.pending === 1, 'der Kontext wartet geparkt, genau ein Zeitgeber (die Wartezeit) ist offen');
clock.tick(100);

// a preview page of the lobby (UMA-Dex) opens over the stopped lobby: the planet draws nothing and waits parked; "Zurück" comes back to the same context
{
  const pageRoot = new FakeEl('div'); pageRoot.className = 'overlay seite'; dom.body.appendChild(pageRoot);
  const stopPage = mountSeite(pageRoot, 'uma', { audio: audio as never, fx: fx as never, art: art as never, state: lobby.player, back() {} });
  clock.tick(1500);
  ok(R.renders === stopped && L3.planetStats().alive === 1 && L3.planetStats().parked && L3.activeStage() === null, 'Vorschau-Seite offen: der 3D-Planet zeichnet kein Bild und wartet geparkt');
  stopPage();
  clock.tick(100);
}

// back within the grace time: the same context, no rebuilding
clock.tick(PARK - 5000);
a = open(true);
ok(made.length === 1 && made[0].renderer.compiled === 1 && L3.planetStats().parked === false, 'Rückkehr innerhalb der Wartezeit (Hilfe, Werkstatt): derselbe Kontext, nichts neu gebaut');
ok(L3.activeStage() === stg && stg.index === PLANETS.findIndex((p) => p.id === lobby.planet.id), 'die Bühne zeigt den Planeten, auf dem die Lobby steht');
a.stop();
// after the grace time everything is given back
clock.tick(PARK + 50);
ok(L3.planetStats().alive === 0 && R.disposed === 1 && R.lost === 1 && clock.pending === 0, `nach ${PARK / 1000} Sekunden zu: Kontext abgegeben (dispose + forceContextLoss), kein Zeitgeber, kein Grafikkontext offen`);
ok(cv.parent === null && stg.bodies.length === 0, 'der Canvas ist aus der Seite, die Szene ist leer (Speicher frei)');

// a fresh lobby after that builds a new one (with a short wait while it compiles), and shows the stand-in meanwhile
a = open();
ok(made.length === 2 && !a.stageEl.classList.contains('taken') && L3.planetStats().alive === 1, 'nach der Abgabe: die nächste Lobby baut neu; solange gebaut wird, bleibt der CSS-Planet');
await flush();
ok(a.stageEl.classList.contains('taken') && made[1].canvas.classList.contains('live'), 'sobald alle Programme fertig sind, übernimmt der 3D-Planet');
ok(made[1].renderer.renders >= 1, 'und zeichnet gleich');
// the lobby closes while it was still waiting: nothing is shown late
a.stop(); clock.tick(PARK + 50);
ok(L3.planetStats().alive === 0, 'Lobby zu → nach der Wartezeit ist wieder nichts offen');
let b = open();
b.stop();
await flush();
ok(!b.stageEl.classList.contains('taken'), 'schließt die Lobby, bevor der Bau fertig ist, taucht der 3D-Planet nicht nachträglich auf');
clock.tick(PARK + 50);
ok(L3.planetStats().alive === 0 && clock.pending === 0, '… und der Kontext geht trotzdem zurück');

// a lost context while the lobby is open: the CSS planet comes back
b = open();
await flush();
const live = made[made.length - 1];
ok(b.stageEl.classList.contains('taken') && live.canvas.classList.contains('live'), '(Neuaufbau für den Verlusttest steht)');
live.canvas.dispatchEvent(new FakeEvent('webglcontextlost', { bubbles: false }));
ok(!b.stageEl.classList.contains('taken') && !live.canvas.classList.contains('live'), 'Kontext verloren (Handy gibt ihn ab): der CSS-Planet ist sofort wieder da');
b.stop(); clock.tick(PARK + 50);
ok(L3.planetStats().alive === 0, 'ein verlorener Kontext wird beim Schließen sofort freigegeben (kein Parken)');

// a context that was lost while it waited parked: the next lobby builds a fresh one and shows it
const afterLoss = made.length;
let e1 = open(); await flush(); e1.stop();
made[made.length - 1].canvas.dispatchEvent(new FakeEvent('webglcontextlost', { bubbles: false }));
const e2 = open();
await flush();
ok(made.length === afterLoss + 2 && e2.stageEl.classList.contains('taken') && made[made.length - 1].canvas.classList.contains('live'), 'Kontext ging verloren, während er geparkt wartete: die nächste Lobby baut einen frischen und zeigt ihn (kein leerer Platz)');
e2.stop(); clock.tick(PARK + 50);
ok(L3.planetStats().alive === 0, '… und auch der geht zurück');

// a program that does not run: the CSS planet stays
runnable = false;
const mBefore = made.length;
b = open();
await flush();
ok(made.length === mBefore + 1 && !b.stageEl.classList.contains('taken') && warns.some((w) => w.includes('did not compile')), 'ein Programm läuft nicht: der CSS-Planet bleibt, es gibt eine Warnung');
b.stop(); clock.tick(PARK + 50);
ok(L3.planetStats().alive === 0, '… und der Kontext wird abgegeben');
runnable = true;

// no WebGL at all
failRenderer = true;
const mBefore2 = made.length;
const c = open();
ok(made.length === mBefore2 && !c.stageEl.classList.contains('taken') && !c.canvas() && L3.planetStats().unavailable && L3.planetStats().alive === 0, 'kein WebGL: der CSS-Planet bleibt, kein Canvas, nichts angelegt');
ok(await L3.prepareLobbyPlanets() === false, 'kein WebGL: das Vorbauen meldet „nein“, ohne Fehler');
c.stop();
ok(clock.pending === 0, 'kein WebGL: nichts läuft im Hintergrund');
failRenderer = false;
L3.resetPlanets();

// reduced motion
(globalThis as Record<string, unknown>).matchMedia = () => ({ matches: true });
const d = open();
await flush();
ok(L3.activeStage()!.calm, 'wenig Bewegung gewünscht: die Bühne ist ruhig gestellt');
d.stop(); clock.tick(PARK + 50);

console.warn = realWarn;
ok(L3.planetStats().alive === 0 && clock.pending === 0 && dom.windowListeners('keydown') === 0, 'am Ende: kein Kontext, kein Zeitgeber, keine Tastenbelegung übrig');

console.log(bad ? `\n${bad} Prüfung(en) nicht bestanden` : '\nPlaneten: alles in Ordnung');
process.exit(bad ? 1 : 0);
