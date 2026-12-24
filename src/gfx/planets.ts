/** The planets of the start lobby as one small scene: every planet of `PLANETS` stands in it as a body (ball, clouds, ring, moons, halo with a dark outline),
 * and a carousel flies the chosen one to the middle. No page, no renderer in here – the scene can be built, stepped and counted in Node, and
 * src/ui/lobby3d.ts draws it on the stage with its own small canvas.
 *
 * What moves (everything is one spring or one angle, nothing is made of garbage):
 *   - the carousel: `pos` follows `target` like a soft spring, so the old planet flies out to one side while turning faster and the new one flies in from
 *     the other, rolls into the middle and settles with a small bounce; a finger on the planet pulls the carousel along (`dragBy`) and lets go (`endDrag`),
 *   - each ball turns on its own tilted axis, its clouds a little differently, its moons go round on tilted paths,
 *   - a finger or mouse turns the ball a little too (`yawOff`/`pitchOff`), which springs back with a wobble; a tap makes it hop (`poke`).
 * The look is made by src/gfx/planetshaders.ts. */
import * as THREE from 'three';
import { LIGHT } from './shared.ts';
import { BODY_VS, CLOUD_FS, HALO_FS, HALO_VS, KIND_ID, RING_FS, SURFACE_FS, type KindName } from './planetshaders.ts';
import { ATMO_FS, ATMO_VS, DETAIL_FS, DETAIL_VS, makePlanetDetail } from './planetdetail.ts';
import type { MoonDef, PlanetDef, PlanetWorld } from '../ui/lobbydata.ts';

/** vertical field of view (degrees): narrow, so the balls look round and the ring only leans a little */
const FOV = 24;
/** the camera is set so a plain ball (with its glow) is this many radii wide across the free band; the real size of each planet is then fitted
 * with its ring and moons (see `fit`) */
const FIT = 1.95;
/** how far a neighbour waits outside the picture while the carousel stands (planet radii) */
const WAIT = 0.6;
/** Reference half-height in planet radii for the camera, before fitting the full halo. */
const GLOW_Y = 1.45;
const HALO_RADIUS = 1.62; // HALO_FS fades out at 1 + 0.62 radii
/** The bob is in world units, the hop scales the whole body. Repeated taps can stack spring impulses. */
const BOB = 0.035, HOP_RANGE = 0.08;
/** the biggest a planet is drawn compared with the plain ball */
const UNIT_MAX = 1.25;

export interface StageView {
  /** the canvas, in CSS pixels */
  w: number; h: number;
  /** the part of it the planet may use (between the two arrows, above the dots) */
  x0: number; x1: number; y0: number; y1: number;
}

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const Q = new THREE.Quaternion();
const rad = (deg: number) => THREE.MathUtils.degToRad(deg);
const wrap = (x: number, n: number) => x - n * Math.round(x / n);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** where on a ball a feature stands (lon 0 faces the player when the ball has not turned) */
export const spotDir = (lon: number, lat: number, out = new THREE.Vector3()) => out.set(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));

type U<T> = { value: T };
interface Shared {
  uTime: U<number>;
  uLight: U<THREE.Vector3>;
}

/** what a body needs to know about its planet in every one of its shaders */
interface BodyUniforms {
  uLock: U<number>;
  uCenter: U<THREE.Vector3>;
  uRadius: U<number>;
  uRingN: U<THREE.Vector3>;
  uRingR: U<THREE.Vector2>;
}

interface Moon {
  def: MoonDef;
  mesh: THREE.Mesh;
  halo: THREE.Mesh;
}

export interface Body {
  readonly def: PlanetDef;
  readonly root: THREE.Group;
  readonly roll: THREE.Group;
  readonly lean: THREE.Group;
  readonly spin: THREE.Group;
  readonly cloudSpin: THREE.Group | null;
  readonly surface: THREE.Mesh;
  readonly clouds: THREE.Mesh | null;
  readonly ring: THREE.Mesh | null;
  readonly halo: THREE.Mesh;
  /** Gespräch 11 (Fassung 65): gemalte Miniaturen auf der Oberfläche und weicher Atmosphären-Saum (nur in der Nahansicht sichtbar) */
  readonly detail: THREE.Mesh;
  readonly detailMat: THREE.ShaderMaterial;
  readonly atmo: THREE.Mesh;
  readonly atmoMat: THREE.ShaderMaterial;
  readonly moons: Moon[];
  readonly uniforms: BodyUniforms;
  /** how big the planet is drawn (a factor on the plain ball), so that its ring and moons fit the free band of the stage */
  unit: number;
  /** the turn of the ball and of its clouds (radians) */
  angle: number;
  cloudAngle: number;
  /** extra turning that dies away (after a fly-by or a poke) */
  boost: number;
  /** how far the planet is locked: 1 grey and cold, 0 in colour (it moves softly when the state changes) */
  lock: number;
}

const col = (hex: string) => new THREE.Color(hex);
const zero = () => new THREE.Color(0, 0, 0);

/** how far a planet reaches from its middle, in its own radii: the ring's edge or the farthest moon */
export function reach(w: PlanetWorld): number {
  let r = 1.32;
  if (w.ring) r = Math.max(r, w.ring.outer * 1.02);
  for (const m of w.moons) r = Math.max(r, (m.orbit + m.size) * 0.94);
  return r;
}

/** the colours and directions a surface of this kind reads (uT0..uT5, uV0..uV2) */
function surfaceUniforms(kind: KindName, w: PlanetWorld, tones?: readonly string[]) {
  const t = tones ?? w.tones;
  const u: Record<string, U<THREE.Color | THREE.Vector3>> = {};
  for (let i = 0; i < 6; i++) u[`uT${i}`] = { value: i < t.length ? col(t[i]) : zero() };
  u.uV0 = { value: new THREE.Vector3(0, 0, 1) };
  u.uV1 = { value: zero() };
  u.uV2 = { value: zero() };
  if (kind === 'moos' && w.spot) {
    u.uV0 = { value: spotDir(w.spot.lon, w.spot.lat) };
    u.uV1 = { value: col(w.extra[0]) };
    u.uV2 = { value: col(w.extra[1]) };
  } else if (kind === 'eis') {
    u.uV0 = { value: col(w.extra[0]) };
  } else if (kind === 'gas' && w.spot) {
    const s = spotDir(w.spot.lon, w.spot.lat);
    const east = new THREE.Vector3(0, 1, 0).cross(s).normalize();
    u.uV0 = { value: s };
    u.uV1 = { value: east };
    u.uV2 = { value: s.clone().cross(east) };
  }
  return u;
}

/** the points (in planet radii, in the planet's frame after its roll and lean) that must stay in the picture: `core` is the ball with its glow and the edge of
 * the ring, `moons` every moon along its whole path with its own size (they may reach a little further out than the rest: a small moon over the glass of an arrow is fine) */
export function silhouette(w: PlanetWorld, pitch = 0): { core: THREE.Vector3[]; moons: THREE.Vector3[] } {
  const core: THREE.Vector3[] = [], moons: THREE.Vector3[] = [];
  const tilt = (v: THREE.Vector3) => v.applyAxisAngle(AXIS_X, w.lean + pitch).applyAxisAngle(AXIS_Z, w.roll);
  for (const [x, y] of [[HALO_RADIUS, 0], [-HALO_RADIUS, 0], [0, HALO_RADIUS], [0, -HALO_RADIUS]]) core.push(new THREE.Vector3(x, y, 0));
  // Circumscribe each orbit so the arcs between samples are also inside the fitted polygon.
  if (w.ring) {
    const outer = w.ring.outer / Math.cos(Math.PI / 48);
    for (let t = 0; t < 48; t++) {
      const a = (t / 48) * Math.PI * 2;
      core.push(tilt(new THREE.Vector3(Math.cos(a) * outer, 0, Math.sin(a) * outer)));
    }
  }
  for (const m of w.moons) {
    const orbit = m.orbit / Math.cos(Math.PI / 36);
    const c = Math.cos(m.tilt), s = Math.sin(m.tilt);
    for (let t = 0; t < 36; t++) {
      const a = (t / 36) * Math.PI * 2;
      const px = Math.cos(a) * orbit, pz = Math.sin(a) * orbit;
      const at = tilt(new THREE.Vector3(px, -pz * s, pz * c));
      const r = m.size * HALO_RADIUS;
      moons.push(new THREE.Vector3(at.x + r, at.y, at.z), new THREE.Vector3(at.x - r, at.y, at.z),
        new THREE.Vector3(at.x, at.y + r, at.z), new THREE.Vector3(at.x, at.y - r, at.z));
    }
  }
  return { core, moons };
}

export class PlanetStage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  readonly bodies: Body[] = [];
  /** the planet that is chosen (an index into the defs) */
  index = 0;
  /** the clock of the shaders and the motion */
  readonly shared: Shared = { uTime: { value: 0 }, uLight: { value: LIGHT } };
  /** less motion: slower turning, no wobble */
  calm = false;
  view: StageView = { w: 300, h: 200, x0: 0, x1: 300, y0: 0, y1: 200 };

  private n: number;
  /** the carousel: `pos` follows `target` (both count on without wrapping, so the arrows can run round) */
  private target = 0;
  private pos = 0;
  private vel = 0;
  /** how far a finger has pulled the carousel (in places) */
  private pull = 0;
  private held = false;
  private settled = true;
  /** the little hop when a planet arrives or is tapped */
  private hop = 1;
  private hopV = 0;
  /** the turn the finger gives, and the lean it gives; both spring back */
  private yawOff = 0;
  private yawV = 0;
  private pitchOff = 0;
  private pitchV = 0;
  /** extra turn left when a station point is chosen (radians, eases out) */
  private turnLeft = 0;
  /** Gespräch 11 (Fassung 62): interaktiver Globus in der Planetenansicht – freie Drehung um y/x, automatisch zur Station */
  private globe = false;
  private globeYaw = 0;
  private globeYawTo = 0;
  private globePitch = 0;
  private globePitchTo = 0;
  /** Fassung 64: Nahansicht-Ziel (Durchmesser in CSS-Pixeln), weiche Ausblendung (0 = Weit, 1 = Nah), Trägheit und 0,7-s-Drehung */
  private globeDiam = 0;
  private globeBlend = 0;
  private globeHeld = false;
  private globeVX = 0;
  private globeVY = 0;
  private globeAnim: { t: number; dur: number; y0: number; y1: number; p0: number; p1: number } | null = null;
  private readonly pv = new THREE.Vector3();
  private readonly pn = new THREE.Vector3();
  private readonly pc = new THREE.Vector3();
  private readonly pcenter = new THREE.Vector3();
  /** where the middle of the planet stands on the stage (world units) and how wide the picture is */
  private origin = new THREE.Vector3();
  private halfW = 4;
  private rpx = 80;
  private geo: { ball: THREE.SphereGeometry; moon: THREE.SphereGeometry; plane: THREE.PlaneGeometry };
  private rings: THREE.BufferGeometry[] = [];
  private details: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor(defs: readonly PlanetDef[]) {
    this.n = defs.length;
    this.geo = { ball: new THREE.SphereGeometry(1, 64, 44), moon: new THREE.SphereGeometry(1, 36, 26), plane: new THREE.PlaneGeometry(2, 2) };
    for (const def of defs) this.bodies.push(this.build(def));
    this.setView(this.view);
    this.update(0);
  }

  // ------------------------------------------------------------------ building
  private surfaceMaterial(kind: KindName, world: PlanetWorld, bu: BodyUniforms, seed: number, airK: number, tones?: readonly string[]) {
    const m = new THREE.ShaderMaterial({
      defines: { KIND: KIND_ID[kind] },
      uniforms: {
        ...this.shared,
        ...surfaceUniforms(kind, world, tones),
        uAir: { value: col(world.air) },
        uAirK: { value: airK },
        uLock: bu.uLock, uSeed: { value: seed }, uRadius: bu.uRadius, uCenter: bu.uCenter, uRingN: bu.uRingN, uRingR: bu.uRingR,
      },
      vertexShader: BODY_VS, fragmentShader: SURFACE_FS,
    });
    this.materials.push(m);
    return m;
  }

  private haloMaterial(color: string, extent: number, power: number, outline: number, bu: BodyUniforms) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uGlow: { value: col(color) }, uExtent: { value: extent }, uPower: { value: power }, uOutline: { value: outline }, uLock: bu.uLock },
      vertexShader: HALO_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false,
    });
    this.materials.push(m);
    return m;
  }

  private build(def: PlanetDef): Body {
    const w = def.world;
    const bu: BodyUniforms = {
      uLock: { value: def.open ? 0 : 1 }, uCenter: { value: new THREE.Vector3() }, uRadius: { value: 1 },
      uRingN: { value: new THREE.Vector3(0, 1, 0) }, uRingR: { value: new THREE.Vector2(0, 0) },
    };
    const root = new THREE.Group();
    root.name = def.id;
    const roll = new THREE.Group();
    roll.rotation.z = w.roll;
    const lean = new THREE.Group();
    lean.rotation.x = w.lean;
    const spin = new THREE.Group();
    roll.add(lean);
    lean.add(spin);
    root.add(roll);

    const surface = new THREE.Mesh(this.geo.ball, this.surfaceMaterial(w.kind, w, bu, w.seed, w.airK));
    surface.name = 'surface';
    spin.add(surface);

    // Fassung 65: Miniaturen als ein Stück je Planet, fest auf der Kugel verankert; am Horizont flach auslaufend (DETAIL_VS), weich eingeblendet
    const detailMat = new THREE.ShaderMaterial({
      uniforms: { ...this.shared, uBlend: { value: 0 }, uLock: bu.uLock },
      vertexShader: DETAIL_VS, fragmentShader: DETAIL_FS, transparent: true, depthWrite: true,
    });
    this.materials.push(detailMat);
    const detailGeo = makePlanetDetail(w);
    this.details.push(detailGeo);
    const detail = new THREE.Mesh(detailGeo, detailMat);
    detail.name = 'detail';
    detail.visible = false;
    detail.frustumCulled = false;
    detail.renderOrder = 2;
    spin.add(detail);

    // weicher Atmosphären-Saum der Kugel (nur Nahansicht): additiv, hauchdünn, in der Luftfarbe des Planeten
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: { ...this.shared, uAir: { value: col(w.air) }, uBlend: { value: 0 }, uLock: bu.uLock },
      vertexShader: ATMO_VS, fragmentShader: ATMO_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.materials.push(atmoMat);
    const atmo = new THREE.Mesh(this.geo.ball, atmoMat);
    atmo.name = 'atmo';
    atmo.scale.setScalar(1.012);
    atmo.visible = false;
    atmo.frustumCulled = false;
    atmo.renderOrder = 4;
    root.add(atmo);

    let clouds: THREE.Mesh | null = null;
    let cloudSpin: THREE.Group | null = null;
    if (w.cloud) {
      const cm = new THREE.ShaderMaterial({
        uniforms: { ...this.shared, uCloud: { value: col(w.cloud.color) }, uCover: { value: w.cloud.cover }, uAlpha: { value: w.cloud.alpha }, uSeed: { value: w.seed + 40 }, uLock: bu.uLock },
        vertexShader: BODY_VS, fragmentShader: CLOUD_FS, transparent: true, depthWrite: false,
      });
      this.materials.push(cm);
      clouds = new THREE.Mesh(this.geo.ball, cm);
      clouds.name = 'clouds';
      clouds.scale.setScalar(1.035);
      clouds.renderOrder = 1;
      cloudSpin = new THREE.Group();
      cloudSpin.add(clouds);
      lean.add(cloudSpin);
    }

    let ring: THREE.Mesh | null = null;
    if (w.ring) {
      const rg = new THREE.RingGeometry(w.ring.inner, w.ring.outer, 128, 1);
      this.rings.push(rg);
      const rm = new THREE.ShaderMaterial({
        uniforms: {
          ...this.shared, uRingA: { value: col(w.ring.a) }, uRingB: { value: col(w.ring.b) }, uRingR: { value: new THREE.Vector2(w.ring.inner, w.ring.outer) },
          uCenter: bu.uCenter, uRadius: bu.uRadius, uSeed: { value: w.seed + 7 }, uLock: bu.uLock,
        },
        vertexShader: BODY_VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      this.materials.push(rm);
      ring = new THREE.Mesh(rg, rm);
      ring.name = 'ring';
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 2;
      lean.add(ring);
      bu.uRingR.value.set(w.ring.inner, w.ring.outer);
    }

    // the halo sits in the middle plane of the ball, so the ball hides its middle and only the outline and the glow round it show
    const ext = 1.7;
    const halo = new THREE.Mesh(this.geo.plane, this.haloMaterial(w.air, ext, w.airK, 0.03, bu));
    halo.name = 'halo';
    halo.scale.setScalar(ext);
    halo.renderOrder = -2;
    root.add(halo);

    const moons: Moon[] = w.moons.map((def, i) => {
      // a rock has three colours of its own; a crystal or gas moon wears the planet's tones
      const mine = { ...bu, uRingR: { value: new THREE.Vector2(0, 0) } };
      const mesh = new THREE.Mesh(this.geo.moon, this.surfaceMaterial(def.kind, w, mine, w.seed + 9 * (i + 1), 0.5, def.kind === 'fels' ? def.tones : undefined));
      mesh.name = `moon${i}`;
      mesh.scale.setScalar(def.size);
      const hm = new THREE.Mesh(this.geo.plane, this.haloMaterial(w.air, 1.9, 0.18, 0.1, bu));
      hm.name = `moonhalo${i}`;
      hm.scale.setScalar(def.size * 1.9);
      hm.renderOrder = -2;
      root.add(mesh, hm);
      return { def, mesh, halo: hm };
    });

    this.scene.add(root);
    const unit = 1;
    return { def, root, roll, lean, spin, cloudSpin, surface, clouds, ring, halo, detail, detailMat, atmo, atmoMat, moons, uniforms: bu, unit, angle: w.yaw, cloudAngle: w.yaw * 0.6, boost: 0, lock: def.open ? 0 : 1 };
  }

  // ------------------------------------------------------------------ the picture
  /** the canvas size and the free band for the planet, in CSS pixels; sets the camera and sizes every planet so it (with its ring and moons) fits the band */
  setView(v: StageView) {
    this.view = v;
    const freeW = Math.max(40, v.x1 - v.x0), freeH = Math.max(40, v.y1 - v.y0);
    // the camera: a plain ball with its glow is FIT radii wide across the band (and as high as its glow needs at most) - this fixes the distance, and so how strong the perspective is
    this.rpx = Math.max(12, Math.min(freeW / 2 / FIT, freeH / 2 / GLOW_Y));
    const halfH = v.h / 2 / this.rpx;
    const dist = halfH / Math.tan(rad(FOV / 2));
    this.camera.aspect = v.w / v.h;
    this.camera.position.set(0, 0, dist);
    this.camera.near = Math.max(0.5, dist - 14);
    this.camera.far = dist + 14;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    this.halfW = halfH * this.camera.aspect;
    this.origin.set(((v.x0 + v.x1) / 2 - v.w / 2) / this.rpx, -((v.y0 + v.y1) / 2 - v.h / 2) / this.rpx, 0);
    for (const b of this.bodies) b.unit = this.fit(b.def.world);
  }

  /** Project the silhouette against each edge of the band, including both extremes of the bob.
   * At depth s*z the distance to the camera is dist - s*z. Multiplying out the perspective
   * divide gives a linear bound on scale s for each point, even when the band is off-centre. */
  private fit(w: PlanetWorld, pitch = 0) {
    const v = this.view, dist = this.camera.position.z;
    const bandW = Math.max(40, v.x1 - v.x0) / (2 * this.rpx);
    // Keep a half pixel clear on both edges when the projection lands between rows.
    const bandH = (Math.max(40, v.y1 - v.y0) - 1) / (2 * this.rpx);
    // Moons may reach halfway from the band to the edge of the picture.
    const moonW = bandW + Math.max(0, this.halfW - bandW) * 0.5;
    const { core, moons } = silhouette(w, pitch);
    let scale = UNIT_MAX * (1 + HOP_RANGE);
    for (const [pts, bw] of [[core, bandW], [moons, moonW]] as const) {
      for (const p of pts) {
        const z = p.z / dist;
        const x = Math.abs(p.x + this.origin.x * z) + bw * z;
        const y = Math.abs(p.y + this.origin.y * z) + bandH * z;
        if (z > 0) scale = Math.min(scale, 0.75 / z);
        if (x > 0) scale = Math.min(scale, bw / x);
        if (y > 0) scale = Math.min(scale, (bandH - BOB) / y);
      }
    }
    return scale / (1 + HOP_RANGE);
  }

  /** how many canvas pixels one planet radius is (for the sharpness of what is drawn and for the tests) */
  get pixelsPerRadius() { return this.rpx; }

  // ------------------------------------------------------------------ choosing and touching
  /** make planet `i` the chosen one. The carousel flies the short way (the arrows run round). `instant`: no flight. */
  select(i: number, instant = false) {
    const delta = wrap(i - this.target, this.n);
    const from = this.index;
    this.index = ((i % this.n) + this.n) % this.n;
    if (instant) { this.target += delta; this.pos = this.target; this.vel = 0; this.pull = 0; this.settled = true; return; }
    if (delta === 0) return;
    this.target += delta;
    this.settled = false;
    // the planet that leaves and the one that arrives spin up for a moment (the others are far away and do not need it)
    const dir = Math.sign(delta) * (this.calm ? 0.8 : 3.2);
    this.bodies[from].boost = clamp(this.bodies[from].boost + dir, -9, 9);
    this.bodies[this.index].boost = clamp(this.bodies[this.index].boost + dir, -9, 9);
  }

  /** how far the carousel stands from the chosen planet, in places (0 at rest; a finger or a flight makes it move) */
  get offset() { return wrap(this.shown - this.index, this.n); }

  /** a finger or mouse moved by (dx, dy) stage widths/heights since it went down: the carousel is pulled along and the ball turns a little */
  dragBy(dx: number, dy: number) {
    this.held = true;
    this.pull = clamp(-dx / 0.85, -0.5, 0.5);
    this.yawOff = clamp(dx * 2.4, -1.15, 1.15);
    this.pitchOff = clamp(dy * 1.6, -0.5, 0.5);
    this.yawV = 0; this.pitchV = 0;
  }

  /** the finger let go: what it pulled becomes part of the motion, and everything springs back (or on, if the planet was changed meanwhile) */
  endDrag(speed = 0) {
    if (!this.held) return;
    this.held = false;
    this.pos += this.pull;
    this.vel += -speed * 1.1;
    this.pull = 0;
    this.settled = false;
  }

  /** a station point was chosen: turn the ball towards it (radians; eases out in `update`) */
  turnBy(rad: number) { this.turnLeft += rad; }

  /** Gespräch 11 (Fassung 62/64): die Planetenansicht wird zum freien Globus (Yaw/Pitch in Radiant); aus = zurück zum Karussell */
  setGlobe(on: boolean, yaw = 0, pitch = 0) {
    this.globe = on;
    this.turnLeft = 0;
    this.globeAnim = null; this.globeVX = this.globeVY = 0; this.globeHeld = false;
    if (on) {
      this.globeYaw = this.globeYawTo = yaw;
      this.globePitch = this.globePitchTo = clamp(pitch, -1.5, 1.5);
      this.yawOff = this.pitchOff = this.yawV = this.pitchV = 0;
    } else {
      this.globeYaw = this.globeYawTo = this.globePitch = this.globePitchTo = 0;
      this.globeDiam = 0; this.globeBlend = 0;
    }
  }
  /** Durchmesser der Kugel in der Nahansicht (CSS-Pixel, z. B. 135 % der kürzeren Bildschirmseite) */
  setGlobeDiameter(px: number) { this.globeDiam = Math.max(0, px); }
  /** 0 = Weitansicht, 1 = Nahansicht: blendet Monde, Ringe und andere Planeten weich aus */
  setGlobeBlend(k: number) { this.globeBlend = clamp(k, 0, 1); }
  /** aktueller projizierter Planetendurchmesser (CSS-Pixel) – Startwert für die Kamerafahrt */
  get globeDiameter() { const b = this.bodies[this.index]; return b ? b.root.scale.x * this.rpx * 2 : 0; }
  /** der Globus wird angefasst (Maus/Finger): Drehung anhalten, Trägheit zurücksetzen */
  globeGrab() { this.globeHeld = true; this.globeAnim = null; this.globeVX = this.globeVY = 0; }
  /** loslassen: die leichte Trägheit läuft sanft aus */
  globeRelease() { this.globeHeld = false; }
  /** freies Ziehen auf dem Globus (Anteil der Bühnenbreite/-höhe über `dt` Sekunden): dreht horizontal/vertikal und merkt sich Schwung */
  globeDrag(dx: number, dy: number, dt = 1 / 60) {
    const ry = dx * Math.PI * 2.2, rp = dy * Math.PI * 1.8;
    this.globeYaw += ry;
    this.globePitch = clamp(this.globePitch + rp, -1.5, 1.5);
    this.globePitchTo = this.globePitch;
    const d = Math.max(0.008, dt);
    this.globeVX = clamp(this.globeVX * 0.55 + 0.45 * (ry / d), -5, 5);
    this.globeVY = clamp(this.globeVY * 0.55 + 0.45 * (rp / d), -4, 4);
  }
  /** automatische Drehung zur gewählten Station: kürzester Weg, ease-in-out, 0,7 s */
  globeTurnTo(yawRad: number, latRad: number, dur = 0.7) {
    const lean = this.bodies[this.index]?.def.world.lean ?? 0;
    const y1 = yawRad + Math.round((this.globeYaw - yawRad) / (Math.PI * 2)) * Math.PI * 2;
    const p1 = clamp(latRad - lean, -1.5, 1.5);
    this.globeVX = this.globeVY = 0; this.globeHeld = false;
    this.globeAnim = { t: 0, dur: Math.max(0.05, dur), y0: this.globeYaw, y1, p0: this.globePitch, p1 };
  }
  /** den Globus zur Breite der gewählten Station kippen (Radiant; ease-out oder sofort beim Öffnen) */
  setGlobePitch(rad: number, animate = true) {
    const lean = this.bodies[this.index]?.def.world.lean ?? 0;
    const p = clamp(rad - lean, -1.5, 1.5);
    this.globePitchTo = p;
    if (!animate) { this.globePitch = p; this.globeAnim = null; }
  }
  /** Bildschirmpunkt (CSS-Pixel der Bühne) einer Richtung auf dem Globus; `front` = der Kamera zugewandt */
  projectLocal(x: number, y: number, z: number, out: { x: number; y: number; front: boolean; depth: number }) {
    const b = this.bodies[this.index];
    this.pv.set(x, y, z).applyMatrix4(b.spin.matrixWorld);
    this.pcenter.setFromMatrixPosition(b.spin.matrixWorld);
    this.pn.copy(this.pv).sub(this.pcenter).normalize();
    this.pc.copy(this.camera.position).sub(this.pv).normalize();
    const depth = this.pn.dot(this.pc);
    this.pv.project(this.camera);
    out.x = (this.pv.x * 0.5 + 0.5) * this.view.w;
    out.y = (1 - (this.pv.y * 0.5 + 0.5)) * this.view.h;
    out.front = depth > 0.035;
    out.depth = depth;
    return out;
  }
  /** Bildschirmpunkt einer geografischen Lage (Länge/Breite in Grad) auf dem Globus */
  projectSurface(lonDeg: number, latDeg: number, out: { x: number; y: number; front: boolean; depth: number }) {
    const lon = rad(lonDeg), lat = rad(latDeg), cl = Math.cos(lat);
    return this.projectLocal(cl * Math.sin(lon), Math.sin(lat), cl * Math.cos(lon), out);
  }

  /** a tap: the ball hops and spins up a little */
  poke() {
    this.hopV += this.calm ? 0.3 : 1.3;
    const b = this.bodies[this.index];
    b.boost = clamp(b.boost + (this.calm ? 0.2 : 1.1), -9, 9);
  }

  /** the carousel, the finger or a spring is still moving: the picture wants a fresh frame every time, not only every other */
  get moving() {
    return this.held || !this.settled || Math.abs(this.turnLeft) > 0.002 || !!this.globeAnim || Math.abs(this.globeVX) > 0.01 || Math.abs(this.globeVY) > 0.01 || Math.abs(this.globePitchTo - this.globePitch) > 0.001 || Math.abs(this.yawOff) > 0.004 || Math.abs(this.pitchOff) > 0.004 || Math.abs(this.hop - 1) > 0.002 || Math.abs(this.hopV) > 0.01 || Math.abs(this.pos - this.target) > 0.002;
  }

  /** where the carousel stands right now (places; the planet that is chosen is at `index`) */
  get shown() { return this.pos + this.pull; }

  // ------------------------------------------------------------------ one step
  update(dt: number) {
    dt = clamp(dt, 0, 0.05);
    this.shared.uTime.value += dt;
    const calm = this.calm;
    // the carousel spring (a touch under-damped: the planet overshoots a little and settles)
    const K = 62, C = 2 * Math.sqrt(K) * (calm ? 1.1 : 0.74);
    const sub = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / sub;
    for (let s = 0; s < sub; s++) {
      if (!this.held) { this.vel += ((this.target - this.pos) * K - this.vel * C) * h; this.pos += this.vel * h; }
      // the hop (scale) and the turn the finger gave
      this.hopV += ((1 - this.hop) * 130 - this.hopV * 7.5) * h; this.hop += this.hopV * h;
      if (!this.held) {
        this.yawV += (-this.yawOff * 38 - this.yawV * (calm ? 12 : 4.2)) * h; this.yawOff += this.yawV * h;
        this.pitchV += (-this.pitchOff * 38 - this.pitchV * (calm ? 12 : 4.6)) * h; this.pitchOff += this.pitchV * h;
      }
    }
    if (!this.held && !this.settled && Math.abs(this.pos - this.target) < 0.004 && Math.abs(this.vel) < 0.04) {
      this.settled = true;
      this.pos = this.target; this.vel = 0;
      this.hopV += calm ? 0.2 : 0.95;
    }
    const shown = this.shown;
    const n = this.n;
    const fast = Math.abs(this.vel);
    const grow = Math.min(1, dt * 2.4);
    let turn = 0;
    if (Math.abs(this.turnLeft) > 0.0005) {
      turn = this.turnLeft * Math.min(1, dt * 7);
      this.turnLeft -= turn;
      if (Math.abs(this.turnLeft) < 0.001) this.turnLeft = 0;
    }
    if (this.globe) {
      this.globeYaw += turn;
      if (this.globeAnim) {
        const a = this.globeAnim;
        a.t = Math.min(a.dur, a.t + dt);
        const k = a.t / a.dur, e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        this.globeYaw = a.y0 + (a.y1 - a.y0) * e;
        this.globePitch = a.p0 + (a.p1 - a.p0) * e;
        this.globePitchTo = a.p1;
        if (a.t >= a.dur) { this.globeYaw = a.y1; this.globePitch = a.p1; this.globeAnim = null; }
      } else if (!this.globeHeld && (Math.abs(this.globeVX) > 0.005 || Math.abs(this.globeVY) > 0.005)) {
        // leichte Trägheit: der Schwung läuft weich aus
        this.globeYaw += this.globeVX * dt;
        this.globePitch = clamp(this.globePitch + this.globeVY * dt, -1.5, 1.5);
        this.globePitchTo = this.globePitch;
        const decay = Math.exp(-dt * 5.0);
        this.globeVX *= decay; this.globeVY *= decay;
        if (Math.abs(this.globeVX) < 0.005) this.globeVX = 0;
        if (Math.abs(this.globeVY) < 0.005) this.globeVY = 0;
      }
      this.globeYawTo = this.globeYaw;
    }
    for (let i = 0; i < n; i++) {
      const b = this.bodies[i], w = b.def.world;
      const u = wrap(i - shown, n);
      const au = Math.abs(u);
      b.boost *= Math.exp(-dt * 2.1);
      // locked planets fade towards grey, open ones towards colour
      b.lock += ((b.def.open ? 0 : 1) - b.lock) * grow;
      b.uniforms.uLock.value = b.lock;
      // the world of a planet far from the middle is not drawn at all
      const f0 = 1 - 0.34 * Math.min(1, au);
      const z = -(Math.pow(au, 1.25) * 3.1);
      const dist = this.camera.position.z;
      const persp = (dist - z) / dist;
      const reachPx = reach(w) * b.unit * f0;
      const xp = u * (this.halfW + reachPx * 0.9 + WAIT);
      const sx = Math.abs(xp) - reachPx / persp;
      const globeSel = this.globe && i === this.index;
      // weiche Ausblendung der anderen Planeten, Monde und Ringe während der Nahansicht
      const globeFade = globeSel ? 1 : (this.globe ? 1 - this.globeBlend : 1);
      b.root.visible = au < 1.7 && sx < this.halfW + 0.3 && globeFade > 0.015;
      // Fassung 65: Miniaturen und Atmosphären-Saum nur in der Nahansicht des gewählten Planeten, weich mit der Kamerafahrt ein-/ausgeblendet
      const miniK = globeSel ? clamp(this.globeBlend, 0, 1) : 0;
      const miniOn = miniK > 0.02 && b.root.visible;
      b.detail.visible = miniOn;
      b.atmo.visible = miniOn;
      if (miniOn) {
        const e = miniK * miniK * (3 - 2 * miniK);
        b.detailMat.uniforms.uBlend.value = e;
        b.atmoMat.uniforms.uBlend.value = e;
      }
      // Wolken in der Nahansicht etwas lichter, damit die Miniaturen darunter gut zu sehen sind
      if (b.clouds && b.def.world.cloud) (b.clouds.material as THREE.ShaderMaterial).uniforms.uAlpha.value = b.def.world.cloud.alpha * (1 - 0.42 * (this.globe ? this.globeBlend : 0));
      if (!b.root.visible) continue;
      if (globeSel) {
        // Nahansicht: Planet exakt zentriert, Größe = gewünschter Durchmesser in Pixeln
        b.root.position.copy(this.origin);
        b.root.scale.setScalar(this.globeDiam > 0 ? this.globeDiam * 0.5 / this.rpx : b.unit);
        b.root.rotation.z = 0;
      } else {
        const pop = i === this.index ? clamp(this.hop, 1 - HOP_RANGE, 1 + HOP_RANGE) : 1;
        b.root.position.set(this.origin.x + xp * persp, this.origin.y - 0.16 * Math.min(1, au) + Math.sin(this.shared.uTime.value * 0.8 + i * 1.7) * BOB * (calm ? 0 : 1), z);
        // A vertical drag tilts the ring and moon paths out of their resting silhouette.
        const pitch = i === this.index ? this.pitchOff : 0;
        const unit = Math.abs(pitch) > 1e-5 ? Math.min(b.unit, this.fit(w, pitch)) : b.unit;
        b.root.scale.setScalar(unit * f0 * pop * globeFade);
        b.root.rotation.z = -u * 0.38;
      }
      // the ball and its clouds turn; a fly-by and a poke spin them up for a moment
      if (globeSel) {
        // the free globe: the chosen planet stops its idle spin and turns where the finger / the station takes it
        b.boost = 0;
        b.angle = this.globeYaw; b.cloudAngle = this.globeYaw;
        b.spin.rotation.y = this.globeYaw;
        if (b.cloudSpin) b.cloudSpin.rotation.y = this.globeYaw;
        b.lean.rotation.x = w.lean + this.globePitch;
        // in der Nahansicht steht die Kugel aufrecht (Roll sanft ausgeblendet), damit Breite/Länge sauber zur Kamera zeigen
        b.roll.rotation.z = w.roll * (1 - this.globeBlend);
      } else {
        b.roll.rotation.z = w.roll;
        const speed = w.spin * (calm ? 0.25 : 1) + b.boost + Math.min(2.4, fast * 1.0) * Math.sign(this.vel || 1) * 0.55;
        b.angle += speed * dt + (i === this.index ? turn : 0);
        b.cloudAngle += (w.cloud ? w.cloud.speed + speed * 0.62 : 0) * dt * (calm ? 0.4 : 1);
        if (i === this.index && w.cloud) b.cloudAngle += turn * 0.62;
        b.spin.rotation.y = b.angle + (i === this.index ? this.yawOff : 0);
        if (b.cloudSpin) b.cloudSpin.rotation.y = b.cloudAngle + (i === this.index ? this.yawOff * 1.2 : 0);
        b.lean.rotation.x = w.lean + (i === this.index ? this.pitchOff : 0);
      }
      // moons on their tilted paths (the middle of the path is the planet's middle)
      const t = this.shared.uTime.value;
      const hideK = this.globe ? this.globeBlend : 0;
      const moonK = 1 - hideK;
      for (const m of b.moons) {
        m.mesh.visible = moonK > 0.015; m.halo.visible = moonK > 0.015;
        if (!m.mesh.visible) continue;
        const a = m.def.phase + t * m.def.speed * (calm ? 0.4 : 1);
        const px = Math.cos(a) * m.def.orbit, pz = Math.sin(a) * m.def.orbit;
        const c = Math.cos(m.def.tilt), s = Math.sin(m.def.tilt);
        // tilt the path about x, then the same lean and roll as the planet's axis has
        m.mesh.position.set(px, -pz * s, pz * c);
        m.mesh.position.applyAxisAngle(AXIS_X, b.lean.rotation.x).applyAxisAngle(AXIS_Z, w.roll);
        m.halo.position.copy(m.mesh.position);
        m.mesh.rotation.y = a * 0.6;
        m.mesh.scale.setScalar(m.def.size * moonK);
        m.halo.scale.setScalar(m.def.size * 1.9 * moonK);
      }
      if (b.ring) { b.ring.visible = moonK > 0.015; b.ring.scale.setScalar(Math.max(0.015, moonK)); }
      // what the shaders of this planet need to know about where it stands
      b.root.updateMatrixWorld(true);
      b.uniforms.uCenter.value.setFromMatrixPosition(b.root.matrixWorld);
      b.uniforms.uRadius.value = b.root.scale.x;
      if (b.ring) b.uniforms.uRingN.value.set(0, 1, 0).applyQuaternion(b.lean.getWorldQuaternion(Q));
    }
  }

  // ------------------------------------------------------------------ the drawing
  /** the part of the scene that is drawn right now (for the numbers in the report and the tests) */
  count() {
    let calls = 0, tris = 0;
    this.scene.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      calls++;
      const g = m.geometry;
      tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    });
    return { calls, tris: Math.round(tris) };
  }

  /** Builds every program of every planet before the first picture: `compileAsync` (the chip links them side by side, nothing stalls), then one picture of
   * everything at once, which is what makes three.js look at each program's link result (`renderer.info.programs[..].diagnostics`, see lobby3d.ts) and
   * uploads the geometry. All bodies are shown for that moment and put back afterwards. */
  async warm(renderer: { compileAsync(scene: THREE.Object3D, camera: THREE.Camera): Promise<unknown>; render(scene: THREE.Scene, camera: THREE.Camera): void }) {
    const saved = this.bodies.map((b) => b.root.visible);
    const savedMini = this.bodies.map((b) => [b.detail.visible, b.atmo.visible] as const);
    for (const b of this.bodies) { b.root.visible = true; b.detail.visible = true; b.atmo.visible = true; b.detailMat.uniforms.uBlend.value = 1; b.atmoMat.uniforms.uBlend.value = 1; }
    try {
      await renderer.compileAsync(this.scene, this.camera);
      renderer.render(this.scene, this.camera);
    } finally {
      this.bodies.forEach((b, i) => {
        b.root.visible = saved[i];
        b.detail.visible = savedMini[i][0]; b.atmo.visible = savedMini[i][1];
        b.detailMat.uniforms.uBlend.value = 0; b.atmoMat.uniforms.uBlend.value = 0;
      });
    }
  }

  /** every geometry and every material (and nothing else) gives its memory back */
  dispose() {
    this.geo.ball.dispose(); this.geo.moon.dispose(); this.geo.plane.dispose();
    for (const g of this.rings) g.dispose();
    for (const g of this.details) g.dispose();
    for (const m of this.materials) m.dispose();
    this.rings = []; this.details = []; this.materials = [];
    this.scene.clear();
    this.bodies.length = 0;
  }

  /** how many things a dispose will free (for the tests): geometries and materials */
  get owned() { return { geometries: 3 + this.rings.length + this.details.length, materials: this.materials.length }; }
}
