/** Gespräch 11 (Fassung 65): gemalte Miniaturen und Atmosphären-Saum der Planeten-Nahansicht (Node, ohne Browser). */
import * as THREE from 'three';
import { PlanetStage } from '../src/gfx/planets.ts';
import { makePlanetDetail } from '../src/gfx/planetdetail.ts';
import { PLANETS } from '../src/ui/lobbydata.ts';

let bad = 0, good = 0;
const ok = (c: boolean, m: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${m}`); };

// 1) Jeder Planet hat eine eigene, gültige Miniatur-Geometrie (endliche Werte, über der Oberfläche, nicht leer)
{
  const counts: number[] = [];
  let valid = true, above = true, normalsOk = true, glowOk = true;
  for (const p of PLANETS) {
    const w = p.world;
    const geo = makePlanetDetail(w);
    const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal'), col = geo.getAttribute('aColor'), glow = geo.getAttribute('aGlow');
    if (!pos || !nor || !col || !glow || pos.count < 300) { valid = false; continue; }
    counts.push(pos.count / 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (![x, y, z, nor.getX(i), nor.getY(i), nor.getZ(i), col.getX(i), col.getY(i), col.getZ(i), glow.getX(i)].every(Number.isFinite)) valid = false;
      const r = Math.hypot(x, y, z);
      if (r < 0.8 || r > 1.25) above = false;
      if (Math.abs(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) - 1) > 0.02) normalsOk = false;
      if (glow.getX(i) < 0 || glow.getX(i) > 1) glowOk = false;
    }
    geo.dispose();
  }
  ok(valid && counts.length === PLANETS.length, `alle ${PLANETS.length} Planeten haben gültige Miniatur-Geometrien (endliche Werte, Normale, Farbe)`);
  ok(above, 'alle Miniaturen bleiben dicht an der Kugel (Basis leicht eingesenkt, Spitzen bis 1,25 Radien)');
  ok(normalsOk, 'Normalen der Miniaturen sind normiert');
  ok(glowOk, 'Glut-Werte liegen zwischen 0 und 1');
  ok(new Set(counts.map((n) => Math.round(n))).size >= 5 && counts.every((n) => n > 1000 && n < 40000), `jede Planetenart hat eigenes, überschaubares Budget (${counts.map((n) => Math.round(n)).join(' / ')} Dreiecke)`);
}

// 2) Sichtbarkeit: Weitansicht ohne Miniaturen, Nahansicht blendet sie für den gewählten Planeten weich ein
{
  const st = new PlanetStage(PLANETS);
  st.select(0, true);
  st.setView({ w: 1920, h: 1080, x0: 0, x1: 1920, y0: 0, y1: 1080 });
  st.update(1 / 60);
  ok(st.bodies.every((b) => !b.detail.visible && !b.atmo.visible), 'Weitansicht: Miniaturen und Saum sind ausgeblendet');
  st.setGlobe(true, 0, 0); st.setGlobeBlend(0); st.setGlobeDiameter(1.35 * 1080);
  st.update(1 / 60);
  ok(st.bodies.every((b) => !b.detail.visible && !b.atmo.visible), 'Beginn der Kamerafahrt: noch keine Miniaturen sichtbar');
  st.setGlobeBlend(0.5); st.update(1 / 60);
  const d0 = st.bodies[0];
  ok(d0.detail.visible && d0.atmo.visible && Math.abs(d0.detailMat.uniforms.uBlend.value - 0.5) < 0.01 && st.bodies.slice(1).every((b) => !b.detail.visible), 'Halbzeit der Fahrt: Miniaturen des gewählten Planeten blenden weich ein, andere bleiben aus');
  st.setGlobeBlend(1); st.update(1 / 60);
  ok(d0.detail.visible && d0.atmo.visible && d0.detailMat.uniforms.uBlend.value === 1 && d0.atmoMat.uniforms.uBlend.value === 1, 'Nahansicht voll: Miniaturen und Atmosphären-Saum ganz sichtbar');
  // gesperrter Planet bleibt kalt/grau (Sperrwert geht an die Shader)
  d0.uniforms.uLock.value = 1;
  ok(d0.detailMat.uniforms.uLock === d0.uniforms.uLock && d0.atmoMat.uniforms.uLock === d0.uniforms.uLock, 'Sperrstatus (grau bei gesperrten Planeten) wirkt auch auf Miniaturen und Saum');
  // Rückfahrt: wieder ausblenden
  st.setGlobeBlend(0); st.update(1 / 60);
  ok(!d0.detail.visible && !d0.atmo.visible, 'Rückfahrt: Miniaturen und Saum verschwinden wieder');
  // andere Planeten zeigen ihre eigenen Miniaturen
  st.select(2, true); st.setGlobe(true, 0, 0); st.setGlobeBlend(1); st.update(1 / 60);
  ok(st.bodies[2].detail.visible && !st.bodies[0].detail.visible, 'Planetwechsel in der Nahansicht: nur der gewählte Planet zeigt seine Miniaturen');
  const geos = new Set<THREE.BufferGeometry>(), mts = new Set<THREE.Material>();
  st.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { geos.add(m.geometry); mts.add(m.material as THREE.Material); } });
  const owned = st.owned;
  let freedG = 0, freedM = 0;
  geos.forEach((x) => x.addEventListener('dispose', () => freedG++));
  mts.forEach((x) => x.addEventListener('dispose', () => freedM++));
  st.dispose();
  ok(st.scene.children.length === 0 && freedG === geos.size && freedM === mts.size && owned.geometries === geos.size && owned.materials === mts.size, `dispose gibt auch die Miniatur-Geometrien und -Materialien restlos zurück (${freedG} Geometrien, ${freedM} Materialien)`);
}

console.log(`\n${good} ✓  ${bad} ✗`);
process.exit(bad ? 1 : 0);
