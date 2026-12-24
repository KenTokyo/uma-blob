/** Die GM-Seite „Bosseditor“ (Gespräch 1, Schritt 9): der Boss am Ende eines Planeten, am Handy gebaut. Gilt ab dem nächsten Lauf.
 *
 * Der Weg hinein: Lobby → Marke halten → Code → GM-Bereich → Kachel „Bosseditor“. Die Seite baut sich in dasselbe Blatt wie der Bereich
 * (wie der Karten-Editor, src/ui/gm.ts `mountGmArea`); „Zurück“, Esc und ein Tipp daneben bauen den Bereich wieder auf.
 *
 * Oben eine 3D-Vorschau (eigener kleiner three-Renderer nur solange die Seite offen ist; beim Schließen wird alles entsorgt und die Schleife
 * steht): der Boss in seiner Größe (`groesse` = Radius; ändert sie sich, wird er neu gebaut), Knöpfe für die Phase (ihr Aussehen) und die
 * Bewegung (Laufen, Hieb, die fünf Fähigkeiten, Verwandlung, Brut, Heilen, Tod). Die Figur kommt aus src/creatures/boss.ts (`BossView`) und
 * wird erst beim Öffnen nachgeladen; ohne WebGL (oder ohne die Figur) sagt eine Zeile das, der Rest geht wie immer.
 * Darunter drei Reiter:
 *  1. „Grundwerte“: Name, Auftrittstext, Leben, Schaden, Tempo, Größe, Erfahrung (Grenzen aus `BOSS_LIMITS`, Werk-Marke aus `FACTORY_BOSS`).
 *  2. „Phasen“ (2–5) als Karten: Name, Auslöser (Auswahlliste; Phase 1: beginnt beim Auftritt), Tempo-/Schadensfaktor, Fähigkeiten (aus der
 *     festen Liste über eine Auswahlliste, jede höchstens einmal, Reihenfolge = Vorrang), Brut (Art als Auswahlliste mit Bild) und Heilung.
 *     Hinzufügen (`blankPhase`), entfernen (mit Rückfrage, mindestens 2).
 *  3. „Planeten“: je Planet an/aus und Stärke (Faktor auf Leben und Schaden).
 * Unten: Werkseinstellung / geändert, Zurücksetzen (mit Rückfrage), Export / Import als Text (immer über `sanitizeBoss`).
 *
 * Jede Zahl ist ein Regler (src/ui/gmregler.ts: Schiene + Zahlenfeld + Plus/Minus; Doppeltipp = Werk, wo es einen eindeutigen gibt: Grundwerte,
 * Planeten-Stärke, und in Phasen/Fähigkeiten der Wert des Werk-Bosses an gleicher Stelle). Jede Änderung geht über `updateBoss` (bereinigt +
 * gespeichert); unter dem Finger folgt nur der Regler, die Seite zeichnet beim Loslassen neu. Getippter Text wird erst beim Verlassen des Feldes
 * (oder mit der nächsten Änderung, oder beim Schließen) gespeichert – das Feld wird dabei nicht neu gebaut.
 * Bilder der Brut-Arten kommen aus `d.art?.species` (ohne sie: ein Farbpunkt).
 * Look: gmbegegnungen.css + gmseite.css + gmregler.css (gemeinsame Bauteile) und src/ui/gmboss.css. */
import * as THREE from 'three';
import { ICON, type Portraits } from './icons.ts';
import { BASE_SPECIES, type Species } from '../game/data.ts';
import {
  AUSLOESER_NAMES, BOSS_LIMITS, BOSS_TIMES, FACTORY_BOSS, FAEHIGKEITEN, FAEHIGKEIT_IDS, HEIL_NAMES, SPECIES_IDS, blankFaehigkeit, blankPhase,
  currentBosse, exportBosse, factoryBoss, importBosse, isFactoryBosse, onBosse, resetBosse, updateBosse,
  type AusloeserArt, type BossSet, type FaehigkeitId, type HeilBedingung, type Lvl, type Phase,
} from '../game/boss.ts';
import { MODS_BY_SLOT, SLOT_IDS, SLOT_NAMES, fitsSlot, modDef, type ModId, type SlotId } from '../game/aliens.ts';
import type { BossPose, BossView } from '../creatures/boss.ts';
import { SHARED } from '../gfx/shared.ts';
import { PLANETS } from './lobbydata.ts';
import { PLANET_IDS } from '../game/planetprofile.ts';
import type { GmDeps } from './gm.ts';
import { reglerText } from './gmregler.ts';
import { chev, choice, clampN, de, esc, liste, regler, seite, state, sw, textField, type AuswahlEintrag, type ReglerWert, type Seite } from './gmseite.ts';
import './gmboss.css';

export interface GmBossDeps extends GmDeps {
  /** Bilder der Gegnerarten für die Brut-Auswahl (ohne: Farbpunkte) */
  art?: Pick<Portraits, 'species'>;
}

type Tab = 'werte' | 'phasen' | 'pheno' | 'planeten';
/** Reiter beim letzten Besuch (solange der Browser-Tab lebt) */
let lastTab: Tab = 'werte';

const RED = '#ff6a6a';
const MINT = '#7affd8';
const L = BOSS_LIMITS;
const FA_COLOUR: Record<FaehigkeitId, string> = { stampf: '#ffb21e', salve: '#ff7a2a', ansturm: '#ff5a8a', wirbel: '#46e0ff', schild: '#7aa8ff' };
const POSES: readonly BossPose[] = ['laufen', 'hieb', 'stampf', 'salve', 'ansturm', 'wirbel', 'schild', 'wandel', 'brut', 'heilen', 'tod'];
const POSE_NAMES: Record<BossPose, string> = {
  laufen: 'Laufen', hieb: 'Hieb', stampf: FAEHIGKEITEN.stampf.name, salve: FAEHIGKEITEN.salve.name, ansturm: FAEHIGKEITEN.ansturm.name,
  wirbel: FAEHIGKEITEN.wirbel.name, schild: FAEHIGKEITEN.schild.name, wandel: 'Verwandlung', brut: 'Brut', heilen: 'Heilen', tod: 'Tod',
};
const AUSLOESER_ARTEN: readonly AusloeserArt[] = ['leben', 'zeit', 'brut'];
const HEIL_ARTEN: readonly HeilBedingung[] = ['immer', 'unter', 'brut'];
/** der Wert, mit dem ein frisch gewählter Auslöser beginnt (wie `sanitizeBoss`) */
const AUSLOESER_START: Record<AusloeserArt, number> = { leben: 50, zeit: 30, brut: 0 };
/** was ein Auslöser tut (klein in der Auswahlliste) */
const AUSLOESER_TEXT: Record<AusloeserArt, string> = {
  leben: 'Sein Leben fällt auf einen Anteil oder darunter',
  zeit: 'Eine feste Zeit nach Beginn der Phase davor',
  brut: 'Alle Brut ist tot – frühestens nach einer Zeit',
};
const AUSLOESER_FARBE: Record<AusloeserArt, string> = { leben: '#ff6a6a', zeit: '#ffd35a', brut: '#7affd8' };
/** wann er heilt (klein in der Auswahlliste) */
const HEIL_TEXT: Record<HeilBedingung, string> = {
  immer: 'Die ganze Phase über',
  unter: 'Nur solange sein Leben unter einem Anteil liegt',
  brut: 'Je lebender Brut – wer sie tötet, stoppt es',
};
const HEIL_FARBE: Record<HeilBedingung, string> = { immer: '#6affa0', unter: '#ffd35a', brut: '#7affd8' };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const spName = (sp: Species) => BASE_SPECIES[sp].name;
const spColour = (sp: Species) => BASE_SPECIES[sp].colour;
/** was eine Art im Kampf ist, kurz (für die Auswahlliste der Brut) */
const spText = (sp: Species) => {
  const s = BASE_SPECIES[sp];
  const art = s.healer ? 'heilt andere' : s.flies ? 'fliegt' : s.ranged ? 'spuckt aus der Ferne' : 'kämpft aus der Nähe';
  return `${de(s.hp)} Leben · ${de(s.dmg)} Schaden · ${art}`;
};
const pl = (n: number, one: string, many: string) => `${de(n)} ${n === 1 ? one : many}`;
const isFa = (v: string): v is FaehigkeitId => (FAEHIGKEIT_IDS as string[]).includes(v);
const isPose = (v: string): v is BossPose => (POSES as string[]).includes(v);

// ---------------------------------------------------------------- die Zahlen der Seite (Schlüssel = data-rg)
/** `b.<feld>` · `p.<i>.tempo|schaden|aw` (aw = Wert des Auslösers) · `f.<i>.<fähigkeit>.schaden|pause|wert` · `br.<i>.anzahl|abstand|max`
 *  · `h.<i>.menge|wert` · `pl.<planet>.staerke`.
 * Raster: `s` = Plus/Minus (wie die Stepper vorher; `sHalten` die größeren Schritte, die sie bei großen Zahlen machten), `fein` = Ziehen und
 * Eintippen – feiner nur, wo `sanitizeBoss` keine ganzen Zahlen erzwingt (Leben, Erfahrung, Brut-Anzahl/-Max und Fähigkeits-Werte mit
 * Schritt ≥ 1 bleiben ganz). `werk`: Grundwerte und Planeten aus `FACTORY_BOSS`; in einer Phase der Werk-Boss an gleicher Stelle (gleiche
 * Phase, gleiche Fähigkeit, gleiche Auslöser-Art), sonst keiner. */
interface Num { w: ReglerWert; set(b: BossSet, v: number): void }
const sec = (v: number) => `${de(v, 1)} s`;
const pc = (v: number) => `${de(v, 1)} %`;
const lohi = <T extends readonly number[]>(l: T) => ({ lo: l[0], hi: l[1] });

function numOf(b: BossSet, key: string): Num | null {
  const k = key.split('.');
  const i = Number(k[1]);
  const F = FACTORY_BOSS, fp = Number.isInteger(i) ? F.phasen[i] : undefined;
  switch (k[0]) {
    case 'b':
      switch (k[1]) {
        case 'leben': return { w: { v: b.leben, ...lohi(L.leben), s: 50, sHalten: [100, 500], fein: 10, kurve: 2, werk: F.leben }, set: (d, v) => { d.leben = Math.round(v); } };
        case 'schaden': return { w: { v: b.schaden, ...lohi(L.schaden), s: 1, fein: 0.5, werk: F.schaden, wort: (v) => (v <= 0 ? 'kein Hieb' : '') }, set: (d, v) => { d.schaden = v; } };
        case 'tempo': return { w: { v: b.tempo, ...lohi(L.tempo), s: 0.05, fein: 0.01, einheit: 'm/s', werk: F.tempo }, set: (d, v) => { d.tempo = v; } };
        case 'groesse': return { w: { v: b.groesse, ...lohi(L.groesse), s: 0.05, fein: 0.01, einheit: 'm', werk: F.groesse }, set: (d, v) => { d.groesse = v; } };
        case 'erfahrung': return { w: { v: b.erfahrung, ...lohi(L.erfahrung), s: 5, sHalten: [25, 50], fein: 1, werk: F.erfahrung, wort: (v) => (v <= 0 ? 'keine' : '') }, set: (d, v) => { d.erfahrung = Math.round(v); } };
      }
      return null;
    case 'p': {
      const p = b.phasen[i];
      if (!p) return null;
      if (k[2] === 'tempo') return { w: { v: p.tempo, ...lohi(L.phaseTempo), s: 0.05, fein: 0.01, vor: '×', werk: fp?.tempo }, set: (d, v) => { if (d.phasen[i]) d.phasen[i].tempo = v; } };
      if (k[2] === 'schaden') return { w: { v: p.schaden, ...lohi(L.phaseSchaden), s: 0.05, fein: 0.01, vor: '×', werk: fp?.schaden }, set: (d, v) => { if (d.phasen[i]) d.phasen[i].schaden = v; } };
      if (k[2] === 'aw' && i > 0) {
        const a = p.ausloeser;
        const werk = fp && fp.ausloeser.art === a.art ? fp.ausloeser.wert : undefined;
        const set = (d: BossSet, v: number) => { if (d.phasen[i]) d.phasen[i].ausloeser.wert = v; };
        if (a.art === 'leben') return { w: { v: a.wert, ...lohi(L.leben_pct), s: 1, einheit: '%', werk }, set };
        if (a.art === 'zeit') return { w: { v: a.wert, ...lohi(L.zeit), s: 1, sHalten: [5, 10], kurve: 2, einheit: 's', werk }, set };
        return { w: { v: a.wert, ...lohi(L.brut_s), s: 1, sHalten: [5, 5], kurve: 1.6, einheit: 's', werk, wort: (v) => (v <= 0 ? 'sofort' : '') }, set };
      }
      return null;
    }
    case 'f': {
      const id = k[2];
      if (!isFa(id)) return null;
      const fa = b.phasen[i]?.faehigkeiten.find((x) => x.id === id);
      if (!fa) return null;
      const def = FAEHIGKEITEN[id], wf = fp?.faehigkeiten.find((x) => x.id === id), farbe = FA_COLOUR[id];
      const at = (d: BossSet) => d.phasen[i]?.faehigkeiten.find((x) => x.id === id);
      if (k[3] === 'schaden' && def.schaden) return { w: { v: fa.schaden, lo: def.schaden[0], hi: def.schaden[1], s: 1, fein: 0.5, werk: wf?.schaden, farbe }, set: (d, v) => { const x = at(d); if (x) x.schaden = v; } };
      if (k[3] === 'pause') return { w: { v: fa.pause, lo: def.pause[0], hi: def.pause[1], s: 0.5, fein: 0.1, einheit: 's', werk: wf?.pause, farbe }, set: (d, v) => { const x = at(d); if (x) x.pause = v; } };
      if (k[3] === 'wert') {
        const w = def.wert;
        // ganze Zahlen (Schritt ≥ 1) erzwingt die Bereinigung: dann bleibt das Raster ganz, sonst Zehntel
        const fein = w.step >= 1 ? 1 : Math.min(w.step, 0.1);
        return { w: { v: fa.wert, lo: w.min, hi: w.max, s: w.step, fein, einheit: w.einheit || undefined, werk: wf?.wert, farbe }, set: (d, v) => { const x = at(d); if (x) x.wert = v; } };
      }
      return null;
    }
    case 'br': {
      const br = b.phasen[i]?.brut, wb = fp?.brut;
      if (!br) return null;
      if (k[2] === 'anzahl') return { w: { v: br.anzahl, ...lohi(L.anzahl), s: 1, werk: wb?.anzahl }, set: (d, v) => { if (d.phasen[i]) d.phasen[i].brut.anzahl = Math.round(v); } };
      if (k[2] === 'abstand') return { w: { v: br.abstand, ...lohi(L.abstand), s: 1, sHalten: [5, 5], fein: 0.5, einheit: 's', werk: wb?.abstand }, set: (d, v) => { if (d.phasen[i]) d.phasen[i].brut.abstand = v; } };
      if (k[2] === 'max') return { w: { v: br.max, ...lohi(L.max), s: 1, werk: wb?.max }, set: (d, v) => { if (d.phasen[i]) d.phasen[i].brut.max = Math.round(v); } };
      return null;
    }
    case 'h': {
      const h = b.phasen[i]?.heilung, wh = fp?.heilung;
      if (!h) return null;
      if (k[2] === 'menge') return { w: { v: h.menge, ...lohi(L.menge), s: 0.1, sHalten: [0.5, 0.5], kurve: 2, einheit: '%', werk: wh?.menge }, set: (d, v) => { if (d.phasen[i]) d.phasen[i].heilung.menge = v; } };
      if (k[2] === 'wert') return { w: { v: h.wert, ...lohi(L.unter), s: 1, einheit: '%', werk: wh?.wert }, set: (d, v) => { if (d.phasen[i]) d.phasen[i].heilung.wert = v; } };
      return null;
    }
    case 'ad': {
      if (k[1] !== 'anzahl') return null;
      const a = b.adds;
      return { w: { v: a.anzahl, ...lohi(L.addsAnzahl), s: 1, werk: F.adds.anzahl }, set: (d, v) => { d.adds.anzahl = Math.round(v); } };
    }
    case 'pl': {
      const id = k[1], p = b.planeten[id];
      if (!p) return null;
      if (k[2] === 'staerke') return { w: { v: p.staerke, ...lohi(L.staerke), s: 0.05, fein: 0.01, vor: '×', werk: F.planeten[id]?.staerke }, set: (d, v) => { if (d.planeten[id]) d.planeten[id].staerke = v; } };
      if (k[2] === 'anzahl') return { w: { v: p.anzahl, ...lohi(L.ausgaben), s: 1, werk: F.planeten[id]?.anzahl ?? 1, wort: (v) => `${v}×` }, set: (d, v) => { if (d.planeten[id]) d.planeten[id].anzahl = Math.round(v); } };
      return null;
    }
  }
  return null;
}

// ---------------------------------------------------------------- Texte
const textNow = (b: BossSet, key: string): string => {
  if (key === 'b.name') return b.name;
  if (key === 'b.text') return b.text;
  const m = /^p\.(\d+)\.name$/.exec(key);
  return m ? b.phasen[Number(m[1])]?.name ?? '' : '';
};
const applyText = (b: BossSet, key: string, v: string) => {
  if (key === 'b.name') { b.name = v; return; }
  if (key === 'b.text') { b.text = v; return; }
  const m = /^p\.(\d+)\.name$/.exec(key);
  const p = m ? b.phasen[Number(m[1])] : undefined;
  if (p) p.name = v;
};
/** wann die Phase beginnt, in Worten */
function triggerText(p: Phase, i: number): string {
  if (i === 0) return 'Beginnt beim Auftritt';
  const a = p.ausloeser;
  if (a.art === 'leben') return `Wenn sein Leben auf ${de(a.wert, 0)} % fällt`;
  if (a.art === 'zeit') return `${sec(a.wert)} nach Beginn von Phase ${i}`;
  return a.wert > 0 ? `Wenn alle Brut tot ist (frühestens nach ${sec(a.wert)})` : 'Wenn alle Brut tot ist';
}

// ---------------------------------------------------------------- die 3D-Vorschau
interface Preview {
  /** das Set hat sich geändert: eine neue Größe baut die Figur neu (gebündelt, nicht bei jedem Schritt) */
  sync(b: BossSet): void;
  show(phase: number, pose: BossPose): void;
  turn(on: boolean): void;
  stop(): void;
}
/** Ein eigener kleiner Renderer in `host`. null, wenn es kein WebGL gibt (dann bleibt nichts zurück). `note`: eine Zeile unter dem Bild. */
function makePreview(host: HTMLElement, first: BossSet, note: (text: string) => void): Preview | null {
  let renderer: THREE.WebGLRenderer;
  const canvas = document.createElement('canvas');
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch { return null; }
  canvas.className = 'gbo-canvas';
  renderer.setClearColor(0x000000, 0);
  host.appendChild(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
  // Licht für Materialien, die es brauchen (eigene Shader stört es nicht)
  const hemi = new THREE.HemisphereLight(0xeaf6ff, 0x3a1a48, 1.15);
  const sun = new THREE.DirectionalLight(0xfff0dc, 1.5);
  sun.position.set(3, 7, 5);
  scene.add(hemi, sun);
  // ein weicher Schatten darunter
  const groundGeo = new THREE.CircleGeometry(1, 40);
  const groundMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; void main() { float r = length(vUv); gl_FragColor = vec4(0.08, 0.0, 0.14, smoothstep(1.0, 0.2, r) * 0.6); }',
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.01;
  scene.add(ground);

  type Ctor = new (o: { r: number; mods?: readonly ModId[] }) => BossView;
  let Make: Ctor | null = null;
  let view: BossView | null = null, builtR = 0, lastBuild = -1, broken = false;
  const sizeOf = (b: BossSet) => b.groesse * (b.mods.includes('riese') ? 1.15 : 1);
  const modsKey = (b: BossSet) => b.mods.join(',');
  let wantR = sizeOf(first), builtK = '', wantK = modsKey(first), wantMods: readonly ModId[] = first.mods;
  let phase = 0, pose: BossPose = 'laufen', turning = true;
  let t = 0, last = 0, raf = 0, alive = true, w = 0, h = 0;

  const fit = () => {
    const r = host.getBoundingClientRect?.();
    const nw = Math.max(1, Math.round(r?.width || host.clientWidth || 300)), nh = Math.max(1, Math.round(r?.height || host.clientHeight || 260));
    if (nw === w && nh === h) return;
    w = nw; h = nh;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  /** die Kamera weicht mit der Größe zurück; ein schmales Bild (Handy hochkant) etwas mehr */
  const aim = (r: number) => {
    const narrow = camera.aspect < 1 ? 1 / Math.max(0.55, camera.aspect) : 1;
    const d = (5.4 * r + 3.4) * Math.min(1.5, narrow);
    camera.position.set(0, 1.5 * r + 0.8, d);
    camera.lookAt(0, 0.95 * r, 0);
    ground.scale.setScalar(1.7 * r);
  };
  const build = () => {
    if (!Make) return;
    const turnY = view?.group.rotation.y ?? -0.6;
    if (view) { scene.remove(view.group); view.dispose(); view = null; }
    lastBuild = t;
    builtR = wantR; builtK = wantK;
    try {
      view = new Make({ r: wantR, mods: wantMods });
    } catch (e) {
      console.error('bosseditor: die Figur ließ sich nicht bauen', e);
      note('Die 3D-Figur ließ sich nicht bauen. Alles andere funktioniert.');
      return;
    }
    broken = false;
    view.group.rotation.y = turnY;
    scene.add(view.group);
  };
  const step = (now: number) => {
    raf = 0;
    if (!alive) return;
    const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60;
    last = now;
    t += dt;
    fit();
    aim(wantR);
    // eine neue Größe: höchstens alle 0,25 s neu bauen (ein gehaltener Stepper baut nicht bei jedem Schritt)
    if (Make && (builtR !== wantR || builtK !== wantK) && t - lastBuild > 0.25) build();
    // die Uhr der Welt wird nur für dieses Bild geliehen
    const keep = SHARED.uTime.value;
    SHARED.uTime.value = t;
    if (view) {
      if (!broken) {
        try { view.preview(dt, phase, pose); } catch (e) { broken = true; console.error('bosseditor: preview() brach ab', e); }
      }
      if (turning) view.group.rotation.y += dt * 0.45;
    }
    renderer.render(scene, camera);
    SHARED.uTime.value = keep;
    raf = requestAnimationFrame(step);
  };
  // die Figur erst jetzt laden: der GM-Bereich (und seine Prüfungen) braucht sie nicht
  import('../creatures/boss.ts').then(
    (m) => { if (!alive) return; Make = m.BossView; build(); },
    (e) => { if (!alive) return; console.error('bosseditor: src/creatures/boss.ts lädt nicht', e); note('Die 3D-Figur des Bosses lädt nicht. Alles andere funktioniert.'); },
  );
  raf = requestAnimationFrame(step);
  const onResize = () => { w = h = 0; };
  window.addEventListener('resize', onResize);
  return {
    sync(b) { wantR = sizeOf(b); wantK = modsKey(b); wantMods = b.mods; },
    show(p, q) { phase = p; pose = q; broken = false; },
    turn(on) { turning = on; },
    stop() {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      window.removeEventListener('resize', onResize);
      if (view) { scene.remove(view.group); view.dispose(); view = null; }
      groundGeo.dispose(); groundMat.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

// ---------------------------------------------------------------- die Seite
/** Baut die Seite in `root` (das Blatt des GM-Bereichs) und gibt zurück, was alles beendet, was sie begonnen hat. */
export function mountGmBoss(root: HTMLElement, d: GmBossDeps): () => void {
  const { audio } = d;
  const ui = {
    /** offene Karten: `ph:<i>` */
    open: new Set<string>(['ph:0']),
    /** eine offene Auswahl: `fa:<i>` (Fähigkeit hinzufügen) */
    pick: null as string | null,
    /** welcher Boss der Sammlung bearbeitet wird */
    bossIndex: 0,
    io: '',
    /** die Vorschau: Phase (Index), Bewegung, dreht sich */
    vPhase: 0,
    vPose: 'laufen' as BossPose,
    turning: true,
  };
  const roster = () => currentBosse();
  /** der gerade bearbeitete Boss (fällt auf den ersten zurück, wenn die Sammlung kürzer wurde) */
  const bossNow = (): BossSet => { const all = roster(); return all[Math.min(ui.bossIndex, all.length - 1)] ?? factoryBoss(); };
  const clampBoss = () => { ui.bossIndex = clampN(ui.bossIndex, 0, Math.max(0, roster().length - 1)); };
  let S: Seite | null = null;
  let own = false;
  let preview: Preview | null = null;
  let ctl: HTMLElement | null = null;
  const pending = new Map<string, string>();
  root.classList.add('gm-beg', 'gm-boss');

  // ------------------------------------------------------------ Bausteine
  const ask = (key: string, q: string, yes: string) => S?.ask(key, q, yes) ?? '';
  /** eine Zahl als Regler mit ihrer Zeile in Alltagsdeutsch (Grenzen und – wenn geändert – der Werkswert klein darunter) */
  const row = (b: BossSet, key: string, label: string, why: string, _werk?: number, off = false) => {
    const n = numOf(b, key);
    if (!n) return '';
    const w = n.w, werk = w.werk;
    const changed = werk !== undefined && Math.abs(w.v - werk) > 1e-9;
    const sub = `${why} <span class="gbo-lim">${reglerText(w, w.lo)} – ${reglerText(w, w.hi)}</span>${changed ? ` <em>Werk: ${reglerText(w, werk)}</em>` : ''}`;
    return `<div class="gbo-num${changed ? ' changed' : ''}${off ? ' off' : ''}">${regler(key, off ? { ...w, aus: true } : w, { label, sub })}</div>`;
  };
  /** Bild der Art (aus `d.art`), sonst ein Farbpunkt */
  const pic = (sp: Species) => d.art?.species?.[sp] ?? undefined;
  const spListe = (): AuswahlEintrag[] => SPECIES_IDS.map((sp) => ({ v: sp, name: spName(sp), bild: pic(sp), farbe: spColour(sp), text: spText(sp) }));

  // ------------------------------------------------------------ Reiter 1: Sammlung, Grundwerte, Adds
  /** die Boss-Sammlung: Karten zum Auswählen; „Kopieren“ nimmt den aktuellen Boss mit allem */
  const sammlungHtml = () => {
    const all = roster(), n = all.length;
    const cards = all.map((bs, i) => {
      const pls = PLANETS.filter((pd) => bs.planeten[pd.id]?.an).map((pd) => pd.name);
      const extra = [pls.length ? pls.join(', ') : 'kein Planet', bs.adds.an ? `Adds ×${bs.adds.anzahl}` : '', bs.mods.length ? pl(bs.mods.length, 'Platz', 'Plätze') : ''].filter(Boolean).join(' · ');
      return `<button type="button" class="gbo-bcard${i === ui.bossIndex ? ' sel' : ''}" data-act="select-boss" data-v="${i}" aria-pressed="${i === ui.bossIndex}">
        <span class="gb-htxt"><b>${esc(bs.name)}</b><small>${esc(extra)}</small></span><em>${i === ui.bossIndex ? 'wird bearbeitet' : 'antippen'}</em>
      </button>`;
    }).join('');
    return `<section class="gb-sec gbo-sammlung"><h4>Deine Bosse <small>${n} / ${L.bosse[1]}</small></h4>
      <p class="gb-hint">Jeder Boss ist ein eigener Eintrag mit eigenen Werten, Phasen, Phänotyp und Planeten. „Kopieren“ nimmt den aktuellen mit allem – dann baust du die Kopie um, und schon fühlt er sich anders an.</p>
      <div class="gbo-bosslist" role="group" aria-label="Bosse">${cards}</div>
      <div class="gbo-bossrow">
        <button type="button" class="gb-btn gb-add" data-act="add-boss"${n >= L.bosse[1] ? ' disabled' : ''}>+ Neuer Boss</button>
        <button type="button" class="gb-btn" data-act="dup-boss"${n >= L.bosse[1] ? ' disabled' : ''}>Kopieren</button>
        <button type="button" class="gb-btn gb-danger" data-act="ask" data-v="del-boss:${ui.bossIndex}"${n <= 1 ? ' disabled' : ''}>Löschen</button>
      </div>
      ${ask(`del-boss:${ui.bossIndex}`, `Boss „${esc(bossNow().name)}“ löschen? Seine Auftritte auf den Planeten verschwinden mit.`, 'Ja, löschen')}
    </section>`;
  };
  /** Adds: Begleiter, die mit ihm am Auftritt erscheinen */
  const addsHtml = (b: BossSet) => {
    const a = b.adds;
    const sub = a.an ? `${pl(a.anzahl, 'Begleiter', 'Begleiter')} (${spName(a.sp)}, Stufe ${a.level}) erscheinen mit ihm und zerfallen mit ihm.` : 'Aus: keine Begleiter.';
    return `<section class="gb-sec gbo-adds"><h4>Adds</h4>
      <p class="gb-hint">Zusätzliche Gegner, die mit ihm am Auftritt aus dem Boden brechen, mitkämpfen und mit ihm zerfallen.</p>
      ${sw(a.an, 'adds-on', '', 'Adds', sub)}
      ${a.an ? `<div class="gb-num"><span>Art</span>${liste('adds-sp', '', a.sp, spListe(), 'Art der Adds')}</div>
        <div class="gb-num"><span>Stufe</span>${choice('adds-lvl', '', String(a.level), Array.from({ length: 10 }, (_, i) => [String(i + 1), String(i + 1)] as [string, string]), 'Stufe der Adds')}</div>
        <div class="gbo-nums">${row(b, 'ad.anzahl', 'Anzahl', 'So viele erscheinen mit ihm.')}</div>` : ''}
    </section>`;
  };
  const werteHtml = (b: BossSet) => {
    const F = FACTORY_BOSS;
    return `${sammlungHtml()}
      <p class="gb-lead">Der Boss kommt nach der letzten Schwarm-Welle, vor dem Sieg. Erst bebt der Boden (${de(BOSS_TIMES.AUFTRITT, 1)} s, Banner mit Name und Text), dann bricht er hervor. Auf einem Planeten dürfen mehrere Bosse stehen – sie kommen nacheinander, jeder mit eigenem Banner, Balken und Phasen.</p>
      <article class="gb-card gbo-card open"><div class="gb-in">
        ${textField('b.name', b.name, 'Name', L.name)}
        ${textField('b.text', b.text, 'Auftrittstext (Zeile im Banner)', L.text, 'leer = nur der Name')}
        <div class="gbo-nums">
          ${row(b, 'b.leben', 'Leben', 'Lebenspunkte bei Stärke ×1 – die Stärke des Planeten rechnet sich noch drauf.', F.leben)}
          ${row(b, 'b.schaden', 'Schaden', 'Sein einfacher Hieb aus der Nähe.', F.schaden)}
          ${row(b, 'b.tempo', 'Tempo', 'Wie schnell er läuft (Meter pro Sekunde).', F.tempo)}
          ${row(b, 'b.groesse', 'Größe', 'Sein Radius – das Bild oben wächst mit.', F.groesse)}
          ${row(b, 'b.erfahrung', 'Erfahrung', 'Was dein Blob beim Sieg bekommt.', F.erfahrung)}
        </div>
      </div></article>
      <article class="gb-card gbo-card open"><div class="gb-in">${addsHtml(b)}</div></article>`;
  };

  // ------------------------------------------------------------ Reiter: Phänotyp (sechs Plätze)
  const phenoHtml = (b: BossSet) => `<p class="gb-lead">Der Phänotyp – dieselben sechs Plätze wie in der Alien-Werkstatt (Kopf, Körper, Hand, Rücken, Füße, Spezial), je Platz eine Veränderung oder leer. Was du wählst, siehst du oben am Boss und wirkt im Kampf.</p>
    <div class="gbo-pheno">${SLOT_IDS.map((slot) => {
      const cur = modDef(b.mods.find((id) => modDef(id)?.slot === slot));
      const entries: AuswahlEintrag[] = [
        { v: '', name: 'Leer', text: 'Nichts an diesem Platz – der schlichte Boss.', farbe: '#7a6a86' },
        ...MODS_BY_SLOT[slot].map((m) => ({ v: m.id, name: m.name, text: m.text, farbe: m.colour })),
      ];
      return `<div class="gb-item gbo-slot${cur ? ' on' : ''}" style="--c:${cur?.colour ?? '#7a6a86'}">
        <div class="gbo-plhead"><span class="gbo-slotdot" aria-hidden="true"></span><span class="gb-htxt"><b>${SLOT_NAMES[slot]}</b><small>${cur ? esc(cur.name) : 'leer'}</small></span></div>
        <div class="gb-num"><span>Veränderung</span>${liste('slot', slot, cur?.id ?? '', entries, SLOT_NAMES[slot])}</div>
        <p class="gb-hint">${cur ? esc(cur.text) : 'Keine Veränderung an diesem Platz.'}</p>
      </div>`;
    }).join('')}</div>
    <button type="button" class="gb-btn gb-wide" data-act="pheno-clear"${b.mods.length ? '' : ' disabled'}>Alle Plätze leeren</button>`;

  // ------------------------------------------------------------ Reiter 2: Phasen
  const triggerHtml = (b: BossSet, p: Phase, i: number) => {
    if (i === 0) return `<p class="gbo-start"><i aria-hidden="true">▶</i>Beginnt beim Auftritt</p><p class="gb-hint">Phase 1 startet, sobald er hervorbricht – sie braucht keinen Auslöser.</p>`;
    const a = p.ausloeser;
    const warn: string[] = [];
    if (a.art === 'leben') {
      for (let k = 1; k < i; k++) {
        const q = b.phasen[k];
        if (q.ausloeser.art === 'leben' && q.ausloeser.wert <= a.wert) { warn.push(`Phase ${k + 1} beginnt schon bei ${de(q.ausloeser.wert, 0)} % – diese Phase folgt dann sofort danach.`); break; }
      }
    }
    if (a.art === 'brut' && !b.phasen[i - 1].brut.an) warn.push(`Phase ${i} stößt keine Brut aus – dann zählt nur die Zeit${a.wert > 0 ? '' : ' (also sofort)'}.`);
    const label = a.art === 'leben' ? 'Bei Leben' : a.art === 'zeit' ? 'Nach' : 'Frühestens nach';
    const why = a.art === 'leben' ? 'Fällt sein Leben auf diesen Anteil oder darunter, beginnt diese Phase.'
      : a.art === 'zeit' ? `So lange nach dem Beginn von Phase ${i}.`
        : `Wenn alle Brut tot ist – aber nicht vor dieser Zeit nach dem Beginn von Phase ${i}.`;
    return `${liste('aus-art', String(i), a.art, AUSLOESER_ARTEN.map((x) => ({ v: x, name: AUSLOESER_NAMES[x], text: AUSLOESER_TEXT[x], farbe: AUSLOESER_FARBE[x] })), 'Auslöser')}
      ${row(b, `p.${i}.aw`, label, why)}
      ${warn.map((x) => `<p class="gb-warn">${x}</p>`).join('')}`;
  };

  const faHtml = (b: BossSet, p: Phase, i: number) => {
    const items = p.faehigkeiten.map((fa, j) => {
      const def = FAEHIGKEITEN[fa.id], t = `${i}:${fa.id}`, n = p.faehigkeiten.length;
      return `<div class="gb-item gbo-fa" style="--c:${FA_COLOUR[fa.id]}">
        <div class="gbo-fahead"><span class="gb-badge" aria-label="Vorrang ${j + 1}">${j + 1}</span><span class="gb-htxt"><b>${def.name}</b><small>${def.text}</small></span></div>
        <div class="gb-row gbo-order">
          <button type="button" class="gb-pm" data-act="fa-up" data-t="${t}" aria-label="${def.name} früher"${j === 0 ? ' disabled' : ''}>▲</button>
          <button type="button" class="gb-pm" data-act="fa-down" data-t="${t}" aria-label="${def.name} später"${j === n - 1 ? ' disabled' : ''}>▼</button>
          <button type="button" class="gb-btn gbo-show" data-act="vpose" data-v="${fa.id}" data-t="${i}">Zeigen</button>
          <button type="button" class="gb-x" data-act="fa-del" data-t="${t}" aria-label="${def.name} entfernen">×</button>
        </div>
        <div class="gbo-nums">
          ${def.schaden ? row(b, `f.${t.replace(':', '.')}.schaden`, 'Schaden', 'Je Treffer (mal Schadensfaktor der Phase).') : '<p class="gb-hint">Macht keinen Schaden.</p>'}
          ${row(b, `f.${t.replace(':', '.')}.pause`, 'Pause', 'So lange wartet er, bis er sie wieder nutzt.')}
          ${row(b, `f.${t.replace(':', '.')}.wert`, def.wert.name, wertWhy(fa.id))}
        </div>
      </div>`;
    }).join('');
    const free = FAEHIGKEIT_IDS.filter((id) => !p.faehigkeiten.some((x) => x.id === id));
    const neu = free.map((id) => ({ v: id, name: FAEHIGKEITEN[id].name, text: FAEHIGKEITEN[id].text, farbe: FA_COLOUR[id] }));
    return `<p class="gb-hint">Er nutzt, was gerade bereit ist – wer weiter oben steht, kommt zuerst. Dazwischen haut er aus der Nähe zu.</p>
      ${items || '<p class="gb-hint"><b>Keine Fähigkeit:</b> in dieser Phase läuft er nur und haut zu.</p>'}
      ${free.length ? liste('fa-add', String(i), '', neu, 'Fähigkeit hinzufügen', 'gb-add', '+ Fähigkeit hinzufügen') : ''}`;
  };
  const wertWhy = (id: FaehigkeitId) => ({
    stampf: 'So weit reicht der Ring um ihn.',
    salve: 'So viele Glutklumpen je Salve.',
    ansturm: 'So weit rennt er geradeaus.',
    wirbel: 'So lange dreht er sich.',
    schild: 'So viel jedes Treffers hält der Panzer ab.',
  })[id];

  const brutHtml = (b: BossSet, p: Phase, i: number) => {
    const br = p.brut;
    const sub = br.an ? `Stößt alle ${sec(br.abstand)} ${pl(br.anzahl, spName(br.sp), spName(br.sp))} aus, höchstens ${br.max} zugleich.` : 'Aus: er ruft keine Helfer.';
    if (!br.an) return sw(false, 'br-on', String(i), 'Brut', sub);
    return `${sw(true, 'br-on', String(i), 'Brut', sub)}
      <div class="gb-num"><span>Art</span>${liste('br-sp', String(i), br.sp, spListe(), 'Art der Brut')}</div>
      <div class="gb-num"><span>Stufe</span>${choice('br-lvl', String(i), String(br.level), Array.from({ length: 10 }, (_, k) => [String(k + 1), String(k + 1)] as [string, string]), 'Stufe der Brut')}</div>
      <div class="gbo-nums">
        ${row(b, `br.${i}.anzahl`, 'Anzahl', 'So viele kommen bei einem Ausstoß.')}
        ${row(b, `br.${i}.abstand`, 'Abstand', 'So lange dauert es bis zum nächsten Ausstoß.')}
        ${row(b, `br.${i}.max`, 'Höchstens zugleich', 'Leben schon so viele, wartet er mit dem nächsten.')}
      </div>`;
  };

  const heilHtml = (b: BossSet, p: Phase, i: number) => {
    const h = p.heilung;
    const when = h.bedingung === 'immer' ? 'die ganze Phase' : h.bedingung === 'unter' ? `unter ${de(h.wert, 0)} % Leben` : 'je lebender Brut';
    const sub = h.an ? `${pc(h.menge)} seines Lebens alle ${de(BOSS_TIMES.HEIL_TAKT)} s, ${when}.` : 'Aus: er heilt sich nicht.';
    if (!h.an) return sw(false, 'h-on', String(i), 'Heilung', sub);
    const hint = h.bedingung === 'immer' ? 'Heilt sich die ganze Phase über.'
      : h.bedingung === 'unter' ? 'Heilt sich nur, solange sein Leben unter dem Wert liegt.'
        : 'Die Menge gilt je lebender Brut: viele Helfer, viel Heilung. Wer die Brut tötet, stoppt sie.';
    return `${sw(true, 'h-on', String(i), 'Heilung', sub)}
      <div class="gb-num"><span>Wann</span>${liste('h-bed', String(i), h.bedingung, HEIL_ARTEN.map((x) => ({ v: x, name: HEIL_NAMES[x], text: HEIL_TEXT[x], farbe: HEIL_FARBE[x] })), 'Wann er heilt')}</div>
      <p class="gb-hint">${hint}</p>
      ${h.bedingung === 'brut' && !p.brut.an ? '<p class="gb-warn">Diese Phase hat keine Brut – so heilt er nie.</p>' : ''}
      <div class="gbo-nums">
        ${row(b, `h.${i}.menge`, 'Menge', `Anteil seines Lebens je Puls (alle ${de(BOSS_TIMES.HEIL_TAKT)} s).`)}
        ${h.bedingung === 'unter' ? row(b, `h.${i}.wert`, 'Unter', 'Erst wenn sein Leben unter diesem Anteil liegt.') : ''}
      </div>`;
  };

  const phaseHtml = (b: BossSet, p: Phase, i: number) => {
    const key = `ph:${i}`, open = ui.open.has(key), n = b.phasen.length;
    const extra = [pl(p.faehigkeiten.length, 'Fähigkeit', 'Fähigkeiten'), p.brut.an ? 'Brut' : '', p.heilung.an ? 'Heilung' : ''].filter(Boolean).join(' · ');
    const head = `<button type="button" class="gb-head" data-act="toggle" data-v="${key}" aria-expanded="${open}"><span class="gb-badge">${i + 1}</span><span class="gb-htxt"><b data-label="p.${i}.name">${esc(p.name)}</b><small>${triggerText(p, i)} · ${extra}</small></span>${chev()}</button>`;
    if (!open) return `<article class="gb-card gbo-card gbo-phase">${head}</article>`;
    return `<article class="gb-card gbo-card gbo-phase open">${head}<div class="gb-in">
      ${textField(`p.${i}.name`, p.name, 'Name der Phase', L.name)}
      <section class="gb-sec"><h4>Auslöser</h4>${triggerHtml(b, p, i)}</section>
      <section class="gb-sec"><h4>Tempo und Schaden</h4>
        <div class="gbo-nums">
          ${row(b, `p.${i}.tempo`, 'Tempo', `Faktor aufs Laufen: dann ${de(b.tempo * p.tempo)} m/s.`)}
          ${row(b, `p.${i}.schaden`, 'Schaden', `Faktor auf seinen Schaden: der Hieb macht dann ${de(b.schaden * p.schaden, 1)}.`)}
        </div>
      </section>
      <section class="gb-sec"><h4>Fähigkeiten <small>${p.faehigkeiten.length} / ${FAEHIGKEIT_IDS.length}</small></h4>${faHtml(b, p, i)}</section>
      <section class="gb-sec"><h4>Brut</h4>${brutHtml(b, p, i)}</section>
      <section class="gb-sec"><h4>Heilung</h4>${heilHtml(b, p, i)}</section>
      <div class="gb-row gb-tools-row">
        <button type="button" class="gb-btn" data-act="vphase" data-v="${i}">Oben zeigen</button>
        <button type="button" class="gb-btn gb-danger" data-act="ask" data-v="del-ph:${i}"${n <= L.phasen[0] ? ' disabled' : ''}>Entfernen</button>
      </div>
      ${n <= L.phasen[0] ? `<p class="gb-hint">Mindestens ${L.phasen[0]} Phasen bleiben.</p>` : ''}
      ${ask(`del-ph:${i}`, `Phase ${i + 1} „${esc(p.name)}“ entfernen? Die Phasen danach rücken auf.`, 'Ja, entfernen')}
    </div></article>`;
  };

  const phasenHtml = (b: BossSet) => `<p class="gb-lead">Er beginnt in Phase 1 und wechselt der Reihe nach, sobald der Auslöser der nächsten greift. Beim Wechsel verwandelt er sich (${de(BOSS_TIMES.WANDEL, 1)} s, nimmt dabei keinen Schaden). Er stirbt erst in der letzten Phase – ein tödlicher Treffer davor startet sofort die nächste.</p>
    ${b.phasen.map((p, i) => phaseHtml(b, p, i)).join('')}
    ${b.phasen.length < L.phasen[1] ? '<button type="button" class="gb-btn gb-add gb-wide gb-big" data-act="add-ph">+ Phase hinzufügen</button>' : `<p class="gb-hint gb-fin">Höchstens ${L.phasen[1]} Phasen.</p>`}`;

  // ------------------------------------------------------------ Reiter 3: Planeten
  const planetenHtml = (b: BossSet) => {
    const other = roster().filter((x) => x !== b && PLANETS.some((pd) => x.planeten[pd.id]?.an)).map((x) => x.name);
    return `<p class="gb-lead">Auf welchen Planeten er am Ende kommt. Die Stärke rechnet sich auf Leben und Schaden; die Anzahl sagt, wie viele Ausgaben dieses Bosses dort nacheinander erscheinen (1–3). Andere Bosse auf demselben Planeten kommen in der Reihenfolge der Sammlung dazu.</p>
    <div class="gbo-planets">${PLANETS.filter((pd) => b.planeten[pd.id]).map((pd) => {
      const p = b.planeten[pd.id], fac = FACTORY_BOSS.planeten[pd.id];
      const sub = p.an ? `${pl(p.anzahl, 'Auftritt', 'Auftritte')} · ${de(Math.round(b.leben * p.staerke), 0)} Leben · Hieb ${de(b.schaden * p.staerke, 1)}` : 'Kein Boss – nach dem Schwarm kommt gleich der Sieg.';
      return `<div class="gb-item gbo-pl${p.an ? '' : ' off'}" style="--c:${pd.look.mid}">
        <div class="gbo-plhead"><i class="gbo-ball" style="--a:${pd.look.light};--b:${pd.look.dark}" aria-hidden="true"></i><span class="gb-htxt"><b>${esc(pd.name)}</b><small>${sub}</small></span>${sw(p.an, 'pl-on', pd.id, p.an ? 'an' : 'aus')}</div>
        ${p.an ? `<div class="gbo-nums">${row(b, `pl.${pd.id}.staerke`, 'Stärke', 'Faktor auf Leben und Schaden.', fac?.staerke)}${row(b, `pl.${pd.id}.anzahl`, 'Anzahl', 'So viele Ausgaben erscheinen nacheinander hier.', fac?.anzahl)}</div>` : ''}
      </div>`;
    }).join('')}</div>
    ${other.length ? `<p class="gb-hint">Weitere Bosse deiner Sammlung sind auch auf Planeten gesetzt: ${esc(other.join(', '))}.</p>` : ''}
    ${PLANETS.some((pd) => b.planeten[pd.id]?.an) ? '' : '<p class="gb-warn">Er ist überall aus – kein Lauf endet mit diesem Boss.</p>'}`;
  };

  // ------------------------------------------------------------ unten: Speichern und teilen
  const tools = () => {
    const fac = isFactoryBosse();
    return `<h3>Speichern und teilen</h3>
      ${state(fac)}
      <p class="gb-hint">Jede Änderung ist sofort gespeichert (nur in diesem Browser) und wird dabei geprüft: Unbekanntes fällt weg, Zahlen bleiben in ihren Grenzen. Der Text unten enthält die ganze Sammlung.</p>
      <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset"${fac ? ' disabled' : ''}>Zurücksetzen auf Werk</button>
      ${ask('reset', 'Die ganze Boss-Sammlung auf die Werkseinstellung zurücksetzen (nur die Brutmutter Krustula auf allen Planeten)?', 'Ja, zurücksetzen')}
      <h4>Als Text</h4>
      <div class="gb-row"><button type="button" class="gb-btn" data-act="export">Text zeigen</button><button type="button" class="gb-btn" data-act="copy">Kopieren</button><button type="button" class="gb-btn" data-act="import">Text übernehmen</button></div>
      <textarea class="gb-io" data-io rows="6" spellcheck="false" autocomplete="off" aria-label="Boss-Sammlung als Text" placeholder="Hier erscheint der Text – oder füge einen ein und tippe „Text übernehmen“.">${esc(ui.io)}</textarea>`;
  };
  const syncState = () => {
    const st = root.querySelector<HTMLElement>('[data-state]');
    if (!st) return;
    const fac = isFactoryBosse();
    st.classList.toggle('changed', !fac);
    st.innerHTML = `<i aria-hidden="true"></i>${fac ? 'Werkseinstellung' : 'Geändert – gilt ab dem nächsten Lauf'}`;
    root.querySelector<HTMLButtonElement>('[data-act="ask"][data-v="reset"]')?.toggleAttribute('disabled', fac);
  };

  // ------------------------------------------------------------ die Knöpfe unter der Vorschau
  const ctlHtml = (b: BossSet) => {
    const ph = b.phasen[ui.vPhase];
    const has = new Set<string>(ph?.faehigkeiten.map((x) => x.id) ?? []);
    if (ph?.brut.an) has.add('brut');
    if (ph?.heilung.an) has.add('heilen');
    return `<p class="gbo-cap"><b data-label="b.name">${esc(b.name)}</b> · Phase ${ui.vPhase + 1}: <span data-label="p.${ui.vPhase}.name">${esc(ph?.name ?? '')}</span> · ${POSE_NAMES[ui.vPose]}</p>
      <div class="gbo-ctlrow"><span class="gbo-ctl-l">Phase</span><div class="gb-seg gs-seg" role="group" aria-label="Phase in der Vorschau">${b.phasen.map((p, i) => `<button type="button" class="gb-opt${i === ui.vPhase ? ' sel' : ''}" data-act="vphase" data-v="${i}" aria-pressed="${i === ui.vPhase}" title="${esc(p.name)}">${i + 1}</button>`).join('')}</div>
        <button type="button" class="gb-btn gbo-turn${ui.turning ? ' sel' : ''}" data-act="turn" aria-pressed="${ui.turning}">${ui.turning ? 'Dreht sich' : 'Steht still'}</button></div>
      <div class="gbo-poses" role="group" aria-label="Bewegung in der Vorschau">${POSES.map((q) => `<button type="button" class="gbo-pose${q === ui.vPose ? ' sel' : ''}${has.has(q) ? ' in' : ''}" data-act="vpose" data-v="${q}" aria-pressed="${q === ui.vPose}"${has.has(q) ? ` title="kommt in Phase ${ui.vPhase + 1} vor"` : ''}>${POSE_NAMES[q]}</button>`).join('')}</div>`;
  };
  const drawCtl = () => {
    const b = bossNow();
    ui.vPhase = clampN(ui.vPhase, 0, b.phasen.length - 1);
    if (ctl) ctl.innerHTML = ctlHtml(b);
    preview?.show(ui.vPhase, ui.vPose);
    preview?.turn(ui.turning);
  };

  const draw = (tab: string) => {
    const b = bossNow();
    drawCtl();
    return tab === 'phasen' ? phasenHtml(b) : tab === 'pheno' ? phenoHtml(b) : tab === 'planeten' ? planetenHtml(b) : werteHtml(b);
  };

  // ------------------------------------------------------------ ändern: immer eine Kopie, immer über updateBosse
  /** `fn` ändert den bearbeiteten Boss einer Kopie (dazu getippter, noch nicht gespeicherter Text); false, wenn sich nichts änderte */
  const commit = (fn: (dr: BossSet) => void, draw = true): boolean => {
    if (!S || S.stopped) return false;
    const idx = ui.bossIndex;
    const before = JSON.stringify(bossNow());
    const texts = [...pending];
    pending.clear();
    own = true;
    const after = updateBosse((list) => { const dr = list[idx]; if (!dr) return; for (const [k, v] of texts) applyText(dr, k, v); fn(dr); });
    own = false;
    const now = after[Math.min(idx, after.length - 1)] ?? after[0];
    if (!now || JSON.stringify(now) === before) return false;
    clampBoss();
    preview?.sync(now);
    if (draw) S.render(); else syncState();
    return true;
  };
  const phaseIndex = (t: string) => Number(t.split(':')[0]);
  /** einzigartiger Name für eine Kopie oder einen neuen Boss */
  const freshName = (base: string): string => {
    const names = new Set(roster().map((x) => x.name.toLowerCase()));
    if (!names.has(base.toLowerCase())) return base.slice(0, L.name);
    for (let i = 2; i < 99; i++) {
      const tail = ` ${i}`, n = base.slice(0, L.name - tail.length) + tail;
      if (!names.has(n.toLowerCase())) return n;
    }
    return base.slice(0, L.name - 2) + ' 9';
  };
  const withSlot = (mods: readonly ModId[], slot: SlotId, id: string): ModId[] => {
    const by = new Map<SlotId, ModId>();
    for (const m of mods) { const d = modDef(m); if (d) by.set(d.slot, d.id); }
    if (id) by.set(slot, id as ModId); else by.delete(slot);
    return SLOT_IDS.map((s) => by.get(s)).filter((m): m is ModId => !!m);
  };

  const act = (a: string, el: HTMLElement) => {
    if (!S) return;
    const t = el.dataset.t ?? '', v = el.dataset.v ?? '';
    const b = bossNow();
    switch (a) {
      // ---- die Boss-Sammlung
      case 'select-boss': {
        const i = Number(v);
        if (!Number.isInteger(i) || !roster()[i] || i === ui.bossIndex) return;
        if (pending.size) commit(() => {}, false);
        audio.play('pick', 0.6, 1.08);
        ui.bossIndex = i;
        ui.vPhase = 0;
        ui.vPose = 'laufen';
        ui.open = new Set(['ph:0']);
        ui.pick = null;
        pending.clear();
        preview?.sync(bossNow());
        S.render();
        S.say(`„${bossNow().name}“ wird bearbeitet.`, 'good');
        return;
      }
      case 'add-boss': {
        if (roster().length >= L.bosse[1]) { S.refuse(`Höchstens ${L.bosse[1]} Bosse in der Sammlung.`, el); return; }
        if (pending.size) commit(() => {}, false);
        pending.clear();
        audio.play('reveal', 0.4, 1.15);
        const nb = factoryBoss();
        nb.name = freshName('Neuer Boss');
        for (const id of PLANET_IDS) if (nb.planeten[id]) nb.planeten[id].an = false;
        nb.mods = [];
        nb.adds.an = false;
        own = true;
        const after = updateBosse((list) => { list.push(nb); });
        own = false;
        ui.bossIndex = Math.max(0, after.length - 1);
        ui.vPhase = 0; ui.vPose = 'laufen'; ui.open = new Set(['ph:0']); ui.pick = null;
        preview?.sync(bossNow());
        S.spark(el, MINT);
        S.render();
        S.say(`„${nb.name}“ angelegt – wähle im Reiter „Planeten“, wo er auftaucht.`, 'good');
        return;
      }
      case 'dup-boss': {
        if (roster().length >= L.bosse[1]) { S.refuse(`Höchstens ${L.bosse[1]} Bosse in der Sammlung.`, el); return; }
        if (pending.size) commit(() => {}, false);
        pending.clear();
        audio.play('grow', 0.5, 1.12);
        const copySet = JSON.parse(JSON.stringify(b)) as BossSet;
        copySet.name = freshName(`${b.name} Kopie`);
        own = true;
        const after = updateBosse((list) => { list.splice(ui.bossIndex + 1, 0, copySet); });
        own = false;
        ui.bossIndex = Math.min(ui.bossIndex + 1, after.length - 1);
        ui.vPhase = 0; ui.vPose = 'laufen'; ui.open = new Set(['ph:0']); ui.pick = null;
        preview?.sync(bossNow());
        S.spark(el, MINT);
        S.render();
        S.say(`„${copySet.name}“ kopiert – bau die Kopie um, der Original-Boss bleibt, wie er war.`, 'good');
        return;
      }
      // ---- die Vorschau
      case 'vphase': {
        const i = Number(v);
        if (!b.phasen[i]) return;
        audio.play('tap', 0.6, 1 + i * 0.06);
        ui.vPhase = i;
        if (el.closest('[data-pane]')) S.spark(el, RED);
        drawCtl();
        return;
      }
      case 'vpose':
        if (!isPose(v)) return;
        audio.play('tap', 0.6, 1.1);
        ui.vPose = v;
        if (t !== '' && b.phasen[Number(t)]) ui.vPhase = Number(t);
        drawCtl();
        return;
      case 'turn':
        audio.play('tap', 0.5, ui.turning ? 0.9 : 1.1);
        ui.turning = !ui.turning;
        drawCtl();
        return;
      // ---- Karten und Auswahl
      case 'toggle': {
        const opening = !ui.open.has(v);
        audio.play('tap', 0.6, opening ? 1.1 : 0.9);
        if (opening) ui.open.add(v); else ui.open.delete(v);
        ui.pick = null;
        if (opening && v.startsWith('ph:')) ui.vPhase = Number(v.slice(3));
        S.render();
        return;
      }
      case 'pick':
        audio.play('tap', 0.6, 1.1);
        ui.pick = ui.pick === v ? null : v;
        S.render();
        return;
      // ---- Phasen
      case 'add-ph': {
        const n = b.phasen.length;
        if (n >= L.phasen[1]) { S.refuse(`Höchstens ${L.phasen[1]} Phasen.`, el); return; }
        audio.play('reveal', 0.4, 1.2);
        S.spark(el, MINT);
        if (commit((dr) => { dr.phasen.push(blankPhase(n + 1)); }, false)) {
          ui.open.add(`ph:${n}`);
          ui.vPhase = n;
          S.render();
          S.say(`Phase ${n + 1} angelegt – stell ihren Auslöser ein.`, 'good');
        }
        return;
      }
      case 'aus-art': {
        const i = phaseIndex(t);
        const art = v as AusloeserArt;
        if (i < 1 || !b.phasen[i] || !AUSLOESER_ARTEN.includes(art) || b.phasen[i].ausloeser.art === art) return;
        audio.play('pick', 0.5, 1.1);
        commit((dr) => { dr.phasen[i].ausloeser = { art, wert: AUSLOESER_START[art] }; });
        return;
      }
      // ---- Fähigkeiten
      case 'fa-add': {
        const i = phaseIndex(t);
        if (!isFa(v) || !b.phasen[i]) return;
        if (b.phasen[i].faehigkeiten.some((x) => x.id === v)) { S.refuse('Jede Fähigkeit höchstens einmal je Phase.', el); return; }
        audio.play('grow', 0.5, 1.1);
        ui.pick = null;
        ui.vPhase = i; ui.vPose = v;
        commit((dr) => { dr.phasen[i].faehigkeiten.push(blankFaehigkeit(v)); });
        S.say(`${FAEHIGKEITEN[v].name} kommt dazu – ganz unten, also zuletzt.`, 'good');
        return;
      }
      case 'fa-up': case 'fa-down': case 'fa-del': {
        const [si, id] = t.split(':');
        const i = Number(si);
        const list = b.phasen[i]?.faehigkeiten;
        const j = list?.findIndex((x) => x.id === id) ?? -1;
        if (!list || j < 0) return;
        if (a === 'fa-del') {
          audio.play('tap', 0.7, 0.8);
          if (ui.vPose === id) ui.vPose = 'laufen';
          commit((dr) => { dr.phasen[i].faehigkeiten.splice(j, 1); });
          return;
        }
        const k = j + (a === 'fa-up' ? -1 : 1);
        if (k < 0 || k >= list.length) return;
        audio.play('tap', 0.6, a === 'fa-up' ? 1.15 : 0.95);
        commit((dr) => { const l = dr.phasen[i].faehigkeiten; [l[j], l[k]] = [l[k], l[j]]; });
        return;
      }
      // ---- Brut und Heilung
      case 'br-on': {
        const i = phaseIndex(t);
        if (!b.phasen[i]) return;
        const on = b.phasen[i].brut.an;
        audio.play(on ? 'tap' : 'grow', 0.6, on ? 0.9 : 1.1);
        commit((dr) => { dr.phasen[i].brut.an = !on; });
        return;
      }
      case 'br-sp': {
        const i = phaseIndex(t);
        if (!b.phasen[i] || !(SPECIES_IDS as string[]).includes(v)) return;
        audio.play('pick', 0.6, 1.05);
        if (commit((dr) => { dr.phasen[i].brut.sp = v as Species; })) S.spark(el, spColour(v as Species));
        return;
      }
      case 'br-lvl': {
        const i = phaseIndex(t), lv = Number(v);
        if (!b.phasen[i] || ![1, 2, 3].includes(lv)) return;
        audio.play('tap', 0.6, 0.9 + lv * 0.1);
        commit((dr) => { dr.phasen[i].brut.level = lv as Lvl; });
        return;
      }
      case 'h-on': {
        const i = phaseIndex(t);
        if (!b.phasen[i]) return;
        const on = b.phasen[i].heilung.an;
        audio.play(on ? 'tap' : 'heal', 0.6, on ? 0.9 : 1.1);
        commit((dr) => { dr.phasen[i].heilung.an = !on; });
        return;
      }
      case 'h-bed': {
        const i = phaseIndex(t);
        if (!b.phasen[i] || !HEIL_ARTEN.includes(v as HeilBedingung)) return;
        audio.play('pick', 0.5, 1.1);
        commit((dr) => { dr.phasen[i].heilung.bedingung = v as HeilBedingung; });
        return;
      }
      // ---- Phänotyp (sechs Plätze)
      case 'slot': {
        const slot = t as SlotId;
        if (!(SLOT_IDS as readonly string[]).includes(slot)) return;
        if (v && !fitsSlot(slot, v)) return;
        audio.play(v ? 'pick' : 'tap', 0.65, v ? 1.08 : 0.95);
        commit((dr) => { dr.mods = withSlot(dr.mods, slot, v); });
        return;
      }
      case 'pheno-clear':
        if (!b.mods.length) return;
        audio.play('tap', 0.7, 0.85);
        commit((dr) => { dr.mods = []; });
        return;
      // ---- Adds
      case 'adds-on': {
        const on = b.adds.an;
        audio.play(on ? 'tap' : 'grow', 0.6, on ? 0.9 : 1.1);
        commit((dr) => { dr.adds.an = !on; });
        return;
      }
      case 'adds-sp': {
        if (!(SPECIES_IDS as string[]).includes(v)) return;
        audio.play('pick', 0.6, 1.05);
        if (commit((dr) => { dr.adds.sp = v as Species; })) S.spark(el, spColour(v as Species));
        return;
      }
      case 'adds-lvl': {
        const lv = Number(v);
        if (![1, 2, 3].includes(lv)) return;
        audio.play('tap', 0.6, 0.9 + lv * 0.1);
        commit((dr) => { dr.adds.level = lv as Lvl; });
        return;
      }
      // ---- Planeten
      case 'pl-on': {
        const p = b.planeten[t];
        if (!p) return;
        audio.play('tap', 0.7, p.an ? 0.9 : 1.15);
        commit((dr) => { dr.planeten[t].an = !p.an; });
        return;
      }
      // ---- Text
      case 'export':
        audio.play('tap', 0.7);
        ui.io = exportBosse();
        S.render();
        S.say('Der Text der Sammlung steht im Feld – kopieren und aufheben oder weitergeben.', 'good');
        return;
      case 'copy': {
        audio.play('tap', 0.7);
        ui.io = exportBosse();
        S.render();
        const clip = (globalThis.navigator as Navigator | undefined)?.clipboard;
        if (!clip?.writeText) { S.say('Kopieren geht hier nicht – markiere den Text im Feld und kopiere ihn.', 'warn'); return; }
        clip.writeText(ui.io).then(() => { if (S && !S.stopped) S.say('Kopiert.', 'good'); }, () => { if (S && !S.stopped) S.say('Kopieren ging nicht – markiere den Text im Feld und kopiere ihn.', 'warn'); });
        return;
      }
      case 'import': {
        const area = root.querySelector<HTMLTextAreaElement>('[data-io]');
        const text = ui.io.trim();
        if (!text) { S.refuse('Erst einen Text ins Feld einfügen.', area ?? el); return; }
        let parsed: unknown;
        try { parsed = JSON.parse(text); } catch { S.refuse('Das ist kein gültiger Boss-Text – nichts geändert.', area ?? el); return; }
        const single = isObj(parsed) && ['phasen', 'leben', 'name', 'planeten'].some((k) => k in parsed);
        const listIn = Array.isArray(parsed) ? parsed : isObj(parsed) && Array.isArray(parsed.bosse) ? parsed.bosse : null;
        if (!listIn && !single) { S.refuse('Darin steht kein Boss und keine Sammlung – nichts geändert.', area ?? el); return; }
        if (listIn && (!listIn.length || listIn.some((x) => !isObj(x)))) { S.refuse('Die Sammlung enthält keinen gültigen Boss – nichts geändert.', area ?? el); return; }
        pending.clear();
        own = true;
        const clean = importBosse(text);
        own = false;
        clampBoss();
        preview?.sync(bossNow());
        audio.play('reveal', 0.5, 1.1);
        ui.io = exportBosse();
        const rawList = listIn ?? [parsed];
        const same = JSON.stringify(clean) === JSON.stringify(rawList.slice(0, L.bosse[1]));
        S.say(same ? 'Übernommen.' : 'Übernommen und bereinigt: Unbekanntes fiel weg, Zahlen wurden in ihre Grenzen gesetzt.', same ? 'good' : 'warn');
        S.render();
        return;
      }
    }
  };

  const answer = (key: string, el: Element) => {
    if (!S) return;
    if (key === 'reset') {
      audio.play('reveal', 0.5, 0.9);
      pending.clear();
      own = true; resetBosse(); own = false;
      ui.bossIndex = 0; ui.vPhase = 0; ui.open = new Set(['ph:0']); ui.pick = null;
      preview?.sync(bossNow());
      S.spark(el, MINT);
      S.say('Zurück auf der Werkseinstellung: nur noch Krustula.', 'good');
      return;
    }
    if (key.startsWith('del-boss:')) {
      const i = Number(key.slice(9));
      if (roster().length <= 1) { S.refuse('Mindestens ein Boss bleibt in der Sammlung.', el); return; }
      if (!roster()[i]) return;
      audio.play('tap', 0.8, 0.75);
      pending.clear();
      own = true;
      const after = updateBosse((list) => { list.splice(i, 1); });
      own = false;
      if (ui.bossIndex > i) ui.bossIndex--;
      ui.bossIndex = clampN(ui.bossIndex, 0, Math.max(0, after.length - 1));
      ui.vPhase = 0; ui.open = new Set(['ph:0']); ui.pick = null;
      preview?.sync(bossNow());
      S.say('Boss gelöscht.', 'good');
      return;
    }
    if (key.startsWith('del-ph:')) {
      const i = Number(key.slice(7)), b = bossNow();
      if (!b.phasen[i]) return;
      if (b.phasen.length <= L.phasen[0]) { S.refuse(`Mindestens ${L.phasen[0]} Phasen bleiben.`, el); return; }
      audio.play('tap', 0.8, 0.75);
      if (commit((dr) => { dr.phasen.splice(i, 1); }, false)) {
        // die offenen Karten rücken mit
        const open = [...ui.open].map((k) => (k.startsWith('ph:') ? Number(k.slice(3)) : -1)).filter((k) => k >= 0 && k !== i).map((k) => (k > i ? k - 1 : k));
        for (const k of [...ui.open]) if (k.startsWith('ph:')) ui.open.delete(k);
        for (const k of open) ui.open.add(`ph:${k}`);
        if (ui.vPhase >= i && ui.vPhase > 0) ui.vPhase--;
        ui.pick = null;
        S.say(`Phase ${i + 1} entfernt.`, 'good');
      }
    }
  };

  S = seite(root, d, {
    colour: RED,
    icon: ICON.glut(),
    title: 'Bosseditor',
    lead: 'Deine Boss-Sammlung: mehrere Bosse mit eigenen Werten, Phasen, Phänotyp, Adds und Planeten – kopiere einen und bau ihn um. Neue Läufe spielen mit diesem Stand.',
    line: 'Game Master · Bosseditor',
    tabs: [['werte', 'Grundwerte'], ['phasen', 'Phasen'], ['pheno', 'Phänotyp'], ['planeten', 'Planeten']],
    tab: lastTab,
  }, {
    draw,
    tools,
    act,
    answer,
    wert(key) {
      return numOf(bossNow(), key)?.w ?? null;
    },
    setze(key, v) {
      const n = numOf(bossNow(), key);
      if (!n || Math.abs(n.w.v - v) < 1e-9) return false;
      return commit((dr) => n.set(dr, v), false);
    },
    input(el) {
      if (el.matches('[data-io]')) { ui.io = el.value; return; }
      const key = el.dataset.text;
      if (key) pending.set(key, el.value);
    },
    change(el) {
      const key = el.dataset.text;
      if (!key || !S) return;
      pending.delete(key);
      const v = el.value;
      if (key !== 'b.text' && !v.trim()) {
        S.refuse('Ein Name braucht mindestens ein Zeichen.', el);
        el.value = textNow(bossNow(), key);
        return;
      }
      commit((dr) => applyText(dr, key, v), false);
      const now = textNow(bossNow(), key);
      if (el.value !== now) el.value = now;
      for (const lab of root.querySelectorAll<HTMLElement>('[data-label]')) if (lab.dataset.label === key) lab.textContent = now;
      if (key === 'b.name') {
        const card = root.querySelectorAll<HTMLElement>('.gbo-bcard')[ui.bossIndex];
        const nm = card?.querySelector<HTMLElement>('.gb-htxt b');
        if (nm) nm.textContent = now;
      }
      syncState();
    },
    escape() {
      if (!ui.pick) return false;
      ui.pick = null;
      return true;
    },
    tabbed(tab) { lastTab = tab === 'phasen' || tab === 'pheno' || tab === 'planeten' ? tab : 'werte'; ui.pick = null; },
    closing() { if (pending.size) commit(() => {}, false); },
  });
  const page = S;

  // die Vorschau über den Reitern (sie bleibt stehen, wenn die Seite neu zeichnet)
  const hero = document.createElement('section');
  hero.className = 'gb-card gbo-hero';
  hero.setAttribute('aria-label', 'Vorschau');
  hero.innerHTML = `<div class="gbo-stage" data-stage data-act="turn" aria-hidden="true"></div><p class="gbo-note" data-note hidden></p><div class="gbo-ctl" data-ctl></div>`;
  const tabsEl = root.querySelector('.gb-tabs') ?? root.querySelector('[data-pane]');
  tabsEl?.parentElement?.insertBefore(hero, tabsEl);
  ctl = hero.querySelector<HTMLElement>('[data-ctl]');
  const stage = hero.querySelector<HTMLElement>('[data-stage]')!;
  const noteEl = hero.querySelector<HTMLElement>('[data-note]')!;
  const note = (text: string) => { noteEl.textContent = text; noteEl.hidden = false; };
  try { preview = makePreview(stage, bossNow(), note); } catch (e) { console.error('bosseditor: keine Vorschau', e); preview = null; }
  if (!preview) {
    stage.classList.add('gbo-nogl');
    note('Die 3D-Vorschau geht auf diesem Gerät nicht (kein WebGL). Alles andere funktioniert, im Lauf siehst du den Boss.');
  }
  drawCtl();

  // eine Änderung von woanders (z. B. ein Import in einem anderen Teil): neu zeichnen
  const stopListen = onBosse(() => { if (!own && !page.stopped) { clampBoss(); preview?.sync(bossNow()); page.render(); } });

  return () => {
    if (page.stopped) return;
    stopListen();
    page.stop();
    preview?.stop();
    preview = null;
    ctl = null;
    root.classList.remove('gm-beg', 'gm-boss');
    root.style.removeProperty('--c');
  };
}
