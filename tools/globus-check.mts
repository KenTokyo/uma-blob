/** Gespräch 11 (Fassung 64): 3D-Globus der Lobby – Koordinaten, Größe, Zentrierung, Sichtbarkeit, Trägheit, GM-Einstellungen (Node, ohne Browser). */
import { PlanetStage } from '../src/gfx/planets.ts';
import { PLANETS } from '../src/ui/lobbydata.ts';
import * as S from '../src/game/stationen.ts';

let bad = 0, good = 0;
const ok = (c: boolean, m: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${m}`); };
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
S.ladeStationen(mem() as never); S.ladeStationenGm(mem() as never); S.stationenZurueck();

const defs = S.stationenVon('moosmond');
const KOORD = [[0, 0], [-35, 35], [-60, 100], [-15, 145], [25, -155], [45, -80], [80, 10]];
ok(defs.length === 7 && defs.every((d, i) => { const p = S.stationGlobusPos(d, 7); return p.lat === KOORD[i][0] && p.lon === KOORD[i][1]; }), 'Moosmond: 7 Stationen exakt an den vorgegebenen Breiten/Längen verteilt');
ok(new Set(defs.map((d) => { const p = S.stationGlobusPos(d, 7); return `${p.lat}|${p.lon}`; })).size === 7, 'jede Station hat eigene geografische Koordinaten');

const st = new PlanetStage(PLANETS);
const o = { x: 0, y: 0, front: false, depth: 0 };
for (const [W, H] of [[1920, 1080], [1080, 1920], [390, 844], [844, 390], [2560, 1440]] as const) {
  st.select(0, true);
  st.setView({ w: W, h: H, x0: 0, x1: W, y0: 0, y1: H });
  st.setGlobe(true, 0, 0); st.setGlobeBlend(1);
  const target = 1.35 * Math.min(W, H);
  st.setGlobeDiameter(target);
  for (let i = 0; i < 4; i++) st.update(1 / 60);
  const measured = st.globeDiameter;
  ok(Math.abs(measured - target) < 1.0, `${W}×${H}: Planetendurchmesser ${measured.toFixed(0)} px = 135 % der kürzeren Seite (${target.toFixed(0)} px)`);
}
// Zentrierung und Drehung zur jeder Station (0,7 s, kürzester Weg)
st.select(0, true);
st.setView({ w: 1920, h: 1080, x0: 0, x1: 1920, y0: 0, y1: 1080 });
st.setGlobe(true, 0, 0); st.setGlobeBlend(1); st.setGlobeDiameter(1.35 * 1080); st.update(1 / 60);
let zentriert = true;
for (let i = 0; i < defs.length; i++) {
  const p = S.stationGlobusPos(defs[i], 7);
  st.globeTurnTo(-p.lon * Math.PI / 180, p.lat * Math.PI / 180, 0.7);
  for (let k = 0; k < 46; k++) st.update(1 / 60);
  st.projectSurface(p.lon, p.lat, o);
  if (!o.front || Math.abs(o.x - 960) > 1 || Math.abs(o.y - 540) > 1) zentriert = false;
}
ok(zentriert, 'Station anklicken: Planet dreht und neigt sich in 0,7 s genau zur gewählten Station (Mitte 960,540)');
// Sichtbarkeit: bei Station 1 vorne zentriert – sichtbare Stationen auf dem Schirm, Rückseite/Norden verborgen
{
  const p0 = S.stationGlobusPos(defs[0], 7);
  st.globeTurnTo(-p0.lon * Math.PI / 180, p0.lat * Math.PI / 180, 0.7);
  for (let k = 0; k < 46; k++) st.update(1 / 60);
  let sichtbar = 0;
  for (let i = 0; i < defs.length; i++) {
    const p = S.stationGlobusPos(defs[i], 7);
    st.projectSurface(p.lon, p.lat, o);
    const on = o.front && o.depth > 0.05 && o.x > 0 && o.x < 1920 && o.y > 0 && o.y < 1080;
    if (on) sichtbar++;
    if (i === 2 || i === 4) ok(!o.front, `Station ${i + 1} liegt auf der Rückseite und ist ausgeblendet`);
  }
  ok(sichtbar >= 2 && sichtbar <= 5, `geöffnet: ${sichtbar} Stationen gleichzeitig im Bild (Rest Rückseite oder außerhalb)`);
}
// Trägheit: Ziehen dreht, Loslassen läuft weich aus
{
  const y0 = (() => { st.projectSurface(0, 20, o); return o.x; })();
  st.globeGrab(); st.globeDrag(0.05, 0.02, 0.016); st.globeDrag(0.05, 0.02, 0.016); st.update(0); st.globeRelease();
  const y1 = (() => { st.projectSurface(0, 20, o); return o.x; })();
  for (let k = 0; k < 12; k++) st.update(1 / 60);
  const y2 = (() => { st.projectSurface(0, 20, o); return o.x; })();
  for (let k = 0; k < 90; k++) st.update(1 / 60);
  const y3 = (() => { st.projectSurface(0, 20, o); return o.x; })();
  for (let k = 0; k < 30; k++) st.update(1 / 60);
  const y4 = (() => { st.projectSurface(0, 20, o); return o.x; })();
  ok(Math.abs(y1 - y0) > 5 && Math.abs(y2 - y1) > 1 && Math.abs(y3 - y2) > 1 && Math.abs(y4 - y3) < 6, 'Ziehen dreht die Kugel, der Schwung läuft nach dem Loslassen sanft aus');
}
// GM-Einstellungen speichern und begrenzen
{
  const ms = mem(); S.ladeGlobus(ms as never);
  const d0 = S.globusEinstellungen();
  S.setGlobusEinstellungen({ zoom: 1.5, rotation: 2, marker: 1.4, route: false });
  S.ladeGlobus(ms as never);
  const d1 = S.globusEinstellungen();
  ok(d0.zoom === 1 && d0.route === true && d1.zoom === 1.5 && d1.rotation === 2 && d1.marker === 1.4 && d1.route === false, 'GM-Regler (Zoom, Tempo, Markergröße, Route) bleiben nach Neuladen erhalten');
  const d2 = S.sanitizeGlobus({ zoom: 99, rotation: -5, marker: 9, route: true });
  ok(d2.zoom === 2 && d2.rotation === 0.3 && d2.marker === 1.8 && d2.route === true, 'GM-Werte werden sicher begrenzt');
  S.resetGlobusEinstellungen();
  ok(S.globusEinstellungen().zoom === 1 && S.globusEinstellungen().route === true, 'Globus-Einstellungen lassen sich zurücksetzen');
}
console.log(`\n${good} ✓  ${bad} ✗`);
process.exit(bad ? 1 : 0);
