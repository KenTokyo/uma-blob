/** Own pictograms with volume (gradient bodies, dark contour, a glint), and little 3D portraits of parts and prey. */
import * as THREE from 'three';
import { frameBlob } from './blobkamera.ts';
import { makeClaw, makeDornenpanzer, makeFeeler, makeGland, makeKlettfuesse, makePlatzkapsel, makeRammfaust, makeShell, makeSpiegelhaut, makeSprungfuesse, makeStachelruecken, makeStirnauge, makeWing, partMaterial } from '../creatures/parts.ts';
import { Beetle } from '../creatures/beetles.ts';
import { BlobView } from '../creatures/blob.ts';
import { SHARED } from '../gfx/shared.ts';
import { BASE_SPECIES, PARTS, type PartId, type Species } from '../game/data.ts';
import { NEUE_ARTEFAKTE } from '../game/erweiterungDaten.ts';
import { farbeFor } from '../game/aliens.ts';
import type { Enemy, Fighter } from '../game/sim.ts';
import { HERO_IDS, type HeroId } from '../game/helden.ts';
import { factoryBlob } from '../game/blobprofile.ts';

let uid = 0;
/** one pictogram: a gradient body with a dark contour (also used by the lobby's symbols, src/ui/lobbyicons.ts) */
export function svg(top: string, bottom: string, body: string, extra = '') {
  const id = `g${uid++}`;
  return `<svg class="ico" viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><g fill="url(#${id})" stroke="#2a0c38" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${body}</g>${extra}</svg>`;
}
export const glint = (d: string) => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2.2" stroke-linecap="round"/>`;

const heart = 'M24 41C10 32 5 25 5 17.5 5 11.5 9.5 7 15 7c4 0 7.2 2.2 9 5.4C25.800 9.200 29 7 33 7c5.500 0 10 4.500 10 10.500C43 25 38 32 24 41Z';

const ICON_BASIS = {
  gear: () => svg('#fff3e2', '#e7b9d8', '<path d="M20.500 5h7l1.2 5.300 3.6 1.500 4.600-2.900 4.900 4.900-2.900 4.600 1.500 3.600 5.300 1.2v7l-5.300 1.200-1.500 3.600 2.900 4.600-4.900 4.900-4.600-2.900-3.600 1.500-1.200 5.300h-7l-1.200-5.300-3.600-1.500-4.600 2.900-4.900-4.900 2.900-4.600-1.500-3.600L3.800 30.200v-7L9.100 22l1.5-3.600-2.9-4.6 4.9-4.900 4.6 2.9 3.600-1.500Z" transform="translate(0 -1.8)"/><circle cx="24" cy="24.800" r="6.5" fill="#6b3a78"/>'),
  helix: () => svg('#ffb0d2', '#ff4f8e', '<path d="M14 4c0 13 20 14 20 20S14 31 14 44M34 4c0 13-20 14-20 20s20 7 20 20" fill="none" stroke="#2a0c38" stroke-width="10"/><path d="M14 4c0 13 20 14 20 20S14 31 14 44M34 4c0 13-20 14-20 20s20 7 20 20" fill="none" stroke="#ff7ab0" stroke-width="5.5"/><path d="M17 11h14M20 17h8M20 31h8M17 37h14" stroke="#ffe6f0" fill="none" stroke-width="3"/>'),
  sprout: () => svg('#d8ff8a', '#4fbf4a', '<path d="M24 44V24" fill="none" stroke-width="5"/><path d="M23 26C9 28 5 18 6 9c12-1 19 5 17 17ZM25 22c0-12 7-18 18-16 0 12-7 19-18 16Z"/>', glint('M11 14c2 4 5 6 8 7M31 15c2-3 4-4 7-4')),
  planet: () => svg('#e7a2ff', '#6e3ac2', '<circle cx="24" cy="24" r="15"/><path d="M5 31c-2-4 6-11 18-15s22-4 23 0-6 11-18 15S6 35 5 31Z" fill="none" stroke="#ffd36e" stroke-width="3.5"/>', glint('M16 17c3-4 8-5 12-4')),
  dna: () => svg('#9ff7ff', '#2f9fe0', '<path d="M14 4c0 13 20 14 20 20S14 31 14 44M34 4c0 13-20 14-20 20s20 7 20 20" fill="none" stroke="#2a0c38" stroke-width="8"/><path d="M14 4c0 13 20 14 20 20S14 31 14 44M34 4c0 13-20 14-20 20s20 7 20 20" fill="none" stroke="#7ee9ff" stroke-width="4"/><path d="M17 11h14M20 17h8M20 31h8M17 37h14" stroke="#fff" fill="none" stroke-width="2.6"/>'),
  heal: () => svg('#ff9db0', '#e8245e', `<path d="${heart}"/><path d="M33 26h6v6h6v6h-6v6h-6v-6h-6v-6h6Z" fill="#6dff9a"/>`, glint('M11 17c0-3 2-5 5-5.500')),
  split: () => svg('#ffc0a0', '#ef5a7a', '<circle cx="24" cy="13" r="9"/><circle cx="11" cy="35" r="8"/><circle cx="37" cy="35" r="8"/><path d="M19 23l-4 4M29 23l4 4M21 36h6" fill="none" stroke="#fff" stroke-width="3"/>', glint('M20 10c1-2 3-3 5-3M8 32l3-2M34 32l3-2')),
  target: () => svg('#fff0c8', '#ff9a52', '<circle cx="24" cy="24" r="17"/><circle cx="24" cy="24" r="10" fill="#5a2260"/><circle cx="24" cy="24" r="4.5" fill="#ff4f6e"/><path d="M24 2v11M24 35v11M2 24h11M35 24h11" stroke="#fff" stroke-width="3.5" fill="none"/>'),
  heart: () => svg('#ffa2b4', '#ef2b62', `<path d="${heart}"/>`, glint('M11 17c0-3 2-5 5-5.500')),
  sword: () => svg('#d8fff0', '#38cfa0', '<path d="M40 4l4 4-22 26-8-8Z"/><path d="M9 24l15 15M12 36l-7 7" stroke-width="5" fill="none" stroke="#ffd36e"/>'),
  haste: () => svg('#ffe18a', '#ff9420', '<path d="M5 8l16 16L5 40v-9l7-7-7-7ZM24 8l19 16-19 16v-9l8-7-8-7Z"/>'),
  shield: () => svg('#bfe4ff', '#4a7ae0', '<path d="M24 4l18 7c0 17-6 27-18 33C12 38 6 28 6 11Z"/>', glint('M13 15l10-4')),
  crit: () => svg('#ffd18a', '#ff5a2a', '<path d="M24 3l5 12 12-5-5 12 10 5-12 4 4 13-11-8-7 10-1-13-14 1 10-9-8-10 13 2Z"/>', '<circle cx="24" cy="24" r="4" fill="#fff6c8"/>'),
  boot: () => svg('#ffcf9a', '#d8742a', '<path d="M12 5h15v18c4 5 17 5 17 13v7H8v-9c3-5 4-10 4-15Z"/><path d="M8 37h36" fill="none"/>', glint('M17 10v9')),
  pause: () => svg('#ffffff', '#f0cbe4', '<rect x="11" y="9" width="9" height="30" rx="4"/><rect x="28" y="9" width="9" height="30" rx="4"/>'),
  play: () => svg('#ffffff', '#f0cbe4', '<path d="M13 8l27 16-27 16Z"/>'),
  tackle: () => svg('#ffb98a', '#f0457a', '<path d="M20 12c12-2 24 5 24 14s-10 15-22 13-15-9-13-16 5-10 11-11Z"/><path d="M3 17h9M2 27h6M5 37h10" fill="none" stroke="#fff" stroke-width="3.5"/>', '<circle cx="31" cy="23" r="3" fill="#2a0c38"/><circle cx="39" cy="24" r="2.5" fill="#2a0c38"/>' + glint('M21 18c3-2 6-2 9-1')),
  sterne: () => svg('#fff6b0', '#ffb020', '<path d="M24 3l6 14 15 1-12 10 4 15-13-8-13 8 4-15L3 18l15-1Z"/>', glint('M20 19l3-7')),
  glut: () => svg('#ffd060', '#f0381c', '<path d="M25 3c2 10 15 14 15 27a16 16 0 0 1-32 0c0-8 5-11 7-17 3 3 4 5 4 8 6-4 7-11 6-18Z"/><path d="M24 25c3 5 8 7 8 12a8 8 0 0 1-16 0c0-5 5-7 8-12Z" fill="#ffe78a" stroke="none"/>'),
  zeit: () => svg('#d8f6ff', '#4aa8f0', '<circle cx="24" cy="25" r="18"/><path d="M24 14v11l8 5" fill="none" stroke="#fff" stroke-width="4"/>', glint('M12 18c2-4 5-6 8-7')),
  kraft: () => svg('#ffe08a', '#ff8a1c', '<path d="M27 3L9 27h12l-3 18 21-27H27Z"/>', glint('M24 11l-8 11')),
  tempo: () => ICON.haste(),
  leben: () => ICON.heart(),
  krit: () => ICON.crit(),
};

/** die Holo-Zeichen; für die 20 neuen Artefakte gibt es je ein farbiges Ringzeichen (Gespräch 2) */
export const ICON = ICON_BASIS as typeof ICON_BASIS & Record<string, () => string>;
for (const [id, a] of Object.entries(NEUE_ARTEFAKTE)) ICON[id] = () => svg(a.colour, '#3a1640', '<circle cx="24" cy="24" r="15" fill="none" stroke-width="5"/><circle cx="24" cy="24" r="6"/>', glint('M14 17c3-4 7-6 11-6'));

export interface Portraits {
  part: Record<PartId, string>; species: Record<Species, string>; hero: string; heroWith(parts: Map<PartId, number>): string;
  /** Runde 4: der Held im eigenen Look mit seinen sichtbaren Mutationen (für Porträt und Charakterinventar); gecacht */
  heroLook?: (hero: HeroId, parts: Map<PartId, number>) => string;
  /** the chosen playable blob in its own colours and shape (for the lobby profile) */
  heroes?: Partial<Record<HeroId, string>>;
  /** the picture of a species with the changes of the alien workshop on it (at factory size, shown in the workshop only) */
  /** `style`: the Nippelzwicker's variant choice and colour choice (step 3); "gemischt" shows the standard look */
  speciesWith(sp: Species, mods: readonly string[] | undefined, flies: boolean, style?: { variant?: string; farbe?: string }): string;
}

/** a small camera that renders one thing onto a see-through picture */
function studio(renderer: THREE.WebGLRenderer) {
  const SIZE = 256;
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 });
  const buf = new Uint8Array(SIZE * SIZE * 4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
  const shoot = (object: THREE.Object3D, yaw: number, pitch: number, fit = 1, visualBox?: THREE.Box3) => {
    const scene = new THREE.Scene();
    scene.add(object);
    const direction = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const box = new THREE.Box3();
    if (visualBox) {
      frameBlob(camera, visualBox, direction);
    } else {
      object.updateMatrixWorld(true);
      object.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible || !m.layers.test(camera.layers)) return;
        m.geometry.computeBoundingBox();
        box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld));
      });
      const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
      const r = Math.max(s.x, s.y, s.z) * 0.5 * fit;
      const d = (r / Math.tan((camera.fov * Math.PI) / 360)) * 1.12;
      camera.position.copy(direction).multiplyScalar(d).add(c);
      camera.lookAt(c);
    }
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, buf);
    const img = ctx.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) img.data.set(buf.subarray((SIZE - 1 - y) * SIZE * 4, (SIZE - y) * SIZE * 4), y * SIZE * 4);
    ctx.putImageData(img, 0, 0);
    scene.remove(object);
    return canvas.toDataURL('image/png');
  };

  const done = () => { renderer.setRenderTarget(null); target.dispose(); };
  return { shoot, done };
}

function blobShot(shoot: ReturnType<typeof studio>['shoot'], parts: Map<PartId, number>, hero: HeroId | null = null) {
  const blob = hero ? new BlobView(factoryBlob(), hero) : new BlobView();
  blob.setParts(parts);
  const fake = { x: 0, z: 0, r: 0.72, yaw: 0, hp: 1, max: 1, body: null, overlays: [] } as unknown as Fighter;
  for (let i = 0; i < 45; i++) blob.update(1 / 30, fake, false, null, 0);
  return shoot(blob.group, 0.35, 0.36, 1, blob.visualBox());
}

/** how close the picture of a kind is (the Nippelzwicker's long arms would make its head tiny: its arms may touch the edge) */
const FIT: Record<Species, number> = Object.fromEntries(Object.keys(BASE_SPECIES).map((sp) => [sp, sp === 'nippel' ? 0.74 : 0.86])) as Record<Species, number>;

/** render each part and each kind once into a small picture */
export function portraits(renderer: THREE.WebGLRenderer): Portraits {
  const { shoot, done } = studio(renderer);
  const time = SHARED.uTime.value;
  const mat = partMaterial();
  const claws = new THREE.Group();
  for (const s of [-1, 1]) {
    const c = makeClaw(mat, s);
    c.root.position.x = s * 0.12;
    c.root.rotation.y = -s * 0.25;
    c.upper.rotation.x = -0.55; c.lower.rotation.x = 0.35;
    claws.add(c.root);
  }
  const wings = new THREE.Group();
  for (const [s, back] of [[-1, false], [1, false], [-1, true], [1, true]] as const) {
    const w = makeWing(s, back);
    w.pivot.children[0].children[0].rotation.x = 0;
    w.pivot.position.x = s * 0.05;
    wings.add(w.pivot);
  }
  const feelers = new THREE.Group();
  for (const s of [-1, 1]) { const f = makeFeeler(mat, s); f.root.position.x = s * 0.1; feelers.add(f.root); }
  const shell = makeShell(mat, 2);
  const gland = makeGland(mat);

  const part = {
    tackle: '',
    schere: shoot(claws, 0.15, 0.75, 0.9),
    fluegel: shoot(wings, 0, 0.05, 0.92),
    panzer: shoot(shell, 0.7, 0.55, 0.88),
    sporen: shoot(gland, 0.75, 0.25, 0.95),
    fuehler: shoot(feelers, 0.15, 0.15, 0.95),
    // Auftrag 004: pictures of the new mutations (own model each)
    stirnauge: shoot(makeStirnauge(mat), 0.28, 0.16, 0.95),
    dornenpanzer: shoot(makeDornenpanzer(mat, 3), 0.35, 0.42, 0.88),
    spiegelhaut: shoot(makeSpiegelhaut(mat, 3), Math.PI + 0.22, 0.34, 0.92),
    rammfaust: shoot(makeRammfaust(mat, 3), 0.55, 0.24, 0.92),
    stachelruecken: shoot(makeStachelruecken(mat, 3), Math.PI + 0.28, 0.28, 0.9),
    klettfuesse: shoot(makeKlettfuesse(mat, 3), 0.3, 0.34, 0.95),
    sprungfuesse: shoot(makeSprungfuesse(mat, 3), 0.32, 0.22, 0.92),
    platzkapsel: shoot(makePlatzkapsel(mat, 3), 0.48, 0.3, 0.92),
  } as Record<PartId, string>;
  part.schimmerfluegel = part.fluegel; part.schimmerbeine = part.klettfuesse; part.schimmerfuehler = part.fuehler;
  // Gespräch 2: die 50 neuen Mutationen zeigen das Bild ihres geliehenen Verhaltens (passiv: Stirnauge)
  for (const id of Object.keys(PARTS) as PartId[]) {
    if (part[id]) continue;
    const art = PARTS[id].art;
    part[id] = art && art !== 'passiv' && part[art as PartId] ? part[art as PartId] : part.stirnauge;
  }

  const hero = blobShot(shoot, new Map());
  part.tackle = hero;
  const heroes = {} as Record<HeroId, string>;
  for (const id of HERO_IDS) heroes[id] = blobShot(shoot, new Map(), id);

  const species = {} as Record<Species, string>;
  for (const sp of Object.keys(BASE_SPECIES) as Species[]) {
    // the pictures always show the factory look, whatever the workshop has changed
    const e = { id: 1, sp, def: BASE_SPECIES[sp], r: BASE_SPECIES[sp].r, x: 0, z: 0, yaw: 0, level: 1, dummy: false, state: 'idle', t: 0, speedNow: 0 } as unknown as Enemy;
    const b = new Beetle(e);
    for (let i = 0; i < 30; i++) b.update(1 / 30, e, 0.4);
    b.group.position.set(0, 0, 0);
    species[sp] = shoot(b.group, 0.55, 0.42, FIT[sp]);
  }
  SHARED.uTime.value = time;
  done();
  const heroWith = (parts: Map<PartId, number>) => {
    const s = studio(renderer), t = SHARED.uTime.value;
    const url = blobShot(s.shoot, parts);
    s.done();
    SHARED.uTime.value = t;
    return url;
  };
  // Runde 4: ein Held mit seinen Mutationen (Porträt unten links, großes Bild im Charakterinventar) – nach Look/Mutationen gecacht
  const heldBilder = new Map<string, string>();
  const heroLook = (hero: HeroId, parts: Map<PartId, number>) => {
    const key = `${hero}|${[...parts].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([p, l]) => `${p}${l}`).join(',')}`;
    let url = heldBilder.get(key);
    if (!url) {
      const s = studio(renderer), t = SHARED.uTime.value;
      url = blobShot(s.shoot, parts, hero);
      s.done();
      SHARED.uTime.value = t;
      if (heldBilder.size > 36) heldBilder.delete(heldBilder.keys().next().value!);
      heldBilder.set(key, url);
    }
    return url;
  };
  // the workshop's pictures: one small shot per look, kept for the next time (a few hundred bytes of key, a few KB of picture)
  const worn = new Map<string, string>();
  const speciesWith = (sp: Species, mods: readonly string[] | undefined, flies: boolean, style: { variant?: string; farbe?: string } = {}) => {
    const variant = style.variant === 'hypnose' || style.variant === 'blutung' || style.variant === 'elite' ? style.variant : null;
    const plain = !variant && farbeFor(style.farbe) === farbeFor(undefined);
    // the factory look (for the Nippelzwicker that is its own traits in their slots)
    if (plain && (mods ?? []).join() === (BASE_SPECIES[sp].mods ?? []).join() && flies === !!BASE_SPECIES[sp].flies) return species[sp];
    const key = `${sp}|${mods?.join(',') ?? ''}|${flies ? 1 : 0}|${variant ?? ''}|${farbeFor(style.farbe)}`;
    let url = worn.get(key);
    if (!url) {
      const def = { ...BASE_SPECIES[sp], mods, flies, farbe: style.farbe };
      const e = { id: 1, sp, def, r: def.r, x: 0, z: 0, yaw: 0, level: 1, dummy: false, state: 'idle', t: 0, speedNow: 0, variant } as unknown as Enemy;
      const s = studio(renderer), t = SHARED.uTime.value;
      const b = new Beetle(e);
      for (let i = 0; i < 30; i++) b.update(1 / 30, e, 0.4);
      b.group.position.set(0, 0, 0);
      url = s.shoot(b.group, 0.55, 0.42, FIT[sp]);
      s.done();
      SHARED.uTime.value = t;
      if (worn.size > 80) worn.delete(worn.keys().next().value!);
      worn.set(key, url);
    }
    return url;
  };
  return { part, species, hero, heroWith, heroLook, heroes, speciesWith };
}
