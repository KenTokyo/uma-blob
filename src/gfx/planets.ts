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
import type { MoonDef, PlanetDef, PlanetWorld } from '../ui/lobbydata.ts';

/** vertical field of view (degrees): narrow, so the balls look round and the ring only leans a little */
const FOV = 24;
/** the camera is set so a plain ball (with its glow) is this many radii wide across the free band; the real size of each planet is then fitted
 * with its ring and moons (see `fit`) */
const FIT = 1.95;
/** how far a neighbour waits outside the picture while the carousel stands (planet radii) */
const WAIT = 0.6;
/** the glow and the outline round the ball reach this far (planet radii): sideways, and up and down (where the edge of the picture is near, so a little more) */
const GLOW_X = 1.22, GLOW_Y = 1.45;
/** the smallest and the biggest a planet is drawn compared with the plain ball */
const UNIT_MIN = 0.5, UNIT_MAX = 1.25;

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
export function silhouette(w: PlanetWorld): { core: THREE.Vector3[]; moons: THREE.Vector3[] } {
  const core: THREE.Vector3[] = [], moons: THREE.Vector3[] = [];
  const tilt = (v: THREE.Vector3) => v.applyAxisAngle(AXIS_X, w.lean).applyAxisAngle(AXIS_Z, w.roll);
  for (const [x, y] of [[GLOW_X, 0], [-GLOW_X, 0], [0, GLOW_Y], [0, -GLOW_Y]]) core.push(new THREE.Vector3(x, y, 0));
  if (w.ring) for (let t = 0; t < 48; t++) { const a = (t / 48) * Math.PI * 2; core.push(tilt(new THREE.Vector3(Math.cos(a) * w.ring.outer, 0, Math.sin(a) * w.ring.outer))); }
  for (const m of w.moons) {
    const c = Math.cos(m.tilt), s = Math.sin(m.tilt);
    for (let t = 0; t < 36; t++) {
      const a = (t / 36) * Math.PI * 2;
      const px = Math.cos(a) * m.orbit, pz = Math.sin(a) * m.orbit;
      const at = tilt(new THREE.Vector3(px, -pz * s, pz * c));
      for (const [dx, dy] of [[m.size, 0], [-m.size, 0], [0, m.size], [0, -m.size]]) moons.push(new THREE.Vector3(at.x + dx, at.y + dy, at.z));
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
  /** where the middle of the planet stands on the stage (world units) and how wide the picture is */
  private origin = new THREE.Vector3();
  private halfW = 4;
  private rpx = 80;
  private geo: { ball: THREE.SphereGeometry; moon: THREE.SphereGeometry; plane: THREE.PlaneGeometry };
  private rings: THREE.BufferGeometry[] = [];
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
    return { def, root, roll, lean, spin, cloudSpin, surface, clouds, ring, halo, moons, uniforms: bu, unit, angle: w.yaw, cloudAngle: w.yaw * 0.6, boost: 0, lock: def.open ? 0 : 1 };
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
    // the moons may go as far as half way between the band's edge and the picture's edge
    const moonW = freeW / 2 + Math.max(0, v.w / 2 - freeW / 2) * 0.5;
    for (const b of this.bodies) b.unit = this.fit(b.def.world, freeW / 2, freeH / 2, moonW, dist);
  }

  /** the biggest size (a factor on the plain ball) at which the planet with its glow, its ring and every moon on its whole path stays inside the free
   * band (half sizes in pixels), the perspective included: a moon in front of the planet is nearer to the camera and so bigger and further out */
  private fit(w: PlanetWorld, bandW: number, bandH: number, moonW: number, dist: number) {
    const { core, moons } = silhouette(w);
    const fits = (s: number) => {
      for (const [pts, bw] of [[core, bandW], [moons, moonW]] as const) {
        for (const p of pts) {
          const k = dist - s * p.z;
          if (k < dist * 0.25) return false;
          const m = (this.rpx * s * dist) / k;
          if (Math.abs(p.x) * m > bw || Math.abs(p.y) * m > bandH) return false;
        }
      }
      return true;
    };
    let lo = UNIT_MIN, hi = UNIT_MAX;
    if (fits(hi)) return hi;
    if (!fits(lo)) return lo;
    for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
    return lo;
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

  /** a tap: the ball hops and spins up a little */
  poke() {
    this.hopV += this.calm ? 0.3 : 1.3;
    const b = this.bodies[this.index];
    b.boost = clamp(b.boost + (this.calm ? 0.2 : 1.1), -9, 9);
  }

  /** the carousel, the finger or a spring is still moving: the picture wants a fresh frame every time, not only every other */
  get moving() {
    return this.held || !this.settled || Math.abs(this.yawOff) > 0.004 || Math.abs(this.pitchOff) > 0.004 || Math.abs(this.hop - 1) > 0.002 || Math.abs(this.hopV) > 0.01 || Math.abs(this.pos - this.target) > 0.002;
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
      b.root.visible = au < 1.7 && sx < this.halfW + 0.3;
      if (!b.root.visible) continue;
      const pop = i === this.index ? this.hop : 1;
      b.root.position.set(this.origin.x + xp * persp, this.origin.y - 0.16 * Math.min(1, au) + Math.sin(this.shared.uTime.value * 0.8 + i * 1.7) * 0.035 * (calm ? 0 : 1), z);
      b.root.scale.setScalar(b.unit * f0 * pop);
      b.root.rotation.z = -u * 0.38;
      // the ball and its clouds turn; a fly-by and a poke spin them up for a moment
      const speed = w.spin * (calm ? 0.25 : 1) + b.boost + Math.min(2.4, fast * 1.0) * Math.sign(this.vel || 1) * 0.55;
      b.angle += speed * dt;
      b.cloudAngle += (w.cloud ? w.cloud.speed + speed * 0.62 : 0) * dt * (calm ? 0.4 : 1);
      b.spin.rotation.y = b.angle + (i === this.index ? this.yawOff : 0);
      if (b.cloudSpin) b.cloudSpin.rotation.y = b.cloudAngle + (i === this.index ? this.yawOff * 1.2 : 0);
      b.lean.rotation.x = w.lean + (i === this.index ? this.pitchOff : 0);
      // moons on their tilted paths (the middle of the path is the planet's middle)
      const t = this.shared.uTime.value;
      for (const m of b.moons) {
        const a = m.def.phase + t * m.def.speed * (calm ? 0.4 : 1);
        const px = Math.cos(a) * m.def.orbit, pz = Math.sin(a) * m.def.orbit;
        const c = Math.cos(m.def.tilt), s = Math.sin(m.def.tilt);
        // tilt the path about x, then the same lean and roll as the planet's axis has
        m.mesh.position.set(px, -pz * s, pz * c);
        m.mesh.position.applyAxisAngle(AXIS_X, b.lean.rotation.x).applyAxisAngle(AXIS_Z, w.roll);
        m.halo.position.copy(m.mesh.position);
        m.mesh.rotation.y = a * 0.6;
      }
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
    for (const b of this.bodies) b.root.visible = true;
    try {
      await renderer.compileAsync(this.scene, this.camera);
      renderer.render(this.scene, this.camera);
    } finally { this.bodies.forEach((b, i) => { b.root.visible = saved[i]; }); }
  }

  /** every geometry and every material (and nothing else) gives its memory back */
  dispose() {
    this.geo.ball.dispose(); this.geo.moon.dispose(); this.geo.plane.dispose();
    for (const g of this.rings) g.dispose();
    for (const m of this.materials) m.dispose();
    this.rings = []; this.materials = [];
    this.scene.clear();
    this.bodies.length = 0;
  }

  /** how many things a dispose will free (for the tests): geometries and materials */
  get owned() { return { geometries: 3 + this.rings.length, materials: this.materials.length }; }
}
