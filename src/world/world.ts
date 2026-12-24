/** The world of the level that plays (Gespräch 8, Schritt 2): ground, props, their standing lights, a map's water and secrets – built for the live
 * src/game/layout.ts and rebuilt when the level changes (`ensure()` compares `LAYOUT_KEY`).
 *
 * - `group` holds everything built here; the Pond and the Caterpillar are NOT in it (game.ts keeps them and hangs them in itself), but a rebuild
 *   calls their `relayout()`.
 * - Everything the build made (geometries, materials, textures, the painted render target) is listed and freed on the next build / `dispose()`.
 *   Shared things (SHARED uniforms, the shadow textures handed in, the template shapes of src/gfx/builder.ts) are never freed.
 * - `renderer === null` works (Node, no WebGL): the ground is not painted then (a small plain texture instead).
 * - After a rebuild the static shadow has to be drawn again (game.ts: `GROUND` is set in place to the new rectangle); the planet's colour on the
 *   ground (`uTint` / `uTintK`) is carried over to the new ground.
 * - Gespräch 11: the look comes from the planet's theme (src/world/themen/): `setPlanet(id)` picks it and rebuilds when the theme or the level
 *   changed (one build, not two). Ground painting, things, lights and the water's look (also the Pond's) are the theme's; the level is not. */
import * as THREE from 'three';
import { makeGlows } from '../gfx/fx.ts';
import { LAYOUT_KEY } from '../game/layout.ts';
import { makeGround, type Owned } from './ground.ts';
import type { Glow } from './props.ts';
import { buildSecrets } from './secrets.ts';
import { makeWater } from './water.ts';
import { themaFuer, type Thema } from './themen/index.ts';
import { urzeitSchicht } from './urzeit/index.ts';
import type { Caterpillar } from './caterpillar.ts';
import type { Pond } from './pond.ts';

type Disposable = Owned & object;
const isGeometry = (o: Disposable): o is THREE.BufferGeometry => (o as THREE.BufferGeometry).isBufferGeometry === true;
const isMaterial = (o: Disposable): o is THREE.Material => (o as THREE.Material).isMaterial === true;

export class World {
  readonly group = new THREE.Group();
  /** the current ground (game.ts sets uTint / uTintK on its material) */
  ground!: THREE.Mesh;
  /** the secrets of the level: id → its object (`userData.secretId`; an empty Object3D for the invisible ones) */
  secrets = new Map<string, THREE.Object3D>();
  /** LAYOUT_KEY of the last build */
  key = '';
  /** Gespräch 11: the theme the world is painted in (`setPlanet`); `builtThema` = the one of the last build */
  thema: Thema = themaFuer(null);
  private builtThema: Thema | null = null;
  /** the parts of the last build (for looking at them; they belong to `group`) */
  parts: { props: THREE.Group; glows: THREE.Group; water: THREE.Mesh | null; secrets: THREE.Group } | null = null;
  private owned = new Set<Disposable>();
  /** the standing lights of the last build in makeGlows' order, and which of them belong to which secret (Schritt 3) */
  private glowList: Glow[] = [];
  private secretGlows = new Map<string, Glow[]>();
  private readonly renderer: THREE.WebGLRenderer | null;
  private readonly shadowS: THREE.Texture;
  private readonly rectS: THREE.Vector4;
  private readonly shadowD: THREE.Texture;
  private readonly rectD: THREE.Vector4;
  private readonly pond: Pond;
  private readonly caterpillar: Caterpillar;

  constructor(renderer: THREE.WebGLRenderer | null, shadowS: THREE.Texture, rectS: THREE.Vector4, shadowD: THREE.Texture, rectD: THREE.Vector4, pond: Pond, caterpillar: Caterpillar) {
    this.renderer = renderer;
    this.shadowS = shadowS; this.rectS = rectS; this.shadowD = shadowD; this.rectD = rectD;
    this.pond = pond; this.caterpillar = caterpillar;
    this.group.name = 'world';
    this.build();
  }

  /** Gespräch 11: the planet that plays (its theme, src/world/themen/index.ts `themaFuer`); rebuilds when the theme or the level changed
   * since the last build – true = rebuilt. Call it where `ensure()` was called (it does both). */
  setPlanet(planet: string | null | undefined): boolean {
    this.thema = themaFuer(planet);
    return this.ensure();
  }

  /** a theme that paints its own ground: the planet's old recolour (`uTintK`) stays off, `k` otherwise (game.ts `look()`) */
  tintK(k: number): number { return this.thema.boden ? 0 : k; }

  /** rebuild when the level (or the theme, `setPlanet`) changed since the last build; true = rebuilt */
  ensure(): boolean {
    if (LAYOUT_KEY === this.key && this.thema === this.builtThema) return false;
    // the planet's colour stays on the new ground
    const u = (this.ground?.material as THREE.ShaderMaterial | undefined)?.uniforms;
    const tint = u ? { c: (u.uTint.value as THREE.Color).clone(), k: u.uTintK.value as number } : null;
    this.dispose();
    this.build();
    if (tint) {
      const n = (this.ground.material as THREE.ShaderMaterial).uniforms;
      (n.uTint.value as THREE.Color).copy(tint.c);
      n.uTintK.value = tint.k;
    }
    return true;
  }

  private build() {
    const own: Owned[] = [];
    const thema = this.thema;
    const ground = makeGround(this.renderer, this.shadowS, this.rectS, this.shadowD, this.rectD, thema, own);
    ground.name = 'ground';
    const props = thema.gegenstaende();
    props.group.name = 'props';
    // Gespräch 6: the prehistoric layer over every theme (src/world/urzeit/); its lights go BEHIND the others (the secrets' places stay)
    const urzeit = urzeitSchicht(thema.id);
    const secrets = buildSecrets();
    const glowList = [...props.glows, ...secrets.glows, ...urzeit.glows];
    const glows = makeGlows(glowList);
    glows.name = 'glows';
    const water = makeWater(own, thema.wasser);
    this.group.add(ground, props.group, urzeit.group, glows, secrets.group);
    if (water) this.group.add(water);
    // what the build made: the listed textures / targets and every mesh's geometry and material
    for (const o of own) this.owned.add(o as Disposable);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      this.owned.add(m.geometry);
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) this.owned.add(mat);
    });
    this.ground = ground;
    this.secrets = secrets.map;
    this.glowList = glowList;
    this.secretGlows = secrets.glowsOf;
    this.parts = { props: props.group, glows, water, secrets: secrets.group };
    this.key = LAYOUT_KEY;
    this.builtThema = thema;
    this.pond.setLook(thema.wasser);
    this.pond.relayout();
    this.caterpillar.relayout();
  }

  /** free everything this world built (the group is empty afterwards); gives back how many geometries, materials and textures / render targets */
  dispose(): number {
    let n = 0;
    for (const o of this.owned) { o.dispose(); n++; }
    this.owned.clear();
    this.group.clear();
    this.secrets = new Map();
    this.glowList = [];
    this.secretGlows = new Map();
    this.parts = null;
    this.key = '';
    this.builtThema = null;
    return n;
  }

  /** Gespräch 8, Schritt 3: a found secret goes away (its shape and its standing lights); `on` brings it back (a new run on the same level) */
  showSecret(id: string, on: boolean) {
    const o = this.secrets.get(id);
    if (o) o.visible = on;
    const mine = this.secretGlows.get(id);
    const meshes = this.parts?.glows.children as THREE.Mesh[] | undefined;
    if (!mine?.length || !meshes) return;
    // makeGlows: [0] every light, [1] the pools of those with `pool` > 0 – the same order as the list
    const pooled = this.glowList.filter((g) => g.pool > 0);
    const paint = (m: THREE.Mesh | undefined, i: number, g: Glow) => {
      const a = m?.geometry.getAttribute('iColor') as THREE.BufferAttribute | undefined;
      if (!a || i < 0 || i >= a.count) return;
      if (on) a.setXYZ(i, g.colour.r, g.colour.g, g.colour.b); else a.setXYZ(i, 0, 0, 0);
      a.needsUpdate = true;
    };
    for (const g of mine) {
      paint(meshes[0], this.glowList.indexOf(g), g);
      if (g.pool > 0) paint(meshes[1], pooled.indexOf(g), g);
    }
  }

  /** every secret back in sight (a new run on the same level) */
  showAllSecrets() { for (const id of this.secrets.keys()) this.showSecret(id, true); }

  /** what lives now (made by the last build and not yet freed) */
  stats(): { geometries: number; materials: number; textures: number } {
    const s = { geometries: 0, materials: 0, textures: 0 };
    for (const o of this.owned) {
      if (isGeometry(o)) s.geometries++;
      else if (isMaterial(o)) s.materials++;
      else s.textures++;
    }
    return s;
  }
}
