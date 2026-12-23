import { gameStore } from 'spiel-kit/storage.ts';
/** The director: runs the simulation, keeps the picture in step with it and turns every event into motion, light and sound. */
import * as THREE from 'three';
import { clamp, damp, easeBack, TAU } from '../core/math.ts';
import { at, ball, Builder, mixCol } from '../gfx/builder.ts';
import { litMaterial } from '../gfx/materials.ts';
import { Fx, HERO, K, makeGlows } from '../gfx/fx.ts';
import { Screen } from '../gfx/screen.ts';
import { ShadowMap } from '../gfx/shadow.ts';
import { SHARED } from '../gfx/shared.ts';
import { GROUND, makeGround } from '../world/ground.ts';
import { buildProps } from '../world/props.ts';
import { Pond } from '../world/pond.ts';
import { Caterpillar } from '../world/caterpillar.ts';
import { MeteorView } from '../world/meteor.ts';
import { BlobView } from '../creatures/blob.ts';
import { Beetle } from '../creatures/beetles.ts';
import { warmUp } from '../creatures/modparts.ts';
import { Audio } from '../audio/audio.ts';
import { Hud } from '../ui/hud.ts';
import { portraits } from '../ui/icons.ts';
import { ARTEFACTS, PARTS, SPECIES, type PartId } from './data.ts';
import { modDef } from './aliens.ts';
import { onEncounters } from './encounters.ts';
import { CATERPILLAR, groundHeight, LANDING, POND, pondRadius } from './layout.ts';
import { Rig } from './camera.ts';
import { HYPNO, Sim, type Enemy, type Ev, type Offer } from './sim.ts';

type Phase = 'title' | 'intro' | 'play' | 'levelup' | 'encore' | 'over';
const STEP = 1 / 60;
/** the opening flight: the caterpillar first, then the pond, then the crash */
const TOUR = 2.7;
/** where an effect of a part starts (reused, the loop must not make garbage) */
const P = new THREE.Vector3();
const Q = new THREE.Vector3();
/** the yellow of the Nippelzwicker's spirals and of the daze */
const HYPNO_C = new THREE.Color('#ffe04a');
const heatOf = { sterne: '#ffcf4a', glut: '#ff6a1c', zeit: '#4ac8ff' } as const;
const SOURCE_COLOUR: Record<string, string> = { tackle: '#ffb07a', schere: '#ffc23a', fluegel: '#ff7ad0', panzer: '#52f0c8', sporen: '#c8ff4a', fuehler: '#6aecff', sterne: '#ffe27a', glut: '#ff8a2a' };

export class Game {
  readonly screen: Screen;
  readonly scene = new THREE.Scene();
  readonly rig = new Rig();
  readonly audio = new Audio();
  readonly hud: Hud;
  readonly fx = new Fx();
  sim = new Sim(Math.floor(Math.random() * 1e6) + 1);
  phase: Phase = 'title';
  paused = false;
  speed = 1;
  auto = gameStore.getItem('ab.auto') !== '0';
  tier = 0;
  private pond = new Pond();
  private caterpillar = new Caterpillar();
  private meteors: MeteorView[] = [];
  private blobs = new Map<number, BlobView>();
  private beetles = new Map<number, Beetle>();
  private dying: Beetle[] = [];
  private shots = new Map<number, THREE.Mesh>();
  private stars: THREE.Mesh[] = [];
  private shotGeo: THREE.BufferGeometry[] = [];
  private lit = litMaterial();
  private shadowStatic = new ShadowMap(1024, 1280);
  private shadowDynamic = new ShadowMap(512, 640);
  private staticDirty = 2;
  private marker: THREE.Mesh;
  private acc = 0;
  private phaseT = 0;
  private hitStop = 0;
  private slow = 0;
  private frame = 0;
  private hurtK = 0;
  private healK = 0;
  private flashK = 0;
  private dimK = 0;
  private faller: MeteorView | null = null;
  private landed = false;
  private landingRock: MeteorView | null = null;
  private artefactGems: { m: THREE.Mesh; t: number; from: THREE.Vector3; colour: string }[] = [];
  private offer: Offer | null = null;
  private ambient = 0;
  private hintsShown = new Set<string>();
  private overT = 0;
  private resultShown = false;
  /** a short show: the hunt stands still while the camera presents something */
  private cine: { t: number; dur: number; x: number; z: number; zoom: number; after?: () => void } | null = null;
  private seen = new Set<string>();
  private tour = TOUR;
  private beat = 0;
  private lastLeap = 0;
  private rings: THREE.Mesh[] = [];
  /** gold-lilac rings under the guardians (unique aliens), and the guardians whose banner was shown */
  private guardRings: THREE.Mesh[] = [];
  private met = new Set<number>();

  constructor(canvas: HTMLCanvasElement, host: HTMLElement) {
    this.screen = new Screen(canvas);
    const renderer = this.screen.renderer;
    const ground = makeGround(renderer, this.shadowStatic.texture, this.shadowStatic.rect, this.shadowDynamic.texture, this.shadowDynamic.rect);
    const props = buildProps();
    this.scene.add(ground, props.group, this.pond.group, this.caterpillar.group, makeGlows(props.glows), this.fx.group, warmUp());
    const art = portraits(renderer);
    this.hud = new Hud(host, {
      start: () => this.start(),
      heal: () => { if (this.phase === 'play' && !this.sim.heal()) this.hud.hint('Heilung lädt noch', 1.2); },
      split: () => { if (this.phase === 'play' && !this.sim.split()) this.hud.hint('Teilung lädt noch', 1.2); },
      command: (c) => this.sim.setCommand(c),
      pause: (on) => this.setPaused(on),
      speed: (v) => { this.speed = v; },
      restart: () => this.restart(),
      lobby: () => this.toLobby(),
      quality: (a) => { this.auto = a; if (!a) this.setTier(0); },
    }, art, this.audio);

    for (const [a, b] of [['#d8ff4a', '#7ac80e'], ['#ff9ad8', '#c42a8a'], ['#bafcff', '#2ac8e8']]) {
      const g = new Builder();
      g.add(ball(16, 12), at(0, 0, 0, 0, 0, 0, 0.19, 0.19, 0.24), (p) => mixCol(b, a, p.y * 0.5 + 0.5), 0.95, 0.75);
      for (let i = 0; i < 6; i++) g.add(ball(6, 5), at(Math.cos(i * TAU / 6) * 0.17, Math.sin(i * TAU / 6) * 0.17, -0.05, 0, 0, 0, 0.06), a, 0.8, 1);
      this.shotGeo.push(g.build());
    }
    const star = new Builder();
    const oct = new THREE.OctahedronGeometry(1, 0);
    star.add(oct, at(0, 0, 0, 0, 0, 0, 0.16, 0.42, 0.16), (p) => mixCol('#ffb22a', '#fffbe0', p.y * 0.6 + 0.5), 0.95, 0.7);
    star.add(oct, at(0, 0, 0, 0, 0, Math.PI / 2, 0.1, 0.24, 0.1), '#fff0a8', 0.95, 0.9);
    const starGeo = star.build();
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(starGeo, this.lit); m.visible = false; this.stars.push(m); this.scene.add(m); }

    this.marker = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED.uTime, uHot: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime, uHot; varying vec2 vUv;
        void main() { float r = length(vUv), a = atan(vUv.y, vUv.x) + uTime * 1.6;
          float ring = exp(-pow((r - 0.82) / 0.05, 2.0)) * step(0.2, abs(sin(a * 2.0)));
          float tick = step(0.55, r) * step(r, 0.99) * step(0.985, cos(a * 4.0));
          float k = clamp(ring + tick, 0.0, 1.0) * mix(0.55, 1.0, uHot);
          gl_FragColor = vec4(mix(vec3(1.0, 0.92, 0.75), vec3(1.0, 0.35, 0.45), uHot), k); }`,
      transparent: true, depthWrite: false,
    }));
    this.marker.visible = false;
    this.marker.renderOrder = 3;
    this.scene.add(this.marker);

    // a bright ring under the blob: the eye finds the hero at once
    const ring = new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED.uTime },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        void main() { float r = length(vUv), a = atan(vUv.y, vUv.x);
          float line = smoothstep(0.075, 0.03, abs(r - 0.86));
          float run = 0.72 + 0.28 * sin(a * 3.0 - uTime * 3.2);
          float glow = smoothstep(1.0, 0.82, r) * smoothstep(0.35, 0.86, r) * 0.28;
          gl_FragColor = vec4(mix(vec3(0.45, 1.0, 0.92), vec3(0.95, 1.0, 1.0), line * run), clamp(line * run + glow, 0.0, 1.0) * 0.92); }`,
      transparent: true, depthWrite: false,
    });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(this.marker.geometry, ring);
      m.visible = false; m.renderOrder = 3;
      this.rings.push(m);
      this.scene.add(m);
    }

    // guardians (unique aliens): a turning gold-lilac ring with a soft glow, so they stand out from the plain ones
    const crown = new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED.uTime },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        void main() { float r = length(vUv), a = atan(vUv.y, vUv.x);
          float line = smoothstep(0.07, 0.025, abs(r - 0.86)) * (0.6 + 0.4 * step(0.0, sin(a * 6.0 + uTime * 2.4)));
          float inner = smoothstep(0.045, 0.015, abs(r - 0.7)) * 0.55;
          float glow = smoothstep(1.0, 0.8, r) * smoothstep(0.3, 0.86, r) * (0.26 + 0.08 * sin(uTime * 3.0));
          vec3 c = mix(vec3(0.72, 0.42, 1.0), vec3(1.0, 0.84, 0.34), 0.5 + 0.5 * sin(a * 2.0 - uTime * 1.8));
          gl_FragColor = vec4(mix(c, vec3(1.0, 0.97, 0.88), line * 0.35), clamp(line + inner + glow, 0.0, 1.0) * 0.9); }`,
      transparent: true, depthWrite: false,
    });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(this.marker.geometry, crown);
      m.visible = false; m.renderOrder = 2;
      this.guardRings.push(m);
      this.scene.add(m);
    }

    this.pond.onSplash = (x, z, out) => {
      this.fx.burst(x, 0, z, { n: 34, kind: K.drop, add: false, colour: '#2ad8d0', colour2: '#d8fffa', speed: out ? 4.4 : 5.4, up: 1.8, size: 0.14, life: 1, grav: 12 });
      this.fx.ground(x, z, 0.3, 2.8, 0.7, '#8afff0', K.ring, 0.8, 0.05);
      this.audio.play('splash', 0.9, out ? 1 : 0.75, this.pan(x));
    };
    this.caterpillar.onSlam = (x, z) => {
      this.rig.shake(0.9);
      this.fx.ground(x, z + 0.8, 0.8, 6.5, 0.8, '#ff8ac8', K.shock, 0.8);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        this.fx.burst(x + Math.cos(a) * 1.6, groundHeight(x, z) + 0.2, z + Math.sin(a) * 1.4, { n: 1, kind: K.dust, add: false, colour: '#a87ab0', colour2: '#e0b8d0', speed: 3.6, up: 0.35, size: 0.5, grow: 1.5, life: 0.9, alpha: 0.7, dx: Math.cos(a), dz: Math.sin(a), drag: 3 });
      }
      this.audio.play('slam', 1);
    };

    this.reset();
    canvas.addEventListener('pointerdown', (e) => this.tap(e.clientX, e.clientY));
    // the Game Master changed stages or guardians while the lobby is open: the waiting run is set up again with them
    onEncounters(() => { if (this.phase === 'title') { this.sim = new Sim(Math.floor(Math.random() * 1e6) + 1); this.reset(); } });
  }

  resize(w: number, h: number) {
    this.screen.resize(w, h);
    this.rig.resize(w, h);
  }

  private reset() {
    for (const b of this.blobs.values()) this.scene.remove(b.group);
    for (const b of [...this.beetles.values(), ...this.dying]) this.scene.remove(b.group);
    for (const s of this.shots.values()) this.scene.remove(s);
    for (const m of this.meteors) this.scene.remove(m.group);
    for (const g of this.artefactGems) this.scene.remove(g.m);
    if (this.faller) this.scene.remove(this.faller.group);
    if (this.landingRock) this.scene.remove(this.landingRock.group);
    this.blobs.clear(); this.beetles.clear(); this.dying = []; this.shots.clear(); this.artefactGems = [];
    this.faller = this.landingRock = null;
    this.meteors = this.sim.meteors.map((m) => { const v = new MeteorView(m.x, m.z, heatOf[m.artefact]); this.scene.add(v.group); return v; });
    for (const e of this.sim.enemies) this.addBeetle(e.id);
    this.hud.bind(this.sim);
    this.acc = this.hitStop = this.slow = this.dimK = this.hurtK = this.healK = 0;
    this.paused = false;
    this.offer = null;
    this.resultShown = false;
    this.cine = null;
    this.seen.clear();
    this.met.clear();
    this.lastLeap = 0;
    this.staticDirty = 2;
    for (const s of this.stars) s.visible = false;
  }

  restart() {
    this.sim = new Sim(Math.floor(Math.random() * 1e6) + 1);
    this.reset();
    this.hud.hide();
    this.start(false);
  }

  /** back to the start lobby after a run: a fresh world under the title camera, the lobby on top */
  toLobby() {
    this.sim = new Sim(Math.floor(Math.random() * 1e6) + 1);
    this.reset();
    this.hud.hide();
    this.phase = 'title';
    this.phaseT = 0;
    this.landed = false;
    this.hud.title();
  }

  /** the crash landing */
  start(flight = true) {
    this.audio.unlock();
    this.tour = flight ? TOUR : 0;
    this.beat = 0;
    this.phase = 'intro';
    this.phaseT = 0;
    this.landed = false;
    this.paused = false;
    this.faller = new MeteorView(LANDING.x, LANDING.z, '#ff7a3a');
    this.faller.group.visible = false;
    this.scene.add(this.faller.group);
    if (flight) { this.rig.zoom = 0.66; this.rig.look(this.caterpillar.face.x, this.caterpillar.face.z + 1.5, true); }
  }

  setPaused(on: boolean) {
    this.paused = on;
    if (on) this.audio.suspend(); else this.audio.resume();
    // overlays that pause still need their own tap sound
    if (on) setTimeout(() => this.audio.resume(), 30);
  }

  setTier(t: number) {
    this.tier = clamp(t, 0, 2);
    this.fx.density = [1, 0.62, 0.4][this.tier];
    this.screen.bloom = this.tier < 2;
  }

  private addBlob(id: number, x: number, z: number) {
    const v = new BlobView();
    v.group.position.set(x, groundHeight(x, z), z);
    v.setParts(this.sim.parts);
    v.onStep = (sx, sz) => {
      this.fx.burst(sx, groundHeight(sx, sz) + 0.1, sz, { n: 3, kind: K.dust, colour: '#b48ab8', add: false, speed: 1.1, up: 0.5, size: 0.17, grow: 0.5, life: 0.5, alpha: 0.5 });
      this.fx.splat(sx, sz, 0.32, '#e86a86', 2.2);
      this.audio.play('hop', 0.22);
    };
    this.blobs.set(id, v);
    this.scene.add(v.group);
    return v;
  }

  /** what the workshop's parts let off while the beetle lives: venom drips from the stingers, the angry steams, the bomb's fuse sparks */
  private signs(v: Beetle, e: Enemy, world: number) {
    const mods = e.def.mods ?? [], fx = this.fx;
    // Blutzwicker and the blood variant: blood drips from the pincers
    if ((mods.includes('blutzwicker') || e.variant === 'blutung') && Math.random() < world * 2.2 && v.blood(P)) fx.burst(P.x, P.y, P.z, { n: 1, kind: K.drop, add: false, colour: '#d0102c', colour2: '#ff6a78', speed: 0.12, up: 0, size: 0.07, life: 0.55, grav: 9 });
    if (mods.includes('gift') && Math.random() < world * 2.4 && v.anchor('drip', P)) fx.burst(P.x, P.y, P.z, { n: 1, kind: K.drop, add: false, colour: '#8dff5a', colour2: '#e8ffc8', speed: 0.12, up: 0, size: 0.07, life: 0.55, grav: 9 });
    if (e.rage && Math.random() < world * 5 && v.anchor('crown', P)) fx.burst(P.x, P.y, P.z, { n: 1, kind: K.dust, add: false, colour: '#ff7a6a', colour2: '#ffb8a0', speed: 0.5, up: 1.1, size: 0.14, grow: 0.5, life: 0.5, alpha: 0.5, spread: 0.5 });
    if (mods.includes('explosion') && Math.random() < world * 7 && v.anchor('fuse', P)) fx.burst(P.x, P.y, P.z, { n: 1, kind: K.spark, colour: '#ffb02e', colour2: '#fff1a0', speed: 0.9, up: 1.2, size: 0.05, life: 0.4, grav: 4, spread: 0.5 });
  }

  private addBeetle(id: number) {
    const e = this.sim.enemies.find((v) => v.id === id);
    if (!e) return null;
    const b = new Beetle(e);
    this.beetles.set(id, b);
    this.scene.add(b.group);
    return b;
  }

  private tap(x: number, y: number) {
    if (this.phase === 'intro' && this.phaseT < this.tour) { this.phaseT = this.tour; return; }
    if (this.cine) { this.cine.t = this.cine.dur; return; }
    if (this.phase !== 'play' || this.paused || this.hud.blocked) return;
    let best = 0, bd = 62;
    for (const e of this.sim.enemies) {
      if (!e.alive || e.dummy) continue;
      const [px, py] = this.rig.project(e.x, groundHeight(e.x, e.z) + 0.6, e.z);
      const d = Math.hypot(px - x, py - y);
      if (d < bd) { bd = d; best = e.id; }
    }
    if (best) {
      this.sim.setFocus(best);
      this.hud.fx.burst(x, y, '#ff6a8a', 18, 220);
      this.hud.fx.flare(x, y, 60, '#ffb0c0');
      this.audio.play('tap', 0.9, 1.5);
    }
  }

  // ---------------------------------------------------------------- events
  private pan(x: number) { return clamp((x - this.rig.target.x) / 9, -0.7, 0.7); }

  private blobPos(id: number, out = new THREE.Vector3()) {
    const v = this.blobs.get(id);
    if (!v) return out.set(0, 0.8, 0);
    return out.copy(v.group.position).setY(v.group.position.y + v.radius * 0.75);
  }

  private onEvent(ev: Ev) {
    const sim = this.sim, fx = this.fx;
    switch (ev.e) {
      case 'attack': {
        if (ev.part === 'panzer') this.audio.play('dive', 0.5, 0.7);
        break;
      }
      case 'hit': {
        const v = this.beetles.get(ev.id);
        const e = sim.enemies.find((q) => q.id === ev.id);
        const meteor = !v;
        const y = (v?.y ?? groundHeight(ev.x, ev.z)) + 0.5;
        v?.hurt(ev.dx, ev.dz, ev.crit);
        if (meteor) break;
        const goo = ev.dummy ? '#9ffcff' : e ? SPECIES[e.sp].colour : SPECIES[v!.sp].colour;
        const tint = SOURCE_COLOUR[ev.source] ?? '#ffffff';
        const cx = ev.x - ev.dx * 0.35, cz = ev.z - ev.dz * 0.35;
        fx.burst(cx, y, cz, { n: ev.crit ? 12 : 6, kind: K.spark, colour: tint, colour2: '#fff6d8', speed: ev.crit ? 5.5 : 3.8, up: 0.7, size: 0.08, life: 0.2, drag: 4.5, dx: ev.dx * 0.5, dz: ev.dz * 0.5 });
        fx.burst(cx, y, cz, { n: ev.crit ? 8 : 4, kind: K.spark, colour: tint, speed: 2.4, up: 1.7, size: 0.04, life: 0.55, grav: 9, drag: 1.2 });
        fx.burst(cx, y, cz, { n: ev.crit ? 8 : 4, kind: K.drop, add: false, colour: goo, colour2: '#ffffff', speed: 3, up: 1.15, size: 0.085, life: 0.75, grav: 13, drag: 0.6, floor: true, splat: true, dx: ev.dx, dz: ev.dz });
        fx.burst(cx, y, cz, { n: 1, kind: K.star, colour: tint, speed: 0, up: 0, size: ev.crit ? 0.7 : 0.42, grow: 0.12, life: 0.13 });
        this.hud.number(ev.x, y + 0.6, ev.z, ev.crit ? `${ev.amount}!` : String(ev.amount), ev.crit ? 'crit' : ev.dummy ? 'ghost' : `s-${ev.source}`);
        const p = this.pan(ev.x);
        if (ev.source === 'tackle') {
          this.audio.play('tackle', 0.9, 1, p);
          fx.ground(ev.x, ev.z, 0.3, 1.35, 0.26, '#ffb088', K.shock, 0.55);
          this.rig.shake(0.26);
          this.hitStop = Math.max(this.hitStop, 0.055);
        } else if (ev.source === 'schere') {
          this.audio.play('snap', 0.85, 1, p);
          const yaw = Math.atan2(ev.dx, ev.dz);
          fx.slash(ev.x - ev.dx * 0.5, y + 0.05, ev.z - ev.dz * 0.5, yaw + 0.25, 0.85, '#ffa81c', -0.25, 0.5);
          fx.slash(ev.x - ev.dx * 0.5, y + 0.05, ev.z - ev.dz * 0.5, yaw - 0.25, 0.85, '#ffd45a', -0.25, Math.PI - 0.5);
          this.rig.shake(0.1);
        } else if (ev.source === 'fluegel') {
          this.audio.play('hit', 0.8, 1.15, p);
          fx.slash(ev.x, y, ev.z, Math.atan2(ev.dx, ev.dz) + 1.4, 1.0, '#ff4ab4', 0.1, 0.3);
          this.hitStop = Math.max(this.hitStop, 0.03);
        } else this.audio.play('hit', 0.6, 1, p);
        if (ev.crit) { this.audio.play('crit', 0.7, 1, p); this.rig.shake(0.18); this.hitStop = Math.max(this.hitStop, 0.07); }
        break;
      }
      case 'miss': {
        fx.burst(ev.x, 0.3, ev.z, { n: 8, kind: K.dust, add: false, colour: '#a87ab0', speed: 2.4, up: 0.4, size: 0.22, grow: 0.65, life: 0.5, alpha: 0.6 });
        break;
      }
      case 'kill': {
        const v = this.beetles.get(ev.id);
        if (v) { v.die(0, 0); this.dying.push(v); this.beetles.delete(ev.id); }
        const colour = SPECIES[ev.sp].colour, y = (v?.y ?? 0) + 0.55;
        fx.burst(ev.x, y, ev.z, { n: 22, kind: K.drop, add: false, colour, colour2: '#ffe0f0', speed: 4.6, up: 1.25, size: 0.15, life: 0.95, grav: 14, drag: 0.4, floor: true, splat: true });
        fx.burst(ev.x, y, ev.z, { n: 14, kind: K.spark, colour, colour2: '#fff2d8', speed: 6.5, up: 0.8, size: 0.08, life: 0.3, drag: 3.5 });
        fx.burst(ev.x, y, ev.z, { n: 10, kind: K.spark, colour, speed: 2.2, up: 2, size: 0.045, life: 0.7, grav: 8, drag: 1 });
        fx.burst(ev.x, y, ev.z, { n: 5, kind: K.dust, add: false, colour, speed: 1.8, up: 0.6, size: 0.26, grow: 0.75, life: 0.45, alpha: 0.45 });
        fx.burst(ev.x, y, ev.z, { n: 1, kind: K.star, colour: '#fff2d8', speed: 0, up: 0, size: 0.8, grow: 0.25, life: 0.16 });
        fx.ground(ev.x, ev.z, 0.3, 1.6, 0.34, colour, K.shock, 0.6);
        fx.splat(ev.x, ev.z, 1.15, new THREE.Color(colour).multiplyScalar(0.82), 11);
        // helpers from "Teilen" / "Ruft Hilfe" give no experience: no flight to the bars
        if (ev.xp > 0) {
          fx.gather(ev.x, y, ev.z, this.blobPos(sim.main.id), 9, '#b9a2ff', 0.19, 0.85);
          const [px, py] = this.rig.project(ev.x, y, ev.z);
          this.hud.fx.fly([px, py], this.hud.anchor('xp'), '#d29aff', 10, '', 0.8);
          this.hud.fx.fly([px, py], this.hud.anchor('dna'), '#7ae8ff', ev.dna * 3, '', 0.9);
        }
        this.audio.play('pop', 0.85, 1, this.pan(ev.x));
        if (ev.unique) {
          // a guardian falls: a gold-lilac flash and a short note
          fx.ground(ev.x, ev.z, 0.4, 3.2, 0.7, '#ffd86a', K.shock, 1);
          fx.ground(ev.x, ev.z, 0.3, 2.4, 0.8, '#c890ff', K.ring, 0.9, 0.14, 0.12);
          fx.burst(ev.x, y + 0.3, ev.z, { n: 26, kind: K.star, colour: '#ffe27a', colour2: '#d6a0ff', speed: 3.4, up: 2.4, size: 0.16, life: 0.9, spread: 0.8, drag: 1.2 });
          this.hud.hint(`${ev.lead ? 'Anführer' : 'Wächter'} besiegt: <b>${ev.unique}</b>`, 3);
          this.audio.play('artefact', 0.55, 1.15);
        }
        if (ev.xp > 0) setTimeout(() => this.audio.play('xp', 0.55, 1 + sim.xp / Math.max(1, sim.xpNeed) * 0.5), 260);
        this.rig.shake(0.16);
        this.hitStop = Math.max(this.hitStop, 0.05);
        this.blobs.get(sim.main.id)?.surge();
        break;
      }
      case 'hurt': {
        const v = this.blobs.get(ev.who);
        if (v) {
          v.poke(-ev.dx, 0.2, -ev.dz, 0.34);
          v.flash('#ff2a5e', 0.32);
          const p = this.blobPos(ev.who);
          fx.burst(p.x - ev.dx * 0.6, p.y, p.z - ev.dz * 0.6, { n: 8, kind: K.drop, add: false, colour: '#ff7a8a', colour2: '#ffb090', speed: 3.4, up: 1, size: 0.1, life: 0.6, grav: 12, floor: true, splat: true });
          this.hud.number(p.x, p.y + 0.8, p.z, `-${ev.amount}`, 'taken');
        }
        this.hurtK = Math.min(0.5, this.hurtK + ev.amount / 40);
        this.audio.play('hurt', 0.6);
        break;
      }
      case 'die': {
        const p = this.blobPos(ev.id);
        fx.burst(p.x, p.y, p.z, { n: 60, kind: K.drop, add: false, colour: '#ff7a78', colour2: '#ffc0a0', speed: 6, up: 1.2, size: 0.2, life: 1.2, grav: 13, floor: true, splat: true });
        fx.splat(p.x, p.z, 1.8, '#e85a7a', 14);
        const v = this.blobs.get(ev.id);
        if (v) { this.scene.remove(v.group); this.blobs.delete(ev.id); }
        this.audio.play('merge', 1, 0.6);
        break;
      }
      case 'shot': {
        const s = sim.shots.find((q) => q.id === ev.shot);
        if (!s) break;
        const kind = ev.foe ? (Math.hypot(s.vx, s.vz) < 6 ? 2 : 1) : 0;
        const m = new THREE.Mesh(this.shotGeo[kind], this.lit);
        m.userData.colour = new THREE.Color(['#b8ff3a', '#ff5ab8', '#5ae8ff'][kind]);
        m.userData.born = SHARED.uTime.value;
        this.shots.set(s.id, m);
        this.scene.add(m);
        if (!ev.foe) {
          const n = this.blobs.get(sim.main.id)?.nozzle(new THREE.Vector3());
          if (n) { m.userData.from = n.clone(); fx.burst(n.x, n.y, n.z, { n: 9, colour: '#d8ff5a', speed: 2.6, up: 0.5, size: 0.16, life: 0.28 }); }
          this.audio.play('spit', 0.7);
        } else this.audio.play('enemyshot', 0.45, 1, this.pan(s.x));
        break;
      }
      case 'burst': {
        const y = groundHeight(ev.x, ev.z) + 0.55;
        const c = ev.foe ? '#ff6ab8' : ev.r > 1.9 ? '#ff8a2a' : '#c8ff4a';
        fx.burst(ev.x, y, ev.z, { n: Math.round(6 + ev.r * 6), kind: K.spark, colour: c, colour2: '#ffffff', speed: 2.4 + ev.r * 2, up: 0.7, size: 0.08, life: 0.3, drag: 3 });
        fx.ground(ev.x, ev.z, 0.2, ev.r, 0.32, c, K.shock, 0.55);
        fx.burst(ev.x, y, ev.z, { n: 1, colour: c, speed: 0, up: 0, size: ev.r * 0.35, grow: ev.r * 0.55, life: 0.18, alpha: 0.4 });
        if (ev.r > 1) { this.audio.play('splash', 0.8, 0.8); this.rig.shake(0.14); }
        break;
      }
      case 'zap': {
        const v = this.blobs.get(ev.who);
        const pts = ev.pts.map(([x, z], i) => (i === 0 && v ? v.tip(0, new THREE.Vector3()) : new THREE.Vector3(x, groundHeight(x, z) + 0.7, z)));
        fx.bolt(pts, '#3ad8ff', 0.34, 0.12);
        if (v) fx.bolt([v.tip(1, new THREE.Vector3()), pts[1]], '#3ad8ff', 0.26, 0.08);
        for (const p of pts.slice(1)) {
          fx.burst(p.x, p.y, p.z, { n: 10, kind: K.spark, colour: '#8af4ff', speed: 5, up: 0.6, size: 0.1, life: 0.3, drag: 3 });
          fx.ground(p.x, p.z, 0.9, 1.3, 0.22, '#3ac8ff', K.pool, 0.4);
        }
        fx.gather(pts[1].x, pts[1].y, pts[1].z, this.blobPos(ev.who), 6, '#6affc0', 0.15, 0.6);
        this.audio.play('zap', 0.75);
        break;
      }
      case 'dive': {
        this.audio.play('dive', 0.85);
        const v = this.blobs.get(ev.who);
        if (v) fx.ground(v.group.position.x, v.group.position.z, 0.5, 2.2, 0.4, '#ff8ad8', K.ring, 0.8);
        break;
      }
      case 'slam': {
        const lv = sim.lvl('panzer');
        fx.ground(ev.x, ev.z, 0.5, ev.r * 1.2, 0.55, '#52f0c8', K.shock, 1);
        fx.ground(ev.x, ev.z, 0.2, ev.r * 1.05, 0.7, '#e8fff6', K.ring, 0.8, 0.14, 0.07);
        fx.ground(ev.x, ev.z, ev.r, ev.r * 1.3, 0.35, '#2ad8b0', K.pool, 0.6);
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * TAU, rx = ev.x + Math.cos(a) * ev.r * 0.7, rz = ev.z + Math.sin(a) * ev.r * 0.7;
          fx.burst(rx, groundHeight(rx, rz) + 0.15, rz, { n: 2, kind: K.dust, add: false, colour: '#a87ab0', colour2: '#d8b0d0', speed: 1.8, up: 1, size: 0.3, grow: 0.85, life: 0.62, alpha: 0.72, dx: Math.cos(a), dz: Math.sin(a) });
          if (lv >= 2 && i % 2 === 0) fx.burst(rx, groundHeight(rx, rz) + 0.2, rz, { n: 3, kind: K.spark, colour: '#7affd8', speed: 6, up: 1.8, size: 0.13, life: 0.4, drag: 2 });
        }
        fx.burst(ev.x, 0.3, ev.z, { n: 18, kind: K.drop, add: false, colour: '#6a4478', colour2: '#9a6a98', speed: 4.4, up: 1.4, size: 0.12, life: 0.9, grav: 15, floor: true });
        this.rig.shake(0.7);
        this.hitStop = Math.max(this.hitStop, 0.08);
        this.caterpillar.boom(0.8);
        this.audio.play('slam', 1);
        break;
      }
      case 'strike': {
        // the long arm of the Zwicker-Hand snaps shut
        const e = sim.enemies.find((q) => q.id === ev.id);
        if (e?.def.mods?.includes('zwickhand') || e?.def.mods?.includes('blutzwicker')) this.audio.play('snap', 0.4, e.def.mods?.includes('blutzwicker') ? 1.05 : 1.25, this.pan(e.x));
        break;
      }
      case 'stare': {
        // Hypnoblick: the eyes glow up (the glow itself is drawn each picture while it stares)
        const e = sim.enemies.find((q) => q.id === ev.id);
        if (e) this.audio.play('reveal', 0.45, 1.7, this.pan(e.x));
        break;
      }
      case 'hypno': {
        const v = this.beetles.get(ev.id), blob = this.blobs.get(ev.who);
        if (!v) break;
        v.gaze(P);
        const p = this.blobPos(ev.who, Q);
        if (ev.dazed) {
          // the hypnotic variant's rings are lilac like its waves
          fx.gazeRings(P, p, sim.enemies.find((q) => q.id === ev.id)?.variant === 'hypnose' ? '#c890ff' : '#ffe04a');
          fx.burst(p.x, p.y + 0.4, p.z, { n: 12, kind: K.star, colour: '#ffe04a', colour2: '#ffffff', speed: 1.6, up: 1.2, size: 0.16, life: 0.6, delay: 0.3 });
          blob?.flash('#ffe86a', 0.55);
          this.hud.number(p.x, p.y + 1.1, p.z, 'Geblendet!', 'crit');
          const who = sim.enemies.find((q) => q.id === ev.id);
          this.hint('hypno', `${who?.sp === 'nippel' ? 'Der <b>Nippelzwicker</b>' : 'Sein <b>Hypnoblick</b>'} fixiert dich: kurz geblendet, dann zwickt er sicher. Wenn seine Augen glühen, geh ran!`);
          this.audio.play('zap', 0.55, 0.62, this.pan(p.x));
        } else {
          // still guarded from the last time: the stare fizzles at the eyes
          fx.burst(P.x, P.y, P.z, { n: 8, kind: K.spark, colour: '#ffe04a', colour2: '#ffffff', speed: 2, up: 0.5, size: 0.06, life: 0.3, drag: 3 });
        }
        break;
      }
      case 'mend': {
        const a = this.beetles.get(ev.from), b = this.beetles.get(ev.to);
        if (!a || !b) break;
        const p = a.group.position.clone().setY(a.y + 0.8), q = b.group.position.clone().setY(b.y + 0.6);
        fx.bolt([p, q], '#2aff8a', 0.4, 0.07);
        fx.burst(q.x, q.y, q.z, { n: 6, kind: K.heart, add: false, colour: '#6aff9a', speed: 1.2, up: 1.6, size: 0.18, life: 0.8, spin: 1 });
        fx.ground(q.x, q.z, 0.3, 1.1, 0.5, '#4aff8a', K.ring, 0.9);
        this.hud.number(q.x, q.y + 0.7, q.z, `+${ev.amount}`, 'mend');
        this.hint('healer', 'Die <b>Heilmade</b> flickt andere. Tippe sie an!');
        break;
      }
      case 'heal': {
        const v = this.blobs.get(ev.who);
        if (!v) break;
        const p = this.blobPos(ev.who);
        v.flash('#8affa8', 0.4); v.bounce(3); v.surge();
        for (let i = 0; i < 3; i++) fx.ground(p.x, p.z, 0.4, 2.4 + i * 0.5, 0.7, '#5aff9a', K.ring, 0.9, 0.14, i * 0.13);
        fx.burst(p.x, p.y - 0.4, p.z, { n: 18, kind: K.heart, add: false, colour: '#5af08a', colour2: '#c8ffd8', speed: 1.8, up: 2.2, size: 0.19, life: 1.2, delay: 0.35, spin: 1.5 });
        fx.burst(p.x, p.y - 0.5, p.z, { n: 30, kind: K.star, colour: '#8affb8', speed: 1.4, up: 3, size: 0.22, life: 0.9, delay: 0.4, spread: 0.8 });
        fx.ground(p.x, p.z, 2.4, 2.6, 0.8, '#3aff8a', K.pool, 0.75);
        this.healK = 0.55;
        this.hud.number(p.x, p.y + 1.1, p.z, `+${ev.amount}`, 'mend huge');
        this.audio.play('heal', 0.9);
        break;
      }
      case 'split': {
        const m = sim.main;
        for (const id of ev.ids) if (!this.blobs.has(id)) this.addBlob(id, m.x, m.z).pop(0.5);
        const p = this.blobPos(m.id);
        this.blobs.get(m.id)?.pop(0.6);
        fx.burst(p.x, p.y, p.z, { n: 34, kind: K.drop, add: false, colour: '#ff7a78', colour2: '#ffc0a8', speed: 6, up: 0.9, size: 0.17, life: 0.8, grav: 12, floor: true, splat: true });
        fx.ground(p.x, p.z, 0.4, 3.2, 0.55, '#ff9ab0', K.shock, 1);
        this.rig.shake(0.35);
        this.audio.play('split', 1);
        break;
      }
      case 'merge': {
        const home = this.blobPos(ev.into);
        for (const id of ev.gone) {
          const v = this.blobs.get(id);
          if (!v) continue;
          const p = v.group.position;
          fx.gather(p.x, p.y + 0.5, p.z, this.blobPos(ev.into), 34, '#ff9a80', 0.28, 0.6);
          this.scene.remove(v.group);
          this.blobs.delete(id);
        }
        const k = this.blobs.get(ev.into);
        k?.pop(0.65); k?.flash('#ffe0c8', 0.4);
        fx.ground(home.x, home.z, 3, 0.4, 0.4, '#ffb0a0', K.ring, 0.9);
        this.audio.play('merge', 0.9);
        break;
      }
      case 'crack': {
        const i = sim.meteors.findIndex((m) => m.id === ev.id);
        const m = this.meteors[i];
        m.hit(ev.hp);
        const heat = heatOf[sim.meteors[i].artefact];
        fx.burst(m.x, m.y + 0.9, m.z, { n: 16, kind: K.spark, colour: heat, colour2: '#ffffff', speed: 6, up: 1, size: 0.11, life: 0.4, drag: 2.4 });
        fx.burst(m.x, m.y + 0.7, m.z, { n: 6, kind: K.drop, add: false, colour: '#3a1c48', speed: 3.4, up: 1.4, size: 0.11, life: 0.8, grav: 15, floor: true });
        fx.ground(m.x, m.z, 1.4, 2.4, 0.35, heat, K.pool, 0.9);
        this.rig.shake(0.2);
        this.audio.play('crack', 0.9, 1 + (3 - ev.hp) * 0.1);
        break;
      }
      case 'meteor': {
        const i = sim.meteors.findIndex((m) => m.id === ev.id);
        const m = this.meteors[i];
        const heat = heatOf[ev.artefact];
        m.burst();
        fx.burst(m.x, m.y + 0.7, m.z, { n: 48, kind: K.spark, colour: heat, colour2: '#ffffff', speed: 11, up: 1, size: 0.14, life: 0.7, drag: 2.2 });
        fx.burst(m.x, m.y + 0.5, m.z, { n: 18, kind: K.dust, add: false, colour: '#7a4a86', speed: 3.4, up: 0.9, size: 0.5, grow: 1.7, life: 1, alpha: 0.75 });
        fx.burst(m.x, m.y + 0.9, m.z, { n: 1, colour: '#fff2d8', speed: 0, up: 0, size: 1.0, grow: 1.9, life: 0.2, alpha: 0.6 });
        fx.ground(m.x, m.z, 0.4, 4.2, 0.6, heat, K.shock, 1);
        fx.ground(m.x, m.z, 2.6, 3, 1.4, heat, K.pool, 0.8);
        this.rig.shake(0.75); this.flashK = 0.07; this.hitStop = 0.09;
        this.caterpillar.boom();
        this.staticDirty = 1;
        const gem = new Builder();
        const oct = new THREE.OctahedronGeometry(1, 0);
        gem.add(oct, at(0, 0, 0, 0, 0, 0, 0.3, 0.52, 0.3), (p) => mixCol(heat, '#ffffff', p.y * 0.6 + 0.35), 0.95, 0.65);
        const mesh = new THREE.Mesh(gem.build(), this.lit);
        this.scene.add(mesh);
        this.artefactGems.push({ m: mesh, t: 0, from: new THREE.Vector3(m.x, m.y + 0.6, m.z), colour: heat });
        this.audio.play('burst', 1);
        break;
      }
      case 'artefact': {
        const p = this.blobPos(sim.main.id);
        const c = ARTEFACTS[ev.artefact].colour;
        fx.burst(p.x, p.y, p.z, { n: 40, kind: K.star, colour: c, speed: 5, up: 0.8, size: 0.28, life: 0.8, drag: 2.4 });
        fx.ground(p.x, p.z, 0.4, 3.4, 0.6, c, K.shock, 1);
        this.blobs.get(sim.main.id)?.flash(c, 0.45);
        this.hud.artefact(ev.artefact);
        this.audio.play('artefact', 1);
        break;
      }
      case 'spawn': {
        const v = this.addBeetle(ev.id);
        const e = sim.enemies.find((q) => q.id === ev.id);
        if (!v || !e) break;
        const y = groundHeight(e.x, e.z);
        if (e.dummy) {
          fx.ground(e.x, e.z, 0.2, 1.5, 0.5, '#7af8ff', K.shock, 0.9);
          fx.burst(e.x, y + 0.3, e.z, { n: 14, colour: '#9ffcff', speed: 1.2, up: 3, size: 0.18, life: 0.6 });
        } else {
          fx.burst(e.x, y + 0.2, e.z, { n: 16, kind: K.drop, add: false, colour: '#6a4478', colour2: '#9a6a98', speed: 3.6, up: 1.6, size: 0.14, life: 0.8, grav: 15, floor: true });
          fx.burst(e.x, y + 0.2, e.z, { n: 7, kind: K.dust, add: false, colour: '#8a5a96', speed: 1.8, up: 0.8, size: 0.4, grow: 1.1, life: 0.7, alpha: 0.7 });
          fx.ground(e.x, e.z, 0.3, 1.7, 0.5, '#ff7a9a', K.ring, 0.9);
          this.audio.play('splash', 0.6, 0.7, this.pan(e.x));
        }
        break;
      }
      case 'stage': {
        // the next stage breaks out of the ground: banner with its number and name
        const left = sim.stageCount - ev.index - 1, end = sim.mapDef.finale.swarm.length ? 'zum Schwarm' : 'zum Sieg';
        this.hud.banner(`Stufe ${ev.index + 1} · ${ev.name}`, `Neue Gegner im Feld – ${left > 0 ? `noch ${left} Stufe${left > 1 ? 'n' : ''} bis ${end}` : `danach geht es ${end}`}`, '#b98aff');
        this.audio.play('reveal', 0.8);
        fx.ground(ev.x, ev.z, 0.4, 3.4, 0.7, '#c8a0ff', K.ring, 0.8);
        break;
      }
      case 'encounter': {
        // an encounter between two stages: its mutated enemies break out of the ground round the blob
        this.hud.banner(ev.name, ev.text || (ev.leader ? `Angeführt von ${ev.leader}` : 'Mutierte Gegner brechen hervor'), '#9cf06a');
        this.audio.play('swarm', 0.5, 1.25);
        this.rig.shake(0.25);
        fx.ground(ev.x, ev.z, 0.5, 5.2, 0.8, '#9cf06a', K.ring, 0.85);
        fx.ground(ev.x, ev.z, 0.3, 3.6, 0.7, '#d8ff9a', K.shock, 0.7);
        break;
      }
      case 'encounterEnd': {
        this.hud.hint(`Begegnung geschafft! <b>${ev.name}</b>`, 2.6);
        this.audio.play('artefact', 0.45, 1.3);
        break;
      }
      case 'warp': {
        // the safety brought a stuck one near: a puff where it was and where it is now
        const e = sim.enemies.find((q) => q.id === ev.id);
        fx.burst(ev.x, groundHeight(ev.x, ev.z) + 0.3, ev.z, { n: 10, kind: K.dust, add: false, colour: '#8a5a96', speed: 1.6, up: 0.8, size: 0.36, grow: 1, life: 0.6, alpha: 0.6 });
        if (e) {
          fx.burst(e.x, groundHeight(e.x, e.z) + 0.2, e.z, { n: 14, kind: K.drop, add: false, colour: '#6a4478', colour2: '#9a6a98', speed: 3.2, up: 1.4, size: 0.13, life: 0.7, grav: 15, floor: true });
          fx.ground(e.x, e.z, 0.3, 1.6, 0.5, '#ff7a9a', K.ring, 0.9);
        }
        break;
      }
      case 'swarm': {
        this.seen.add('worm');
        this.present(this.caterpillar.face.x, this.caterpillar.face.z + 1.2, 0.78, 2.2);
        this.caterpillar.rear();
        this.hud.banner('Letzter Schwarm!', 'Die Riesenraupe ruft ihn herbei', '#ff5a82');
        this.audio.play('swarm', 1);
        break;
      }
      case 'levelup': {
        this.slow = 0.7;
        const p = this.blobPos(sim.main.id);
        fx.ground(p.x, p.z, 0.3, 3.6, 0.7, '#ffd76a', K.shock, 1);
        fx.ground(p.x, p.z, 2.6, 2.8, 0.9, '#ffc040', K.pool, 0.9);
        fx.burst(p.x, p.y - 0.6, p.z, { n: 44, kind: K.spark, colour: '#ffd76a', colour2: '#ffffff', speed: 4, up: 2.6, size: 0.13, life: 0.8, spread: 0.9, drag: 1.4 });
        this.blobs.get(sim.main.id)?.flash('#ffe9a0', 0.5);
        this.blobs.get(sim.main.id)?.bounce(4);
        this.audio.play('levelup', 0.95);
        break;
      }
      case 'encoreEnd': {
        for (const [id, v] of this.beetles) {
          if (!v.dummy) continue;
          const p = v.group.position;
          fx.burst(p.x, p.y + 0.6, p.z, { n: 18, kind: K.star, colour: '#9ffcff', speed: 3.5, up: 0.9, size: 0.2, life: 0.5 });
          this.scene.remove(v.group);
          this.beetles.delete(id);
        }
        for (const v of this.dying) if (v.dummy) this.scene.remove(v.group);
        this.dying = this.dying.filter((v) => !v.dummy);
        this.phase = 'play';
        this.offer = null;
        this.hud.encore(null);
        break;
      }
      case 'command': break;
      case 'mod': {
        // what an alien's workshop changes do in the fight (small signs, existing effects only; the 3D parts come in step 4)
        const y = groundHeight(ev.x, ev.z) + 0.55, p = this.pan(ev.x), c = modDef(ev.mod)?.colour ?? '#ffffff';
        const ring = (r: number) => fx.ground(ev.x, ev.z, 0.3, r, 0.5, c, K.ring, 0.85);
        if (ev.mod === 'fluegelchen') {
          fx.burst(ev.x, y, ev.z, { n: 6, kind: K.dust, add: false, colour: c, speed: 1.6, up: 0.6, size: 0.2, grow: 0.6, life: 0.4, alpha: 0.6 });
          this.audio.play('hop', 0.3, 1.6, p);
        } else if (ev.mod === 'helm') {
          fx.burst(ev.x, y + 0.2, ev.z, { n: 6, kind: K.spark, colour: c, colour2: '#ffffff', speed: 3.4, up: 0.6, size: 0.07, life: 0.22, drag: 4 });
          this.audio.play('hit', 0.3, 1.7, p);
        } else if (ev.mod === 'stacheln') {
          fx.burst(ev.x, y, ev.z, { n: 12, kind: K.spark, colour: c, colour2: '#fff2d8', speed: 5, up: 0.5, size: 0.07, life: 0.25, drag: 3 });
          this.audio.play('snap', 0.45, 1.4, p);
        } else if (ev.mod === 'hoerner') {
          this.rig.shake(0.12);
        } else if (ev.mod === 'sprung') {
          fx.burst(ev.x, y - 0.3, ev.z, { n: 8, kind: K.dust, add: false, colour: '#b48ab8', speed: 2, up: 0.6, size: 0.24, grow: 0.7, life: 0.5, alpha: 0.55 });
          this.audio.play('hop', 0.5, 0.8, p);
        } else if (ev.mod === 'wut') {
          ring(2.2);
          fx.burst(ev.x, y, ev.z, { n: 18, kind: K.spark, colour: c, colour2: '#ffb0a0', speed: 4, up: 1.2, size: 0.09, life: 0.5, drag: 2 });
          this.audio.play('dive', 0.45, 0.6, p);
        } else if (ev.mod === 'teilen' || ev.mod === 'ruft') {
          ring(2);
          fx.burst(ev.x, y, ev.z, { n: 14, kind: K.spark, colour: c, colour2: '#ffffff', speed: 3.2, up: 1.4, size: 0.08, life: 0.45, drag: 2 });
          this.audio.play('pop', 0.6, ev.mod === 'ruft' ? 1.5 : 1.2, p);
          const horn = ev.mod === 'ruft' ? this.beetles.get(ev.id) : undefined;
          if (horn) {
            horn.call();
            // the sound leaves the bell: a few rings of dust and sparks to the side it points to
            if (horn.anchor('horn', P)) {
              fx.burst(P.x, P.y, P.z, { n: 3, kind: K.dust, add: false, colour: c, colour2: '#ffffff', speed: 2.6, up: 0.5, size: 0.2, grow: 1.1, life: 0.5, alpha: 0.55, dx: 1, dz: 0, spread: 0.3 });
              fx.burst(P.x, P.y, P.z, { n: 8, kind: K.spark, colour: c, colour2: '#ffffff', speed: 4.4, up: 0.6, size: 0.07, life: 0.4, drag: 2.4, dx: 1, dz: 0, spread: 0.5 });
            }
          }
        } else if (ev.mod === 'explosion') {
          fx.burst(ev.x, y, ev.z, { n: 30, kind: K.spark, colour: c, colour2: '#fff0b0', speed: 7, up: 1, size: 0.1, life: 0.45, drag: 2.5 });
          this.audio.play('burst', 0.9, 0.8, p);
          this.rig.shake(0.3);
        }
        break;
      }
      case 'afflict': {
        const v = this.blobs.get(ev.who);
        if (!v) break;
        const poison = ev.kind === 'gift', blood = ev.kind === 'blut', p = this.blobPos(ev.who);
        const c = blood ? '#e01834' : poison ? '#8dff5a' : '#6fd0ff';
        v.flash(blood ? '#ff3a4a' : poison ? '#7aff4a' : '#6fd0ff', 0.5);
        fx.burst(p.x, p.y, p.z, { n: 8, kind: K.drop, add: false, colour: c, colour2: blood ? '#ff8a94' : '#ffffff', speed: 2.4, up: 1.4, size: 0.1, life: 0.6, grav: 10 });
        if (blood) this.hint('blut', 'Der <b>Blutzwicker</b> reißt Wunden: du blutest ein paar Sekunden. <b>Heilen</b> stillt die Blutung.');
        this.audio.play('splash', 0.35, blood ? 0.95 : poison ? 1.5 : 1.2);
        break;
      }
      case 'bleed': {
        // Blutzwicker: the wound bleeds – red drops off the blob, a red number
        const v = this.blobs.get(ev.who);
        if (!v) break;
        const p = this.blobPos(ev.who);
        this.hud.number(p.x, p.y + 0.9, p.z, `-${ev.amount}`, 'bleed');
        fx.burst(p.x, p.y + 0.2, p.z, { n: 2 + ev.wounds, kind: K.drop, add: false, colour: '#d0102c', colour2: '#ff6a78', speed: 1, up: 1.1, size: 0.08, life: 0.5, grav: 9 });
        break;
      }
      case 'poison': {
        const v = this.blobs.get(ev.who);
        if (!v) break;
        const p = this.blobPos(ev.who);
        this.hud.number(p.x, p.y + 0.9, p.z, `-${ev.amount}`, 'poison');
        fx.burst(p.x, p.y + 0.2, p.z, { n: 3, kind: K.drop, add: false, colour: '#8dff5a', speed: 1, up: 1.2, size: 0.08, life: 0.5, grav: 8 });
        break;
      }
      case 'win':
      case 'lose': {
        this.phase = 'over';
        this.overT = 0;
        this.hud.keepLabels(new Set());
        this.audio.play(ev.e, 1);
        break;
      }
    }
  }

  private present(x: number, z: number, zoom: number, dur: number, after?: () => void) {
    this.cine = { t: 0, dur, x, z, zoom, after };
    this.hud.stage(true);
  }

  /** the two sights of the level, each shown once when the hunt comes near */
  private sights() {
    const sim = this.sim, m = sim.main;
    if (sim.time < 5 || sim.splitLeft > 0 || sim.pending > 0 || sim.over || this.hud.blocked) return;
    // as soon as the water is in the picture, at the latest after a quarter minute
    if (!this.seen.has('pond') && (Math.hypot(this.rig.target.x - POND.x, this.rig.target.z - POND.z) < 8.5 || sim.time > 16)) {
      this.seen.add('pond');
      const got = sim.gift(40);
      // the gift shows once the controls are back
      this.present(POND.x + 0.6, POND.z + 1.2, 0.68, 2.2, got ? () => { const p = this.blobPos(m.id); this.hud.number(m.x, p.y + 1, m.z, `+${got}`, 'mend huge'); this.fx.burst(p.x, p.y, p.z, { n: 20, kind: K.heart, add: false, colour: '#5af0d0', colour2: '#d8fff4', speed: 1.8, up: 2, size: 0.18, life: 1 }); this.audio.play('heal', 0.8); } : undefined);
      this.pond.leap();
      this.lastLeap = sim.time;
      this.hud.banner('Der Leuchtteich', 'Sein Wächter schenkt dir Kraft', '#2ae8d8');
      this.fx.gather(POND.x, 2.6, POND.z, this.blobPos(m.id), 40, '#7afff0', 0.24, 1.5);
      return;
    }
    if (!this.seen.has('worm') && Math.hypot(m.x - CATERPILLAR.x, m.z - CATERPILLAR.z) < 8.5) {
      this.seen.add('worm');
      this.present(this.caterpillar.face.x, this.caterpillar.face.z + 1.2, 0.74, 2);
      this.caterpillar.rear();
      this.hud.banner('Die Riesenraupe', 'Sie wacht über dieses Gebiet', '#ff8ac8');
      this.audio.play('swarm', 0.8, 1.15);
    }
  }

  private hint(key: string, text: string) {
    if (this.hintsShown.has(key)) return;
    this.hintsShown.add(key);
    this.hud.hint(text, 4);
  }

  private pick(o: Offer) {
    this.offer = o;
    this.sim.choose(o);
    const part: PartId = o.kind === 'wert' ? 'tackle' : o.part;
    for (const [, v] of this.blobs) {
      v.setParts(this.sim.parts);
      v.pop(0.78);
    }
    this.sim.startEncore(part);
    this.phase = 'encore';
    this.phaseT = 0;
    this.hud.encore(o);
    const p = this.blobPos(this.sim.main.id);
    const c = o.kind === 'wert' ? '#ffd76a' : PARTS[o.part].colour;
    this.fx.gather(p.x, p.y + 3.5, p.z, this.blobPos(this.sim.main.id), 40, c, 0.28, 0.55);
    this.fx.ground(p.x, p.z, 3.2, 0.5, 0.5, c, K.ring, 1);
    this.fx.ground(p.x, p.z, 0.4, 3.6, 0.6, c, K.shock, 1, 0.14, 0.45);
    this.blobs.get(this.sim.main.id)?.flash(c, 0.45);
    this.audio.play('grow', 1);
  }

  // ---------------------------------------------------------------- one picture
  update(dt: number) {
    SHARED.uTime.value += dt;
    this.audio.clock += dt;
    this.phaseT += dt;
    const sim = this.sim;
    let world = dt;

    if (this.phase === 'intro') this.intro(dt);
    else if (this.phase === 'play' && this.cine) {
      this.cine.t += dt;
      if (this.cine.t >= this.cine.dur) { const done = this.cine.after; this.cine = null; this.hud.stage(false); done?.(); }
    } else if (this.phase === 'play' || this.phase === 'encore') {
      let k = this.phase === 'encore' ? 1 : this.speed;
      if (this.slow > 0) { this.slow -= dt; k *= 0.22; }
      if (this.hitStop > 0) { this.hitStop -= dt; k *= 0.06; }
      world = dt * k;
      this.acc = Math.min(this.acc + world, STEP * 8);
      while (this.acc >= STEP && !(this.phase === 'play' && this.cine)) {
        this.acc -= STEP;
        sim.step(STEP);
        for (const ev of sim.events.splice(0)) this.onEvent(ev);
      }
      if (this.phase === 'play' && sim.pending > 0 && this.slow <= 0 && !sim.over && sim.splitLeft <= 0 && !this.hud.blocked) {
        this.phase = 'levelup';
        this.hud.levelUp(sim.offers(), sim.level - sim.pending + 1, sim, (o) => this.pick(o));
      }
      if (this.phase === 'play' && !this.cine) this.sights();
    } else if (this.phase === 'levelup') world = dt * 0.35;
    else if (this.phase === 'over') this.ending(dt);

    // blobs
    const live = new Set<number>();
    if (this.phase !== 'title' && (this.phase !== 'intro' || this.landed)) {
      for (const b of sim.blobs) {
        if (!b.alive) continue;
        live.add(b.id);
        const v = this.blobs.get(b.id) ?? this.addBlob(b.id, b.x, b.z);
        v.setParts(sim.parts);
        const target = sim.enemies.find((e) => e.id === b.goalId) ?? sim.meteors.find((m) => m.id === b.goalId) ?? null;
        v.update(world, b, sim.flying, this.phase === 'over' || this.phase === 'levelup' ? null : target);
        if (sim.flying && b.body?.part === 'fluegel' && b.body.t > 0.28 && b.body.t < 0.64) {
          const p = v.group.position;
          this.fx.burst(p.x, p.y + 0.8, p.z, { n: 2, colour: '#ff6ac8', speed: 0.7, up: 0.2, size: 0.22, grow: 0.04, life: 0.24, alpha: 0.55, spread: 0.3 });
          this.fx.burst(p.x, p.y + 0.9, p.z, { n: 1, kind: K.spark, colour: '#ffc8f0', speed: 2.2, up: 0.8, size: 0.05, life: 0.45, grav: 6, spread: 0.7 });
        }
        // bleeding: red drops run off the blob, more with more wounds
        if (b.bleed > 0 && Math.random() < world * (2 + b.bleedN * 2.5)) {
          const p = v.group.position, r = v.radius;
          this.fx.burst(p.x + (Math.random() - 0.5) * r, p.y + r * (0.6 + Math.random() * 0.6), p.z + (Math.random() - 0.5) * r, { n: 1, kind: K.drop, add: false, colour: '#c8102a', colour2: '#ff5a6a', speed: 0.3, up: 0.2, size: 0.075, life: 0.6, grav: 9 });
        }
        // dazed by a stare: a turning spiral over the blob, as long as it lasts
        if (b.daze > 0) {
          const p = v.group.position, r = v.radius;
          this.fx.mark(p.x, p.y + r * 1.9 + 0.35 + Math.sin(SHARED.uTime.value * 6) * 0.05, p.z, 0.34 * Math.min(1, b.daze * 4 + 0.3), HYPNO_C);
        }
        const dx = b.x - POND.x, dz = b.z - POND.z;
        if (sim.flying && Math.hypot(dx, dz) < pondRadius(Math.atan2(dz, dx)) && Math.random() < world * 7) this.pond.ripple(b.x, b.z, 0.5);
      }
    }
    for (const [id, v] of this.blobs) if (!live.has(id) && this.phase !== 'over') { this.scene.remove(v.group); this.blobs.delete(id); }

    // prey
    for (const [id, v] of this.beetles) {
      const e = sim.enemies.find((q) => q.id === id && q.alive) ?? null;
      if (!v.update(world, e, SHARED.uTime.value)) { this.scene.remove(v.group); this.beetles.delete(id); continue; }
      if (e && e.def.healer && Math.random() < world * 3) this.fx.burst(e.x, v.y + 0.7, e.z, { n: 1, colour: '#6affc0', speed: 0.4, up: 1.8, size: 0.14, life: 0.9, spread: 0.4 });
      if (e && (e.def.mods?.length || e.variant) && !e.dummy) this.signs(v, e, world);
      // Hypnoblick: while it stares the eyes glow, brighter towards the end (the warning)
      if (e && e.stare > 0) {
        v.gaze(P);
        const k = 1 - e.stare / HYPNO.warn;
        this.fx.halo(P.x, P.y, P.z, 0.55 + k * 0.6, HYPNO_C, 0.5 + k * 0.5);
        if (Math.random() < world * 14) this.fx.burst(P.x, P.y, P.z, { n: 1, kind: K.ring, colour: '#ffe04a', speed: 0, up: 0, size: 0.2, grow: 0.9, life: 0.35, alpha: 0.8 });
      }
    }
    this.dying = this.dying.filter((v) => { const keep = v.update(world, null, SHARED.uTime.value); if (!keep) this.scene.remove(v.group); return keep; });

    // shots
    for (const [id, m] of this.shots) {
      const s = sim.shots.find((q) => q.id === id);
      if (!s) { this.scene.remove(m); this.shots.delete(id); continue; }
      const age = SHARED.uTime.value - m.userData.born;
      const lift = s.foe ? 0.65 : 0.9;
      m.position.set(s.x, groundHeight(s.x, s.z) + lift + Math.sin(Math.min(1, age * 2.4) * Math.PI) * 0.4, s.z);
      m.rotation.set(age * 7, Math.atan2(s.vx, s.vz), age * 5);
      m.scale.setScalar((s.foe ? 1 : 1.15) * (1 + Math.sin(age * 30) * 0.12));
      const c = m.userData.colour as THREE.Color;
      this.fx.halo(m.position.x, m.position.y, m.position.z, 0.62, c, 0.75);
      if (Math.random() < world * 50) this.fx.burst(m.position.x, m.position.y, m.position.z, { n: 1, colour: `#${c.getHexString()}`, speed: 0.6, up: 0.2, size: 0.17, grow: 0.02, life: 0.34 });
    }

    // artefacts
    const stars = sim.artefacts.has('sterne') && this.phase !== 'title';
    this.stars.forEach((m, i) => {
      m.visible = stars;
      if (!stars) return;
      const [x, z] = sim.starAt(i);
      m.position.set(x, groundHeight(x, z) + 0.85 + Math.sin(SHARED.uTime.value * 3 + i) * 0.12, z);
      m.rotation.set(0.3, SHARED.uTime.value * 5 + i, 0.5);
      this.fx.halo(x, m.position.y, z, 0.55, new THREE.Color('#ffcf4a'), 0.6);
      if (Math.random() < world * 14) this.fx.burst(x, m.position.y, z, { n: 1, kind: K.star, colour: '#ffe690', speed: 0.3, up: 0, size: 0.17, life: 0.45 });
    });
    for (const g of this.artefactGems) {
      g.t += world;
      const home = this.blobPos(sim.main.id);
      const rise = Math.min(1, g.t / 0.6), go = clamp((g.t - 0.9) / 0.4);
      g.m.position.copy(g.from).setY(g.from.y + easeBack(rise) * 1.7).lerp(home, go * go);
      g.m.rotation.y = g.t * 7;
      g.m.scale.setScalar((0.3 + easeBack(rise) * 0.8) * (1 - go * 0.7));
      const c = new THREE.Color(g.colour);
      this.fx.halo(g.m.position.x, g.m.position.y, g.m.position.z, 1.5 * (1 - go * 0.5), c, 0.55);
      this.fx.halo(g.m.position.x, g.m.position.y, g.m.position.z, 1.9, c, 0.5, K.star);
      if (g.t >= 1.3) this.scene.remove(g.m);
    }
    this.artefactGems = this.artefactGems.filter((g) => g.t < 1.3);

    // living world
    if (this.phase === 'play' && !this.cine && sim.time - this.lastLeap > 13 && Math.hypot(this.rig.target.x - POND.x, this.rig.target.z - POND.z) < 9) { this.lastLeap = sim.time; this.pond.leap(); }
    this.pond.update(world);
    const focus = this.phase === 'title' ? { x: 0, z: -2 } : sim.main;
    this.caterpillar.update(world, focus.x, focus.z);
    for (const m of this.meteors) {
      m.update(world);
      if (m.burstAt < 0 && Math.random() < world * 2.2) this.fx.burst(m.x, m.y + 0.9, m.z, { n: 1, colour: `#${(m.rock.material as THREE.ShaderMaterial).uniforms.uHeat.value.getHexString()}`, speed: 0.3, up: 4, size: 0.12, life: 1.2, spread: 0.6 });
    }
    this.landingRock?.update(world);
    this.ambient += world;
    while (this.ambient > 0.24) {
      this.ambient -= 0.24;
      const t = this.rig.target;
      const x = t.x + (Math.random() - 0.5) * this.rig.viewW * 1.1, z = t.z + (Math.random() - 0.5) * this.rig.viewH;
      this.fx.burst(x, 0.4 + Math.random() * 2.2, z, { n: 1, colour: Math.random() < 0.6 ? '#ffb8e8' : '#a8fff0', speed: 0.35, up: 0.8, size: 0.07, life: 3.4, drag: 0.1, alpha: 0.75 });
    }

    // marker and labels
    const m = sim.main;
    const marked = this.phase === 'play' ? sim.enemies.find((e) => e.id === (sim.focus || m.goalId) && e.alive) : undefined;
    this.marker.visible = !!marked;
    if (marked) {
      this.marker.position.set(marked.x, groundHeight(marked.x, marked.z) + 0.12, marked.z);
      this.marker.scale.setScalar(marked.r * (sim.focus ? 1.9 : 1.6));
      (this.marker.material as THREE.ShaderMaterial).uniforms.uHot.value = sim.focus ? 1 : 0;
    }
    // guardians: a ring under each, and their banner the first time one wakes
    let gr = 0;
    for (const e of sim.enemies) {
      if (!e.unique || !e.alive || this.phase === 'title' || !this.beetles.has(e.id)) continue;
      const ring = this.guardRings[gr++];
      if (ring) { ring.visible = true; ring.position.set(e.x, groundHeight(e.x, e.z) + 0.11, e.z); ring.scale.setScalar(e.r * 2.1); }
      if (e.aggro && this.phase === 'play' && !this.met.has(e.id)) {
        this.met.add(e.id);
        this.hud.banner(e.unique.name, e.unique.text || (e.unique.lead ? 'Führt diese Begegnung an' :'Ein Wächter stellt sich dir'), '#d6a0ff');
        this.audio.play('swarm', 0.45, 1.3, this.pan(e.x));
      }
    }
    for (let i = gr; i < this.guardRings.length; i++) this.guardRings[i].visible = false;

    // effects play out at full pace while the blob holds still, so no blast stays frozen behind the cards
    this.fx.update(this.phase === 'levelup' ? dt : world);
    this.camera(dt);
    this.rig.update(dt, this.phase === 'intro' || this.cine ? 4.6 : 3.4);
    this.place();

    const shown = new Set<number>();
    if (this.phase === 'play' || this.phase === 'encore') {
      for (const e of sim.enemies) {
        const v = this.beetles.get(e.id);
        if (!v || !e.alive || (e.dummy && this.phase !== 'encore')) continue;
        if (!e.dummy && Math.hypot(e.x - m.x, e.z - m.z) > 11) continue;
        if (e.dummy) continue;
        const [x, y] = this.rig.project(e.x, v.y + v.head, e.z);
        this.hud.label(e.id, x, y, clamp(e.hp / e.max), e.level, e.dummy, sim.focus === e.id, e.unique?.name);
        shown.add(e.id);
      }
      if (sim.time > 5) this.hint('tap', 'Tippe einen Gegner an, um ihn zu jagen');
      if (m.hp / m.max < 0.45 && sim.healCd <= 0) this.hint('heal', 'Wenig Leben? <b>Heilung</b> drücken!');
      if (sim.time > 22 && sim.splitCd <= 0) this.hint('split', '<b>Teilung</b>: drei Blobs jagen zugleich');
    }
    this.hud.keepLabels(shown);
    if (this.phase !== 'title') this.hud.update(sim, dt);
    this.hud.step(dt);
    this.hud.stepNumbers(world, (x, y, z) => this.rig.project(x, y, z));

    this.hurtK = damp(this.hurtK, m.hp / m.max < 0.3 && this.phase === 'play' ? 0.22 + Math.sin(SHARED.uTime.value * 5) * 0.08 : 0, 4, dt);
    this.healK = damp(this.healK, 0, 2.6, dt);
    this.flashK = damp(this.flashK, 0, 7, dt);
    this.dimK = damp(this.dimK, this.phase === 'levelup' ? 0.78 : this.phase === 'encore' ? 0.18 : this.phase === 'over' && this.overT > 1.4 ? 0.55 : 0, 5, dt);
    const u = this.screen.last.uniforms;
    u.uHurt.value = this.hurtK; u.uHeal.value = this.healK; u.uFlash.value = this.flashK; u.uDim.value = this.dimK;
    const p = this.blobs.get(m.id);
    if (p) {
      const [x, y] = this.rig.project(p.group.position.x, p.group.position.y + 0.7, p.group.position.z);
      (u.uFocus.value as THREE.Vector2).set(x / window.innerWidth, 1 - y / window.innerHeight);
    }
  }

  /** rings under the blobs, and where they are on screen so effects can make room */
  private place() {
    const dpr = this.screen.renderer.getPixelRatio();
    const views = [...this.blobs.entries()].sort((a, b) => Number(b[0] === this.sim.main.id) - Number(a[0] === this.sim.main.id)).map((e) => e[1]);
    for (let i = 0; i < 3; i++) {
      const v = views[i], ring = this.rings[i];
      ring.visible = !!v && this.phase !== 'over';
      if (!v) { HERO.value[i].set(0, 0, 0); continue; }
      const p = v.group.position;
      ring.position.set(p.x, groundHeight(p.x, p.z) + 0.1, p.z);
      ring.scale.setScalar(v.radius * 1.5);
      const [x, y] = this.rig.project(p.x, p.y + v.radius * 0.8, p.z);
      const [ex] = this.rig.project(p.x + v.radius * 1.2, p.y + v.radius * 0.8, p.z);
      HERO.value[i].set(x * dpr, (window.innerHeight - y) * dpr, Math.abs(ex - x) * dpr);
    }
  }

  /** split up: pull back just far enough that all three stay in the picture */
  private wide() {
    const xs = this.sim.blobs.filter((b) => b.alive).map((b) => b.x);
    const across = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
    return Math.min(1.28, Math.max(1.08, (across + 3.2) / 13.2));
  }

  private camera(dt: number) {
    const sim = this.sim, m = sim.main, rig = this.rig;
    if (this.phase === 'title') {
      const t = SHARED.uTime.value * 0.16;
      rig.zoom = 1.0;
      rig.look(Math.sin(t) * 3.2 - 0.6, -2.4 + Math.cos(t * 0.8) * 2.4);
      return;
    }
    if (this.phase === 'intro' && this.phaseT < this.tour) {
      const worm = this.phaseT < 1.5;
      rig.zoom = worm ? 0.66 : 0.7;
      if (worm) rig.look(this.caterpillar.face.x, this.caterpillar.face.z + 1.5);
      else rig.look(POND.x + 0.8, POND.z + 0.8);
      return;
    }
    if (this.phase === 'intro') {
      rig.zoom = this.landed ? 0.88 : 1.02;
      rig.look(LANDING.x - 0.9, LANDING.z - 0.4);
      return;
    }
    if (this.cine) {
      rig.zoom = this.cine.zoom;
      rig.look(this.cine.x, this.cine.z);
      return;
    }
    let x = 0, z = 0, n = 0;
    for (const b of sim.blobs) { if (!b.alive) continue; x += b.x; z += b.z; n++; }
    x /= n || 1; z /= n || 1;
    if (!n) { x = m.x; z = m.z; }
    const target = sim.enemies.find((e) => e.id === m.goalId);
    if (target && this.phase === 'play') {
      const d = Math.hypot(target.x - x, target.z - z);
      if (d < 9) { x += (target.x - x) * 0.22; z += (target.z - z) * 0.22; }
    }
    const close = this.phase === 'encore' || this.phase === 'levelup';
    rig.zoom = close ? Math.max(0.6, 12.4 / rig.viewH + 0.22) : this.phase === 'over' ? 0.72 : sim.splitLeft > 0 ? this.wide() : 1;
    if (this.phase === 'encore' && sim.encore && (sim.encore.part === 'sporen' || sim.encore.part === 'fluegel')) rig.zoom += 0.1;
    // keep the blob a little above the middle, clear of the buttons
    rig.look(x, z + rig.viewH * rig.zoom * (close ? 0.015 : 0.055));
    void dt;
  }

  private intro(dt: number) {
    const f = this.faller;
    const FALL = 1.15;
    if (this.phaseT < this.tour) {
      if (this.beat === 0 && this.phaseT > 0.25) { this.beat = 1; this.caterpillar.rear(); this.audio.play('swarm', 0.9, 1.1); }
      if (this.beat === 1 && this.phaseT > 1.75) { this.beat = 2; this.pond.leap(); }
      return;
    }
    const t = this.phaseT - this.tour;
    if (f && t < FALL) {
      if (!f.group.visible) { f.group.visible = true; this.audio.play('fall', 0.9); }
      const k = t / FALL, e = k * k;
      const x = LANDING.x + (1 - e) * 4.6, y = (1 - e) * 17, z = LANDING.z - (1 - e) * 11;
      f.update(dt);
      f.group.position.set(x - LANDING.x, y, z - LANDING.z);
      f.rock.rotation.x += dt * 7; f.rock.rotation.y += dt * 4;
      f.group.children[1].visible = false;
      this.fx.burst(x, y + 0.7, z, { n: 5, colour: '#ff8a2a', colour2: '#ffe08a', speed: 1.2, up: 1.4, size: 0.75, grow: 0.12, life: 0.45, spread: 0.35 });
      this.fx.burst(x, y + 0.7, z, { n: 3, kind: K.spark, colour: '#ffd06a', speed: 4, up: 1.6, size: 0.12, life: 0.5 });
      this.fx.burst(x + 0.3, y + 1.2, z - 0.5, { n: 1, kind: K.dust, add: false, colour: '#5a3a68', speed: 0.5, up: 1, size: 0.6, grow: 1.6, life: 0.9, alpha: 0.55 });
      this.fx.ground(LANDING.x, LANDING.z, 0.4 + k * 2, 0.4 + k * 2, 0.09, '#ff8a3a', K.pool, 0.3 + k * 0.6);
    } else if (f && !this.landed) {
      this.landed = true;
      f.group.position.set(0, 0, 0);
      f.group.visible = true;
      f.group.children[1].visible = true;
      f.burst();
      this.landingRock = f;
      this.faller = null;
      const y = groundHeight(LANDING.x, LANDING.z);
      this.rig.shake(1); this.flashK = 0.18;
      this.fx.ground(LANDING.x, LANDING.z, 0.5, 6, 0.75, '#ffb06a', K.shock, 1);
      this.fx.ground(LANDING.x, LANDING.z, 0.3, 4.4, 1.0, '#ffe8c8', K.ring, 0.8, 0.14, 0.1);
      this.fx.ground(LANDING.x, LANDING.z, 3.4, 4, 1.6, '#ff8a3a', K.pool, 0.6);
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * TAU;
        this.fx.burst(LANDING.x + Math.cos(a) * 0.9, y + 0.2, LANDING.z + Math.sin(a) * 0.9, { n: 1, kind: K.dust, add: false, colour: '#a87ab0', colour2: '#e0b8d0', speed: 4.8, up: 0.25, size: 0.55, grow: 1.7, life: 1.1, alpha: 0.8, dx: Math.cos(a), dz: Math.sin(a), drag: 3 });
      }
      this.fx.burst(LANDING.x, y + 0.6, LANDING.z, { n: 60, kind: K.spark, colour: '#ff8a3a', colour2: '#fff0c0', speed: 12, up: 1, size: 0.14, life: 0.7, drag: 2.4 });
      this.fx.splat(LANDING.x, LANDING.z, 1.7, '#4e2c5c', 18);
      this.caterpillar.boom();
      this.audio.play('landing', 1);
      const b = this.sim.main;
      b.yaw = 0.25;
      const v = this.addBlob(b.id, b.x, b.z);
      v.pop(0.1);
      v.bounce(-6);
    }
    if (this.landed && t > FALL + 0.65) this.hud.show();
    if (this.landed && t > FALL + 1.35) {
      this.phase = 'play';
      this.phaseT = 0;
    }
  }

  private ending(dt: number) {
    const before = this.overT;
    this.overT += dt;
    const win = this.sim.over === 'win';
    const m = this.sim.main;
    if (win) {
      m.yaw += dt * Math.max(0, 3 - this.overT) * 3;
      if (Math.floor(before * 2.4) !== Math.floor(this.overT * 2.4) && this.overT < 3.2) {
        this.blobs.get(m.id)?.bounce(5);
        const p = this.blobPos(m.id);
        this.fx.burst(p.x, p.y + 1, p.z, { n: 34, kind: K.star, colour: ['#ffd76a', '#ff7ac0', '#7affd0'][Math.floor(this.overT * 2.4) % 3], speed: 6, up: 1.4, size: 0.26, life: 1, grav: 5, drag: 1.4 });
        this.fx.ground(p.x, p.z, 0.4, 3.4, 0.6, '#ffd76a', K.ring, 0.9);
      }
    }
    if (!this.resultShown && this.overT > 1.7) {
      this.resultShown = true;
      this.hud.results(this.sim, win);
    }
  }

  render() {
    const renderer = this.screen.renderer;
    renderer.info.reset();
    this.frame++;
    if (this.staticDirty > 0) {
      this.staticDirty--;
      this.shadowStatic.render(renderer, this.scene, GROUND.x + GROUND.w / 2, GROUND.z + GROUND.d / 2, GROUND.w, GROUND.d, 2, 1.5);
    }
    if (this.tier === 0 || this.frame % 2 === 0) {
      const t = this.rig.target;
      this.shadowDynamic.render(renderer, this.scene, t.x, t.z - 2, 32, 44, 1, 1.4);
    }
    this.screen.render(this.scene, this.rig.camera);
  }
}
