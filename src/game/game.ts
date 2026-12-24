import { gameStore } from 'spiel-kit/storage.ts';
/** The director: runs the simulation, keeps the picture in step with it and turns every event into motion, light and sound. */
import * as THREE from 'three';
import { clamp, damp, easeBack, TAU } from '../core/math.ts';
import { at, ball, Builder, mixCol } from '../gfx/builder.ts';
import { litMaterial } from '../gfx/materials.ts';
import { Fx, HERO, K, makeGlows } from '../gfx/fx.ts';
import { KampfFx } from '../gfx/kampffx.ts';
import { KampfGefuehl } from '../gfx/kampfgefuehl.ts';
import { GegnerZeichen } from '../gfx/gegnerzeichen.ts';
import { Screen } from '../gfx/screen.ts';
import { ShadowMap } from '../gfx/shadow.ts';
import { SHARED } from '../gfx/shared.ts';
import { GROUND } from '../world/ground.ts';
import { World } from '../world/world.ts';
import { Pond } from '../world/pond.ts';
import { Caterpillar } from '../world/caterpillar.ts';
import { MeteorView } from '../world/meteor.ts';
import { BlobView, playerHero } from '../creatures/blob.ts';
import { Beetle } from '../creatures/beetles.ts';
import { BossView, BossWarn } from '../creatures/boss.ts';
import { BossBar } from '../ui/bossbar.ts';
import { warmUp } from '../creatures/modparts.ts';
import { Audio } from '../audio/audio.ts';
import { Hud } from '../ui/hud.ts';
import { portraits, type Portraits } from '../ui/icons.ts';
import { ARTEFACTS, PARTS, SPECIES } from './data.ts';
import { modDef, setGebiet, type ModId } from './aliens.ts';
import { onPois } from './pois.ts';
import { onEncounters } from './encounters.ts';
import { DEFAULT_PLANET, onPlanets, runSeed, takeTestRun, testRunFromUrl, type Teilchen } from './planetprofile.ts';
import { gmUnlocked } from '../ui/gm.ts';
import { currentBlob, onBlob } from './blobprofile.ts';
import { kampf } from './kampfanalyse.ts';
import { CATERPILLAR, groundHeight, HAS_CATERPILLAR, HAS_POND, LANDING, POND, pondRadius, RADIANT_STONES } from './layout.ts';
import { FANGPFLANZE, STRAHLSTEIN } from './karte.ts';
import { karteFuer } from './kartenspiel.ts';
import { Rig, SICHT } from './camera.ts';
import { HYPNO, Sim, type Enemy, type Ev, type Offer } from './sim.ts';
import { stufeText } from './stufen.ts';
import { DnaLauf } from './dna.ts';
import { erfolgDef, erfolgeLaufStart, erfolgeSichern } from './erfolge.ts';
import { ArchivLauf } from './archiv.ts';
import { evoBoni } from './evolution.ts';
import { skillProfil } from './skilltree/lauf.ts';
import { shopRanks } from './sternshop.ts';
import { setzeArchivRenderer } from '../ui/archivbilder.ts';
import { ABLAUF, ATTR_UP, attrPlus, currentHero, kampfTempo } from './helden.ts';
import { naechsteWahl, wahlKopf } from './ablauf.ts';
import { startTutorial, tutorialGesehen, TUT_ZEIT, type Tutorial } from '../ui/tutorial.ts';
import { BOSS_TIMES, onBoss } from './boss.ts';
import { stepCap } from './gmlive.ts';
import { belohnungText, tippZiel } from './geheimnis.ts';
import { bucheKristalle } from './freischalt.ts';
import { EXPEDITION_BONUS, nimmStart, stationFrei, type StartWahl } from './spielmodi.ts';
import { versuchAktuell, versuchStarten } from './galaxien.ts';
import { planetName as stationPlanetName, stationAbschliessenById, stationKonfigById, stationenVon } from './stationen.ts';
import { npcKonfiguriert, npcBesuchSchluessel } from './npcflow.ts';
import { verbraucheNpcStartArtefakte } from './npcbegegnungen.ts';
import { ICON } from '../ui/icons.ts';
import { CURRENCY_ICON } from '../ui/lobbyicons.ts';

type Phase = 'title' | 'intro' | 'play' | 'levelup' | 'over';
const STEP = 1 / 60;
/** the opening flight: the caterpillar first, then the pond, then the crash */
const TOUR = 2.7;
/** where an effect of a part starts (reused, the loop must not make garbage) */
const P = new THREE.Vector3();
const Q = new THREE.Vector3();
/** the yellow of the Nippelzwicker's spirals and of the daze */
const HYPNO_C = new THREE.Color('#ffe04a');
/** the planet's weather (src/game/planetprofile.ts, `klima.teilchen`): particles per second at full density; the night light round the blob */
const WEATHER_RATE: Record<Teilchen, number> = { keine: 0, schnee: 14, asche: 9, leuchten: 6, staub: 8 };
const NIGHT_GLOW = new THREE.Color('#bff6ff');
const heatOf: Record<string, string> = Object.fromEntries(Object.entries(ARTEFACTS).map(([id, a]) => [id, a.colour]));
/** Gespräch 8, Schritt 3: the colour of a found secret's sparkle and toast, by its reward (an artefact takes its own) */
const SECRET_COLOUR: Record<string, string> = { keine: '#c8a0ff', erfahrung: '#d29aff', heilung: '#5af08a', artefakt: '#ffd86a', kristalle: '#6ee3ff' };
const SOURCE_COLOUR: Record<string, string> = { tackle: '#ffb07a', schere: '#ffc23a', fluegel: '#ff7ad0', panzer: '#52f0c8', sporen: '#c8ff4a', fuehler: '#6aecff', sterne: '#ffe27a', glut: '#ff8a2a',
  stirnauge: '#f2dc62', dornenpanzer: '#e04878', spiegelhaut: '#a8dcff', rammfaust: '#ff7a3c', stachelruecken: '#c07aff', klettfuesse: '#7de06a', sprungfuesse: '#ffc23a', platzkapsel: '#ff5a4a' };
/** the boss's events (src/game/sim.ts) and the glow of its core (reused, the loop must not make garbage) */
type BossEv = Extract<Ev, { e: 'bossIntro' | 'bossArrive' | 'bossTell' | 'bossAct' | 'bossShieldEnd' | 'bossBlock' | 'bossPhase' | 'bossBrood' | 'bossHeal' | 'bossDown' }>;
const BOSS_GLOW = new THREE.Color('#ff6a3a');

export class Game {
  readonly screen: Screen;
  readonly scene = new THREE.Scene();
  readonly rig = new Rig();
  readonly audio = new Audio();
  readonly hud: Hud;
  /** the pictures of the parts and species (the HUD's; the GM live bar shows them too) */
  readonly art: Portraits;
  readonly fx = new Fx();
  /** Gespräch 10, Schritt 3: how the heroes' fight looks (wind-up, impact, shots, crits, slam, shield, mana) – src/gfx/kampffx.ts */
  private kfx = new KampfFx({
    fx: this.fx, rig: this.rig, audio: this.audio,
    sim: () => this.sim,
    view: (id) => this.blobs.get(id),
    stop: (s) => { this.hitStop = Math.max(this.hitStop, s); },
    flash: (k) => { this.flashK = Math.max(this.flashK, k); },
    pan: (x) => this.pan(x),
    number: (x, y, z, text, cls) => this.hud.number(x, y, z, text, cls),
  });
  /** Runde 3, Schritt 2: Federn, Quetschen/Dehnen, Rückstoß, Treffer- und Todesreaktion je Art, Heilung, Schild (src/gfx/kampfgefuehl.ts) */
  private kg = new KampfGefuehl({
    fx: this.fx, audio: this.audio, sim: () => this.sim,
    gegner: (id) => this.beetles.get(id), held: (id) => this.blobs.get(id), pan: (x) => this.pan(x),
  });
  /** Runde 3, Schritt 3: die Ansagen der Gegner – Zielmarke des Springers, Ruf des Beschwörers, Stampf-Ring (src/gfx/gegnerzeichen.ts) */
  private zeichen = new GegnerZeichen({ scene: this.scene, fx: this.fx });
  sim = new Sim(runSeed());
  /** the run that plays: its planet and seed (`fixed`: the GM's test run named the seed, so a restart keeps it) */
  run = { planet: DEFAULT_PLANET, seed: 0, fixed: false };
  /** the GM's test run that plays now (`takeTestRun`, src/game/planetprofile.ts; null = a player's run): only then the GM live bar is there
   * (src/ui/gmlive.ts). A restart keeps it, the lobby ends it */
  gmRun: { planet: string; seed: number | null } | null = null;
  /** Runde 3, Phase 2/3: the DNA of a player's run (its run id, booked exactly once – src/game/dna.ts); null = no player run (lobby, GM test run) */
  dnaLauf: DnaLauf | null = null;
  /** Runde 3, Phase 3/3: what a player's run adds to the research archive (src/game/archiv.ts); null = no player run (lobby, GM test run) */
  archivLauf: ArchivLauf | null = null;
  /** the GM live bar's hook (src/ui/gmlive.ts): a tap on the field it takes first (true = used), and one call per picture */
  gmHook: { tap(x: number, y: number): boolean; frame(dt: number): void } | null = null;
  /** Gespräch 8: ground, props, lights, a map's water and secrets – rebuilt in `reset` when the level changed (src/world/world.ts) */
  private world!: World;
  private get ground(): THREE.Mesh { return this.world.ground; }
  /** Gespräch 8, for step 3 (tapping a secret): id → its object in the world (`userData.secretId`; the run's list is `sim.secrets`) */
  get secretViews(): ReadonlyMap<string, THREE.Object3D> { return this.world.secrets; }
  /** the planet's weather: particles owed, time to the next pulse of the radiation fields, the last crackle */
  private weatherT = 0;
  private zoneT = 0;
  private radT = -9;
  phase: Phase = 'title';
  paused = false;
  speed = 1;
  /** Gespräch 10, Runde 2: das Werte-Feld links ist offen → der laufende Kampf in Zeitlupe (`kampfTempo`, Faktor WERTE_ZEITLUPE in helden.ts) */
  zeitlupe = false;
  auto =gameStore.getItem('ab.auto') !== '0';
  tier = 0;
  private pond = new Pond();
  private caterpillar = new Caterpillar();
  private meteors: MeteorView[] = [];
  private blobs = new Map<number, BlobView>();
  private beetles = new Map<number, Beetle>();
  private dying: Beetle[] = [];
  /** blobs that died and melt away (BlobView.die / fade, Gespräch 11) */
  private fallen: BlobView[] = [];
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
  /** Gespräch 5: rings in the colour of their set under the set mutants (each its own material), and the time to their next shimmer */
  private setRings: THREE.Mesh[] = [];
  private setGlint = 0;
  private met = new Set<number>();
  /** the boss (src/creatures/boss.ts): its body (null = none on the field), the warnings on the ground, its life bar at the top
   * (src/ui/bossbar.ts); whether it was beaten (not taken off by the GM), the rumble before it breaks out, its trail of dust */
  private boss: BossView | null = null;
  private bossWarn = new BossWarn();
  private bossBar!: BossBar;
  private bossKilled = false;
  /** Auftrag 002: the planet stage the player was last told about (a new run: 1), and the encounter whose end the next "geschafft" names */
  private stufeGesagt = 1;
  private begegnungFertig = '';
  private bossRumble = 0;
  private bossTrail = 0;
  /** Phase 3: the tutorial in the first wave (src/ui/tutorial.ts; null = none now) and the seconds until it starts (-1 = not planned) */
  private tut: Tutorial | null = null;
  private tutT = -1;

  constructor(canvas: HTMLCanvasElement, host: HTMLElement) {
    this.screen = new Screen(canvas);
    const renderer = this.screen.renderer;
    this.world = new World(renderer, this.shadowStatic.texture, this.shadowStatic.rect, this.shadowDynamic.texture, this.shadowDynamic.rect, this.pond, this.caterpillar);
    this.scene.add(this.world.group, this.pond.group, this.caterpillar.group, this.fx.group, warmUp());
    const art = this.art = portraits(renderer);
    setzeArchivRenderer(renderer); // Runde 3, Phase 3/3: the archive draws the end boss once with this renderer
    this.hud = new Hud(host, {
      start: () => this.start(),
      heal: () => { if (this.phase === 'play' && !this.sim.heal()) this.hud.hint('Heilung lädt noch', 1.2); },
      split: () => { if (this.phase === 'play' && !this.sim.split()) this.hud.hint('Teilung lädt noch', 1.2); },
      command: (c) => this.sim.setCommand(c),
      pause: (on) => this.setPaused(on),
      speed: (v) => { this.speed = v; },
      restart: () => this.restart(),
      lobby: (planet) => this.toLobby(planet),
      quality: (a) => { this.auto = a; if (!a) this.setTier(0); },
      gmMode: () => !!this.gmRun, // Gespräch 11: Tempo-Regler bis 5× im Game-Master-Testlauf
      // Gespräch 10, Schritt 4: the special by button (the HUD says why when it does not go; the look comes from its events)
      special: () => this.phase === 'play' && !this.paused && this.sim.useSpecial(),
      // Gespräch 10, Runde 2: the values at the left open = slow motion
      zeitlupe: (on) => { this.zeitlupe = on; },
      // Runde 4: war das Spiel schon pausiert, bevor ein Blatt aufging? Dann lässt das Schließen es pausiert
      paused: () => this.paused,
    }, art, this.audio);
    this.bossBar = new BossBar(host);
    // Phase 3: the tutorial hears what the player does with the buttons
    this.hud.tat = (t) => this.tut?.tat(t);
    this.scene.add(this.bossWarn.group);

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
    // Gespräch 5: set mutants – a double ring in their set's colour that pulses and turns the other way round
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: SHARED.uTime, uCol: { value: new THREE.Color('#ffffff') } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uTime; uniform vec3 uCol; varying vec2 vUv;
          void main() { float r = length(vUv), a = atan(vUv.y, vUv.x);
            float line = smoothstep(0.08, 0.03, abs(r - 0.86)) * (0.55 + 0.45 * step(0.0, sin(a * 4.0 - uTime * 3.0)));
            float inner = smoothstep(0.05, 0.015, abs(r - 0.62 - 0.05 * sin(uTime * 4.0))) * 0.7;
            float glow = smoothstep(1.0, 0.7, r) * smoothstep(0.2, 0.86, r) * (0.34 + 0.12 * sin(uTime * 5.0));
            gl_FragColor = vec4(mix(uCol, vec3(1.0), line * 0.45), clamp(line + inner + glow, 0.0, 1.0) * 0.92); }`,
        transparent: true, depthWrite: false,
      });
      const m = new THREE.Mesh(this.marker.geometry, mat);
      m.visible = false; m.renderOrder = 2;
      this.setRings.push(m);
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
    const refreshWaitingRun = () => { if (this.phase === 'title') { this.newSim(this.lobbyPlanet()); this.reset(); } };
    onEncounters(refreshWaitingRun);
    onPois(refreshWaitingRun);
    // the same for the planet profiles and artefacts (src/game/planetprofile.ts)
    onPlanets(() => { if (this.phase === 'title') { this.newSim(this.lobbyPlanet()); this.reset(); } });
    // the GM's boss editor: the next run plays the new boss
    onBoss(() => { if (this.phase === 'title') { this.newSim(this.lobbyPlanet()); this.reset(); } });
    // a GM device may name a test run in the address (?planet=glutklumpen&seed=42): the next "Starten" plays it, also a locked planet
    try { if (gmUnlocked()) testRunFromUrl(location.search); } catch { /* no address */ }
    // the same for the blob of the character editor (src/game/blobprofile.ts) – once the steppers rest, not on every step
    let blobT = 0;
    onBlob(() => {
      window.clearTimeout(blobT);
      blobT = window.setTimeout(() => { if (this.phase === 'title') { this.newSim(this.lobbyPlanet()); this.reset(); } }, 350);
    });
  }

  /** a new run on `planet` (its profile: src/game/planetprofile.ts) with `seed` (missing: the GM's fixed seed, else a random one) */
  private newSim(planet: string, seed?: number | null, spielen = false, startWahl: StartWahl | null = null) {
    // Runde 3, Phase 2/3: the run before is booked now if it was not yet (quit / restart / Held wechseln / Zur Lobby mid-run = what it collected)
    this.dnaLauf?.ende(this.sim);
    if (this.dnaLauf) erfolgeSichern(this.sim);
    this.dnaLauf = null;
    this.archivLauf?.ende(this.sim);
    this.archivLauf = null;
    const fixed = typeof seed === 'number';
    this.run = { planet, seed: fixed ? seed : runSeed(), fixed };
    setGebiet(planet);
    // Gespräch 8: a run that starts plays the planet's own map (src/game/karte.ts; null = the factory map); the lobby behind stays the
    // factory level (so the GM pages there always see and save on it). `reset` rebuilds the world when the level changed.
    // Gespräch 10: the hero chosen in the lobby fights (src/game/helden.ts)
    // Ohne Startwahl bleibt der bisherige Moosmond-Ablauf der Standard.
    const ablauf = spielen && !this.gmRun && planet === ABLAUF.planet;
    // Runde 3, Phase 2/3: the bought evolution (src/game/evolution.ts) counts in player runs only – never in a GM test run
    const evo = spielen && !this.gmRun ? evoBoni() : null;
    const skills = spielen && !this.gmRun ? skillProfil() : null;
    const shop = spielen && !this.gmRun ? shopRanks() : null;
    const startArtefakte = spielen && !this.gmRun ? verbraucheNpcStartArtefakte() : null;
    const stationsListe = startWahl ? stationenVon(startWahl.planet) : [];
    const stationId = startWahl ? stationsListe[(startWahl.modus === 'einzelmission' ? Math.max(0, startWahl.station - 1) : 0)]?.id ?? null : null;
    this.sim = new Sim(this.run.seed, { planet, map: planet, karte: spielen ? karteFuer(planet, stationId) : null, hero: currentHero(), shop, evo, skills, startWahl, ablauf });
    for (const a of startArtefakte ?? []) if ((!this.sim.station || this.sim.station.artefakte.includes(a)) && (a === 'sterne' || a === 'glut' || a === 'zeit' || a in ARTEFACTS)) this.sim.artefacts.add(a);
    this.stufeGesagt = this.sim.stufe; this.begegnungFertig = '';
    if (spielen && !this.gmRun && startWahl?.modus === 'expedition' && startWahl.grad && !versuchAktuell(planet, startWahl.grad)?.laeuft) versuchStarten(planet, startWahl.grad);
    if (spielen && !this.gmRun) this.dnaLauf = new DnaLauf(planet); // a GM test run books nothing
    if (spielen && !this.gmRun) erfolgeLaufStart(); // Gespräch 11: Erfolge für Spieler-Läufe
    if (spielen && !this.gmRun) this.archivLauf = new ArchivLauf(this.sim); // Runde 3, Phase 3/3: nor does it count for the archive
  }

  private erfolgeT = 0;
  /** Gespräch 11: Lauf-Erfolge sichern; neu geschaffte kurz anzeigen */
  private erfolgeMelden(sim: Sim) {
    this.erfolgeT = sim.time;
    const neu = erfolgeSichern(sim);
    for (const id of neu) { const e = erfolgDef(id); if (e && this.phase !== 'title') this.hud.hint(`Erfolg: <b>${e.name}</b>`, 2.4); }
  }

  /** Auftrag 002: a banner title with the planet stage in front – "Stufe 3/7 · Pilzfeld" */
  private mitStufe(title: string) { return `${stufeText(this.sim.stufe, this.sim.stufen.gesamt)} · ${title}`; }

  /** the planet chosen in the lobby (Moosmond without a lobby) */
  private lobbyPlanet(): string {
    try { return this.hud.lobby.planet.id; } catch { return DEFAULT_PLANET; }
  }

  /** the planet's look in the fight: ground colour, light, haze and sky (the night follows each picture in `update`) */
  private look() {
    const k = this.sim.planet.klima;
    const u = (this.ground.material as THREE.ShaderMaterial).uniforms;
    (u.uTint.value as THREE.Color).set(k.boden);
    u.uTintK.value = this.world.tintK(k.bodenK); // Gespräch 11: a planet theme paints its own ground, the old recolour stays off
    this.screen.planet(k.licht, k.nebel, k.nebelK, k.himmel);
    this.weatherT = 0; this.zoneT = 0; this.radT = -9;
  }

  /** the colour of the radiation fields: hot orange where ash falls, else a poisonous green */
  private radColour() { return this.sim.planet.klima.teilchen === 'asche' ? '#ffa02a' : '#c8ff3a'; }

  resize(w: number, h: number) {
    this.screen.resize(w, h);
    this.rig.resize(w, h);
  }

  private reset() {
    for (const b of this.blobs.values()) this.scene.remove(b.group);
    for (const b of [...this.beetles.values(), ...this.dying, ...this.fallen]) this.scene.remove(b.group);
    for (const s of this.shots.values()) this.scene.remove(s);
    for (const m of this.meteors) this.scene.remove(m.group);
    for (const g of this.artefactGems) this.scene.remove(g.m);
    if (this.faller) this.scene.remove(this.faller.group);
    if (this.landingRock) this.scene.remove(this.landingRock.group);
    this.blobs.clear(); this.beetles.clear(); this.dying = []; this.fallen = []; this.shots.clear(); this.artefactGems = [];
    this.faller = this.landingRock = null;
    this.meteors = this.sim.meteors.map((m) => { const v = new MeteorView(m.x, m.z, heatOf[m.artefact]); this.scene.add(v.group); return v; });
    this.dropBoss();
    for (const e of this.sim.enemies) this.addBeetle(e.id);
    this.zeitlupe = false;
    this.hud.bind(this.sim);
    this.acc = this.hitStop = this.slow = this.dimK = this.hurtK = this.healK = 0;
    this.paused = false;
    this.resultShown = false;
    this.cine = null;
    this.seen.clear();
    this.met.clear();
    this.lastLeap = 0;
    this.kfx.reset();
    this.kg.reset();
    this.zeichen.reset();
    this.tutAus();
    // Gespräch 8: the run's level (its map or the factory one) – the world is rebuilt only when it changed, the old one freed
    this.world.setPlanet(this.run.planet); // Gespräch 11: … in the planet's theme (src/world/themen/), rebuilt only when level or theme changed
    this.world.showAllSecrets(); // Schritt 3: what the last run found is back
    this.staticDirty = 2;
    for (const s of this.stars) s.visible = false;
    this.look();
  }

  /** `seed`: only the GM test bar (src/ui/gmtest.ts) passes one ("Gleicher Kampf nochmal" / a typed seed); players get a fresh one */
  restart(seed?: number) {
    // the same planet again; a seed given here or fixed by the GM (test run, src/game/planetprofile.ts) stays, else a new one
    this.newSim(this.run.planet, seed ?? (this.run.fixed ? this.run.seed : undefined), true);
    this.reset();
    this.hud.hide();
    this.start(false);
  }

  /** back to the start lobby after a run: a fresh world under the title camera, the lobby on top */
  toLobby(planet?: string) {
    this.gmRun = null;
    if (planet) this.hud.lobby.zeigePlanet(planet);
    this.newSim(this.lobbyPlanet());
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
    // from the lobby: the planet chosen there – or the GM's test run (any planet, also a locked one, with its seed)
    if (flight) {
      const test = takeTestRun();
      this.gmRun = test ? { planet: test.planet, seed: test.seed } : null;
      const wahl = nimmStart();
      const start = test || (wahl?.modus === 'einzelmission' && !stationFrei(wahl.planet, wahl.station)) ? null : wahl;
      if (this.npcStationStart(start)) return;
      this.newSim(test?.planet ?? start?.planet ?? this.lobbyPlanet(), test?.seed ?? undefined, true, start);
      this.reset();
    }
    this.tour = flight ? TOUR : 0;
    this.beat = 0;
    this.phase = 'intro';
    this.phaseT = 0;
    this.landed = false;
    this.paused = false;
    this.faller = new MeteorView(LANDING.x, LANDING.z, '#ff7a3a');
    this.faller.group.visible = false;
    this.scene.add(this.faller.group);
    if (flight) { this.rig.zoom = 0.66; if (HAS_CATERPILLAR) this.rig.look(this.caterpillar.face.x, this.caterpillar.face.z + 1.5, true); else this.rig.look(LANDING.x, LANDING.z - 5, true); }
    this.npcVorKampfOeffnen();
  }

  /** Auftrag 006: reine NPC-Station (auch über die Standard-Startauswahl) – kein Kampf, Dialog öffnet sich direkt,
   * Schließen/Weiter bucht die Station und führt zurück zur Lobby-Karte. `true` = Lauf beginnt nicht. */
  private npcStationStart(start: StartWahl | null): boolean {
    if (!start || start.modus !== 'einzelmission' || !this.hud.openNpcFlow) return false;
    const def = stationenVon(start.planet).find((x) => x.nr === start.station);
    const cfg = def ? stationKonfigById(def.id) : null;
    if (!def || cfg?.typ !== 'npc') return false;
    const defs = stationenVon(start.planet);
    this.audio.unlock();
    this.hud.openNpcFlow({
      planet: start.planet, stationId: def.id, zeitpunkt: 'station', stationName: cfg.name, planetName: stationPlanetName(start.planet),
      stationNr: def.nr, stationAnzahl: defs.length, seed: 0, visitKey: npcBesuchSchluessel('station', def.id, 'station'), sim: null,
    }, () => { stationAbschliessenById(def.id); this.toLobby(); });
    return true;
  }

  /** Auftrag 006: NPC-Begegnung vor dem Kampf (nur Spieler-Stationen, nie GM-Testlauf; ohne konfigurierte Begegnung nichts).
   * Öffnet das HUD-Blatt, das das Spiel pausiert; nach „Weiter“ läuft die Landung/der Kampf weiter. */
  private npcVorKampfOeffnen() {
    const sim = this.sim, st = sim.station;
    if (!st || this.gmRun || !sim.startWahl || !this.hud.openNpcFlow) return;
    if (!npcKonfiguriert(st.planet, st.id, 'vorKampf')) return;
    const scope = this.dnaLauf?.id ?? `spiel-${sim.seed}`;
    this.hud.openNpcFlow({
      planet: st.planet, stationId: st.id, zeitpunkt: 'vorKampf', stationName: st.name, planetName: stationPlanetName(st.planet),
      stationNr: st.nr, stationAnzahl: stationenVon(st.planet).length, seed: sim.seed, runId: this.dnaLauf?.id,
      visitKey: npcBesuchSchluessel(scope, st.id, 'vorKampf'), sim,
    });
  }
  /** Auftrag 006: NPC-Begegnung nach gewonnenem Stationskampf; das HUD-Blatt pausiert, nach „Weiter“ läuft die Auswertung. */
  private npcNachSiegOeffnen(sim: Sim) {
    const st = sim.station;
    if (!st || this.gmRun || !this.hud.openNpcFlow) return;
    if (!npcKonfiguriert(st.planet, st.id, 'nachSieg')) return;
    const scope = this.dnaLauf?.id ?? `spiel-${sim.seed}`;
    this.hud.openNpcFlow({
      planet: st.planet, stationId: st.id, zeitpunkt: 'nachSieg', stationName: st.name, planetName: stationPlanetName(st.planet),
      stationNr: st.nr, stationAnzahl: stationenVon(st.planet).length, seed: sim.seed, runId: this.dnaLauf?.id,
      visitKey: npcBesuchSchluessel(scope, st.id, 'nachSieg'), sim,
    });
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
    // Gespräch 10: the chosen hero's body (UMA / PIP / BORK); a look of its own from the GM's character editor still wins (playerHero → null)
    const v = new BlobView(currentBlob(), playerHero());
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
    // the boss has its own body (src/creatures/boss.ts), not a beetle: no life label, no guardian ring
    if (e.boss) { this.addBoss(e); return null; }
    const b = new Beetle(e);
    this.beetles.set(id, b);
    this.scene.add(b.group);
    return b;
  }

  /** Gespräch 8, Schritt 3: a secret under the finger (never an invisible one, src/game/geheimnis.ts `tippZiel`) is found; false = the tap
   * goes on as before (enemies, GM bar) */
  private tapSecret(x: number, y: number) {
    const sim = this.sim;
    if (!sim.secrets.length || this.phase !== 'play' || this.paused || this.hud.blocked || sim.over) return false;
    const t = tippZiel(x, y, (a, b, c) => this.rig.project(a, b, c), sim.secrets, sim.enemies);
    if (t?.kind !== 'secret') return false;
    return sim.findSecret(t.id, sim.main.id, true);
  }

  private tap(x: number, y: number) {
    if (this.gmHook?.tap(x, y)) return;
    if (this.phase === 'intro' && this.phaseT < this.tour) { this.phaseT = this.tour; return; }
    if (this.cine) { this.cine.t = this.cine.dur; return; }
    if (this.tapSecret(x, y)) return; // Gespräch 8, Schritt 3: a secret under the finger is found (before the enemies and the GM bar)
    if (this.gmTap?.(x, y)) return; // GM test bar (src/ui/gmtest.ts): while it is open a tap on the world chooses an enemy and nothing else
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
      this.tut?.tat('ziel');
      this.hud.fx.burst(x, y, '#ff6a8a', 18, 220);
      this.hud.fx.flare(x, y, 60, '#ffb0c0');
      this.audio.play('tap', 0.9, 1.5);
    }
  }

  // ---------------------------------------------------------------- events
  private pan(x: number) { return clamp((x - this.rig.target.x) / 9, -0.7, 0.7); }

  /** Gespräch 5: the signs of the changes named after Lowkey's list (existing effects and sounds only); `y` = a little over the ground,
   * `c` = the change's colour, `p` = pan. The moving parts that react (beak, crest, stomping legs) get the beetle's `call()` pulse */
  private modSign(mod: Extract<Ev, { e: 'mod' }>['mod'], id: number, x: number, z: number, y: number, c: string, p: number) {
    const fx = this.fx, v = this.beetles.get(id), top = v ? v.group.position.y + v.head * 0.8 : y + 0.4;
    switch (mod) {
      case 'kreisch':
        // the beak opens wide, rings of sound roll out
        v?.call();
        for (let i = 0; i < 3; i++) fx.ground(x, z, 0.4, 3.4 + 0.6 + i * 0.35, 0.45, c, K.ring, 0.8, 0.14, i * 0.1);
        fx.burst(x, top, z, { n: 10, kind: K.spark, colour: c, colour2: '#ffffff', speed: 4.5, up: 0.4, size: 0.07, life: 0.35, drag: 3 });
        this.audio.play('dive', 0.5, 1.9, p);
        this.hint('kreisch', 'Das <b>Kreischmaul</b> macht dich kurz langsam. Halt Abstand, wenn es kreischt!');
        break;
      case 'schwabbel':
        // the jelly takes the blow: a wobble of pink drops
        fx.burst(x, y + 0.2, z, { n: 7, kind: K.drop, add: false, colour: c, colour2: '#ffe0f0', speed: 2.2, up: 1.2, size: 0.12, life: 0.5, grav: 9 });
        this.audio.play('pop', 0.4, 0.65, p);
        break;
      case 'elektro': {
        // a bolt from its skin to the blob that hit it
        let near = 0, nd = 1e9;
        for (const b of this.sim.blobs) { const d = Math.hypot(b.x - x, b.z - z); if (b.alive && d < nd) { nd = d; near = b.id; } }
        const to = this.blobPos(near, Q), from = P.set(x, y + 0.2, z);
        fx.bolt([from.clone(), to.clone()], c, 0.3, 0.1);
        fx.burst(to.x, to.y, to.z, { n: 10, kind: K.spark, colour: '#9af4ff', colour2: '#ffffff', speed: 4.5, up: 0.6, size: 0.08, life: 0.3, drag: 3 });
        this.audio.play('zap', 0.5, 1.35, p);
        this.hint('elektro', 'Die <b>Elektrohaut</b> schlägt zurück, wenn du sie im Nahkampf triffst.');
        break;
      }
      case 'fress':
        // it munches: crumbs and a little heart
        fx.burst(x, y + 0.3, z, { n: 6, kind: K.chunk, add: false, colour: c, colour2: '#ffe0a0', speed: 2, up: 1.4, size: 0.08, life: 0.5, grav: 10 });
        fx.burst(x, top, z, { n: 2, kind: K.heart, add: false, colour: '#6aff9a', speed: 0.8, up: 1.4, size: 0.16, life: 0.7, spin: 1 });
        this.audio.play('snap', 0.35, 0.75, p);
        break;
      case 'wuerg':
        fx.burst(x, y + 0.2, z, { n: 8, kind: K.drop, add: false, colour: c, colour2: '#e8ff9a', speed: 2.4, up: 1, size: 0.1, life: 0.5, grav: 10 });
        this.audio.play('spit', 0.55, 0.7, p);
        break;
      case 'kamm':
        // the crest stands up, spikes leave it (the shots themselves come as 'shot')
        v?.call();
        fx.burst(x, top, z, { n: 12, kind: K.spark, colour: c, colour2: '#fff0f0', speed: 4, up: 1.6, size: 0.08, life: 0.35, drag: 3 });
        this.audio.play('snap', 0.5, 1.7, p);
        break;
      case 'schleier':
        // it wraps itself in shadow (the picture fades it while `veil` runs)
        fx.burst(x, y + 0.2, z, { n: 10, kind: K.dust, add: false, colour: '#2e2048', colour2: c, speed: 1.4, up: 0.8, size: 0.32, grow: 0.9, life: 0.7, alpha: 0.6 });
        fx.ground(x, z, 0.4, 1.6, 0.6, '#3a2a68', K.pool, 0.5);
        this.audio.play('dive', 0.3, 0.55, p);
        this.hint('schleier', 'Im <b>Schattenschleier</b> geht jeder zweite Treffer daneben. Warte kurz, bis er wieder fest ist!');
        break;
      case 'trampel':
        // the stomp: a quake round its feet
        v?.call();
        fx.ground(x, z, 0.4, 2.3 + 0.9, 0.5, c, K.shock, 0.9);
        fx.ground(x, z, 0.2, 2.3 + 0.6, 0.6, '#fff0d8', K.ring, 0.7, 0.14, 0.06);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU, rx = x + Math.cos(a) * 1.2, rz = z + Math.sin(a) * 1.2;
          fx.burst(rx, groundHeight(rx, rz) + 0.15, rz, { n: 1, kind: K.dust, add: false, colour: '#a8845a', speed: 1.6, up: 0.8, size: 0.28, grow: 0.8, life: 0.5, alpha: 0.65, dx: Math.cos(a), dz: Math.sin(a) });
        }
        this.rig.shake(0.22);
        this.audio.play('slam', 0.55, 1.35, p);
        break;
      case 'zickzack':
        fx.burst(x, y - 0.3, z, { n: 6, kind: K.dust, add: false, colour: c, colour2: '#ffffff', speed: 2.2, up: 0.4, size: 0.2, grow: 0.6, life: 0.35, alpha: 0.55 });
        this.audio.play('hop', 0.4, 1.5, p);
        break;
      case 'schreck':
        // eep! the feelers shake, sweat drops fly off and it runs
        v?.call();
        fx.burst(x, top, z, { n: 8, kind: K.drop, add: false, colour: '#9fe0ff', colour2: '#ffffff', speed: 2.6, up: 1.8, size: 0.1, life: 0.6, grav: 9 });
        fx.burst(x, top + 0.3, z, { n: 3, kind: K.star, colour: c, speed: 1.2, up: 1.2, size: 0.16, life: 0.6 });
        this.audio.play('pop', 0.55, 2, p);
        break;
      case 'unbeugsam':
        // it should be down – and stands again, iron-hard
        fx.ground(x, z, 0.4, 2, 0.5, c, K.ring, 0.9);
        fx.burst(x, y + 0.3, z, { n: 16, kind: K.spark, colour: c, colour2: '#ffffff', speed: 5, up: 1.2, size: 0.09, life: 0.45, drag: 2.5 });
        fx.burst(x, top, z, { n: 6, kind: K.chunk, add: false, colour: '#5a6a88', speed: 2.4, up: 1.6, size: 0.1, life: 0.6, grav: 10 });
        this.rig.shake(0.15);
        this.audio.play('crack', 0.7, 0.8, p);
        this.hint('unbeugsam', 'Ein <b>Unbeugsamer</b> steht einmal wieder auf. Noch ein Treffer!');
        break;
    }
  }

  private blobPos(id: number, out = new THREE.Vector3()) {
    const v = this.blobs.get(id);
    if (!v) return out.set(0, 0.8, 0);
    return out.copy(v.group.position).setY(v.group.position.y + v.radius * 0.75);
  }

  private onEvent(ev: Ev) {
    const sim = this.sim, fx = this.fx;
    // Gespräch 10, Schritt 3: wind-up, the hero's shots, specials, shield, mana (src/gfx/kampffx.ts); true = done there
    this.kg.event(ev);
    this.zeichen.event(ev);
    this.archivLauf?.event(sim, ev); // Runde 3, Phase 3/3: encounters and kills for the archive
    if (this.kfx.event(ev)) return;
    switch (ev.e) {
      case 'attack': {
        const p = this.pan(ev.tx);
        if (ev.part === 'panzer') this.audio.play('dive', 0.5, 0.7);
        else if (ev.part === 'rammfaust') this.audio.play('tackle', 0.5, 0.8, p);
        else if (ev.part === 'sprungfuesse') this.audio.play('dive', 0.55, 1.15, p);
        else if (ev.part === 'stachelruecken') this.audio.play('spit', 0.5, 1.3, p);
        else if (ev.part === 'platzkapsel') this.audio.play('spit', 0.55, 0.85, p);
        break;
      }
      case 'hit': {
        const v = this.beetles.get(ev.id);
        const e = sim.enemies.find((q) => q.id === ev.id);
        // the boss: its own body; sparks at its shell (on the side of the blow), orange goo
        const bv = this.boss && this.boss.id === ev.id ? this.boss : null;
        const meteor = !v && !bv;
        const y = bv ? bv.hitY : (v?.y ?? groundHeight(ev.x, ev.z)) + 0.5;
        v?.hurt(ev.dx, ev.dz, ev.crit);
        bv?.hurt(ev.dx, ev.dz, ev.crit);
        if (meteor) break;
        const goo = bv ? '#ff8a4a' : ev.dummy ? '#9ffcff' : e ? SPECIES[e.sp].colour : SPECIES[v!.sp].colour;
        const tint = SOURCE_COLOUR[ev.source] ?? '#ffffff';
        const off = bv ? bv.r * 0.8 : 0.35, cx = ev.x - ev.dx * off, cz = ev.z - ev.dz * off;
        fx.burst(cx, y, cz, { n: ev.crit ? 12 : 6, kind: K.spark, colour: tint, colour2: '#fff6d8', speed: ev.crit ? 5.5 : 3.8, up: 0.7, size: 0.08, life: 0.2, drag: 4.5, dx: ev.dx * 0.5, dz: ev.dz * 0.5 });
        fx.burst(cx, y, cz, { n: ev.crit ? 8 : 4, kind: K.spark, colour: tint, speed: 2.4, up: 1.7, size: 0.04, life: 0.55, grav: 9, drag: 1.2 });
        fx.burst(cx, y, cz, { n: ev.crit ? 8 : 4, kind: K.drop, add: false, colour: goo, colour2: '#ffffff', speed: 3, up: 1.15, size: 0.085, life: 0.75, grav: 13, drag: 0.6, floor: true, splat: true, dx: ev.dx, dz: ev.dz });
        fx.burst(cx, y, cz, { n: 1, kind: K.star, colour: tint, speed: 0, up: 0, size: ev.crit ? 0.7 : 0.42, grow: 0.12, life: 0.13 });
        this.hud.number(ev.x, y + 0.6, ev.z, ev.crit ? `${ev.amount}!` : String(ev.amount), ev.crit ? 'crit' : ev.dummy ? 'ghost' : `s-${ev.source}`);
        const p = this.pan(ev.x);
        // Gespräch 10, Schritt 3: the hero's own blows, shots and slam (crit, shake only for big hits): src/gfx/kampffx.ts
        if (ev.source === 'tackle') { this.kfx.hit(ev, cx, y, cz); break; }
        if (ev.source === 'schere') {
          this.audio.play('snap', 0.85, 1, p);
          const yaw = Math.atan2(ev.dx, ev.dz);
          fx.slash(ev.x - ev.dx * 0.5, y + 0.05, ev.z - ev.dz * 0.5, yaw + 0.25, 0.85, '#ffa81c', -0.25, 0.5);
          fx.slash(ev.x - ev.dx * 0.5, y + 0.05, ev.z - ev.dz * 0.5, yaw - 0.25, 0.85, '#ffd45a', -0.25, Math.PI - 0.5);
          this.rig.shake(0.1);
        } else if (ev.source === 'sprungfuesse') {
          this.audio.play('hit', 0.8, 1.15, p);
          fx.slash(ev.x, y, ev.z, Math.atan2(ev.dx, ev.dz) + 1.4, 1.0, '#ffc23a', 0.1, 0.3);
          this.hitStop = Math.max(this.hitStop, 0.03);
        } else if (ev.source === 'rammfaust') {
          this.audio.play('hit', 0.85, 0.78, p);
          fx.slash(ev.x, y, ev.z, Math.atan2(ev.dx, ev.dz), 0.9, '#ff9a50', 0.1, 0.34);
          this.rig.shake(0.14);
        } else if (ev.source === 'dornenpanzer') {
          this.audio.play('hit', 0.42, 1.35, p);
          fx.burst(cx, y, cz, { n: 3, kind: K.spark, colour: '#ff8a9e', speed: 3, up: 1.2, size: 0.05, life: 0.25, drag: 2 });
        } else if (ev.source === 'spiegelhaut') {
          this.audio.play('hit', 0.42, 1.7, p);
          fx.burst(cx, y, cz, { n: 2, kind: K.star, colour: '#d8f4ff', speed: 1.4, up: 1.2, size: 0.26, life: 0.28, drag: 2 });
        } else if (ev.source === 'stachelruecken') {
          this.audio.play('hit', 0.52, 1.28, p);
        } else if (ev.source === 'platzkapsel') {
          this.audio.play('hit', 0.62, 0.86, p);
        } else this.audio.play('hit', 0.6, 1, p);
        if (ev.crit) { this.audio.play('crit', 0.7, 1, p); this.rig.shake(0.18); this.hitStop = Math.max(this.hitStop, 0.07); }
        break;
      }
      case 'miss': {
        fx.burst(ev.x, 0.3, ev.z, { n: 8, kind: K.dust, add: false, colour: '#a87ab0', speed: 2.4, up: 0.4, size: 0.22, grow: 0.65, life: 0.5, alpha: 0.6 });
        break;
      }
      case 'kill': {
        if (this.boss && this.boss.id === ev.id) { this.bossKill(ev); break; }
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
          // Gespräch 5: a set mutant bursts in its set's colour
          if (ev.set) fx.burst(ev.x, y + 0.4, ev.z, { n: 30, kind: K.spark, colour: ev.set, colour2: '#ffffff', speed: 5, up: 2.2, size: 0.1, life: 0.7, drag: 2 });
          this.hud.hint(`${ev.set ? 'Set-Mutant' : ev.elite ? 'Elite' : ev.lead ? 'Anführer' : 'Wächter'} besiegt: <b>${ev.unique}</b>${ev.set ? ` · +${ev.dna} DNA` : ''}`, 3);
          this.audio.play('artefact', 0.55, 1.15);
        }
        if (ev.xp > 0) setTimeout(() => this.audio.play('xp', 0.55, 1 + sim.xp / Math.max(1, sim.xpNeed) * 0.5), 260);
        this.rig.shake(0.16);
        this.hitStop = Math.max(this.hitStop, 0.05);
        this.blobs.get(sim.main.id)?.surge();
        break;
      }
      case 'hurt': {
        if (this.kfx.hurt(ev)) break; // the shield took the whole blow: a golden number, no red flash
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
        if (v) { this.blobs.delete(ev.id); v.die(); this.fallen.push(v); }
        this.audio.play('merge', 1, 0.6);
        break;
      }
      case 'shot': {
        const s = sim.shots.find((q) => q.id === ev.shot);
        if (!s) break;
        const kind = ev.foe ? (Math.hypot(s.vx, s.vz) < 6 ? 2 : 1) : 0;
        const m = new THREE.Mesh(this.shotGeo[kind], this.lit);
        // Gespräch 5: a glob or spike thrown by a change wears that change's colour
        m.userData.colour = new THREE.Color((s.via && modDef(s.via)?.colour) || ['#b8ff3a', '#ff5ab8', '#5ae8ff'][kind]);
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
          this.hint('hypno', `${who?.sp === 'nippel' ? 'Der <b>Gribber</b>' : 'Sein <b>Hypnoblick</b>'} fixiert dich: kurz geblendet, dann zwickt er sicher. Wenn seine Augen glühen, geh ran!`);
          this.audio.play('zap', 0.55, 0.62, this.pan(p.x));
        } else {
          // still guarded from the last time: the stare fizzles at the eyes
          fx.burst(P.x, P.y, P.z, { n: 8, kind: K.spark, colour: '#ffe04a', colour2: '#ffffff', speed: 2, up: 0.5, size: 0.06, life: 0.3, drag: 3 });
        }
        break;
      }
      case 'mend': {
        const a = this.beetles.get(ev.from), b = this.beetles.get(ev.to) ?? (this.boss && this.boss.id === ev.to ? this.boss : undefined);
        if (!a || !b) break;
        const p = a.group.position.clone().setY(a.y + 0.8), q = b.group.position.clone().setY(b.y + 0.6);
        fx.bolt([p, q], '#2aff8a', 0.4, 0.07);
        fx.burst(q.x, q.y, q.z, { n: 6, kind: K.heart, add: false, colour: '#6aff9a', speed: 1.2, up: 1.6, size: 0.18, life: 0.8, spin: 1 });
        fx.ground(q.x, q.z, 0.3, 1.1, 0.5, '#4aff8a', K.ring, 0.9);
        this.hud.number(q.x, q.y + 0.7, q.z, `+${ev.amount}`, 'mend');
        this.hint('healer', 'Der <b>Gweep</b> flickt andere. Tippe ihn an!');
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
        // the planet's drop chance: this one carried nothing
        if (ev.none) { this.hud.hint('Der Meteor war leer – hier fiel kein Artefakt', 2.2); break; }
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
      case 'secret': {
        // Gespräch 8, Schritt 3: a secret is found – a small sparkle, a reward sound, a toast with its text and what it gave; the thing goes away
        const c = ev.belohnung === 'artefakt' && ev.artefakt ? ARTEFACTS[ev.artefakt].colour : SECRET_COLOUR[ev.belohnung];
        const y = groundHeight(ev.x, ev.z) + 0.4;
        fx.burst(ev.x, y, ev.z, { n: 22, kind: K.star, colour: c, colour2: '#ffffff', speed: 2.6, up: 1.6, size: 0.16, life: 0.7, drag: 1.6 });
        fx.ground(ev.x, ev.z, 0.3, 1.8, 0.5, c, K.ring, 0.8);
        this.world.showSecret(ev.id, false);
        if (ev.belohnung === 'heilung' && ev.menge > 0) { const p = this.blobPos(ev.who); this.hud.number(p.x, p.y + 0.9, p.z, `+${ev.menge}`, 'mend'); }
        if (ev.belohnung === 'kristalle' && ev.menge > 0) {
          // the lobby's wallet (src/game/freischalt.ts): the crystals stay
          bucheKristalle(ev.menge);
        }
        const icon = ev.belohnung === 'artefakt' && ev.artefakt ? ICON[ev.artefakt]() : ev.belohnung === 'erfahrung' ? ICON.kraft() : ev.belohnung === 'heilung' ? ICON.heal() : ev.belohnung === 'kristalle' ? CURRENCY_ICON.kristalle() : ICON.target();
        this.hud.secret(ev.text, belohnungText(ev), c, icon);
        this.audio.play('artefact', 0.6, 1.25, this.pan(ev.x));
        break;
      }
      case 'spawn': {
        if (this.beetles.has(ev.id)) break; // already built by reset at launch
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
        // Auftrag 002: the planet's stage in the title ("Stufe 3/7 · Pilzfeld"), and how many stages to the end boss (or swarm / win)
        const A = sim.stufen.abschnitte, ziel = A.find((a) => a.art === 'boss') ?? A.find((a) => a.art === 'schwarm');
        const end = ziel?.art === 'boss' ? 'zum Endboss' : ziel ? 'zum Schwarm' : 'zum Sieg';
        const left = (ziel ? ziel.nr : sim.stufen.gesamt + 1) - sim.stufe - 1;
        this.hud.banner(this.mitStufe(ev.name), `Neue Gegner im Feld – ${left > 0 ? `noch ${left} Stufe${left > 1 ? 'n' : ''} bis ${end}` : `danach geht es ${end}`}`, '#b98aff');
        this.audio.play('reveal', 0.8);
        fx.ground(ev.x, ev.z, 0.4, 3.4, 0.7, '#c8a0ff', K.ring, 0.8);
        break;
      }
      case 'encounter': {
        // an encounter between two stages: its mutated enemies break out of the ground round the blob
        this.hud.banner(this.mitStufe(ev.name), ev.text || (ev.leader ? `Angeführt von ${ev.leader}` : 'Mutierte Gegner brechen hervor'), '#9cf06a');
        this.audio.play('swarm', 0.5, 1.25);
        this.rig.shake(0.25);
        fx.ground(ev.x, ev.z, 0.5, 5.2, 0.8, '#9cf06a', K.ring, 0.85);
        fx.ground(ev.x, ev.z, 0.3, 3.6, 0.7, '#d8ff9a', K.shock, 0.7);
        break;
      }
      case 'encounterEnd': {
        // Auftrag 002: when it was a stage of its own, the 'stufe' event right after says it ("Stufe 2/7 geschafft!") – one message, not two
        if (sim.stufe > this.stufeGesagt) { this.begegnungFertig = ev.name; break; }
        this.hud.hint(`Begegnung geschafft! <b>${ev.name}</b>`, 2.6);
        this.audio.play('artefact', 0.45, 1.3);
        break;
      }
      case 'stufe': {
        // Phase 3: the mutation choice already said "Stufe 1 geschafft"; the wave's banner carries the new number
        if (sim.ablauf) { this.stufeGesagt = ev.nr; break; }
        // Auftrag 002: a short "Stufe x/7 geschafft" before the next section's banner (which carries the new number)
        const weiter = sim.startWahl?.modus === 'expedition' ? ` · ${ev.name}` : '';
        this.hud.stufeGeschafft(`${stufeText(ev.von, ev.gesamt)} geschafft!${weiter}${this.begegnungFertig ? ` <b>${this.begegnungFertig}</b>` : ''}`);
        this.audio.play('artefact', 0.45, 1.3);
        this.stufeGesagt = ev.nr; this.begegnungFertig = '';
        break;
      }
      case 'welle': {
        // Phase 3: a wave of the script breaks out round the blob – its banner ("Stufe 1/2 · Welle 2/3"), the elite by its name
        const t = `Stufe ${ev.stufe}/${ev.gesamt} · `;
        if (ev.art === 'elite') this.hud.banner(t + ev.name, `Elitegegner! ${ABLAUF.elite.text}`, '#ffc23a');
        else if (ev.art === 'test') this.hud.banner('Testwelle', 'Probier deine verbesserte Kraft aus!', '#7affd8');
        else this.hud.banner(t + `Welle ${ev.nr}/${ev.von}`, ev.nr === 1 ? ev.name : `${ev.n} Gegner brechen hervor`, '#b98aff');
        this.audio.play(ev.art === 'elite' ? 'swarm' : 'reveal', ev.art === 'elite' ? 0.8 : 0.7, ev.art === 'elite' ? 0.9 : 1.1);
        if (ev.art === 'elite') this.rig.shake(0.35);
        fx.ground(ev.x, ev.z, 0.5, 5.2, 0.8, ev.art === 'elite' ? '#ffc23a' : '#c8a0ff', K.ring, 0.85);
        // the first wave of the first run: the tutorial comes a moment later (it holds the next wave back while it explains)
        if (ev.stufe === 1 && ev.nr === 1 && !tutorialGesehen() && !this.tut) this.tutT = TUT_ZEIT.start;
        break;
      }
      case 'wahl': break; // the choice opens in `update` once every level-up is taken (src/game/ablauf.ts `naechsteWahl`)
      case 'vanish': {
        // the GM took it off the field (GM live bar): a puff of dust and a soft pop where it stood, the body goes at once
        const v = this.beetles.get(ev.id);
        if (v) { this.scene.remove(v.group); this.beetles.delete(ev.id); }
        if (this.boss && this.boss.id === ev.id) this.dropBoss(true);
        fx.burst(ev.x, groundHeight(ev.x, ev.z) + 0.3, ev.z, { n: 12, kind: K.dust, add: false, colour: '#8a5a96', speed: 1.8, up: 0.9, size: 0.38, grow: 1, life: 0.6, alpha: 0.65 });
        fx.ground(ev.x, ev.z, 0.3, 1.5, 0.45, '#ffb02e', K.ring, 0.8);
        this.audio.play('pop', 0.5, 0.7, this.pan(ev.x));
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
        this.hud.banner(this.mitStufe(sim.swarmWaves > 1 ? `Schwarm 1 von ${sim.swarmWaves}` : 'Letzter Schwarm!'), 'Die Riesenraupe ruft ihn herbei', '#ff5a82');
        this.audio.play('swarm', 1);
        break;
      }
      case 'wave': {
        // a later wave of the planet's final swarm
        const last = ev.index + 1 >= ev.of, b = sim.main;
        this.hud.banner(this.mitStufe(last ? `Letzter Schwarm! (${ev.index + 1} von ${ev.of})` : `Schwarm ${ev.index + 1} von ${ev.of}`), `${ev.n} Gegner brechen hervor`, '#ff5a82');
        this.audio.play('swarm', 0.8, 1.1);
        this.rig.shake(0.3);
        fx.ground(b.x, b.z, 0.5, 5.6, 0.8, '#ff5a82', K.ring, 0.85);
        break;
      }
      case 'stoneWarning': {
        const r = STRAHLSTEIN.radius, t = this.rig.target;
        for (const p of RADIANT_STONES) {
          if (Math.abs(p.x - t.x) > this.rig.viewW + r || Math.abs(p.z - t.z) > this.rig.viewH + r) continue;
          // The ring shader places its rim at 84 % of the sprite radius.
          fx.ground(p.x, p.z, 0.8, r / 0.84, 0.6, STRAHLSTEIN.farbe, K.ring, 0.9, 0.18);
        }
        break;
      }
      case 'stoneHit': {
        const y = this.beetles.get(ev.id)?.y ?? groundHeight(ev.x, ev.z);
        this.hud.number(ev.x, y + 1.1, ev.z, String(ev.amount), 'poison');
        break;
      }
      case 'snare': {
        const p = this.blobPos(ev.who), c = FANGPFLANZE.farbe;
        this.blobs.get(ev.who)?.flash(c, 0.45);
        fx.ground(ev.x, ev.z, FANGPFLANZE.radius, 0.35, 0.5, c, K.ring);
        fx.ground(p.x, p.z, 1.2, 0.5, FANGPFLANZE.dauer, c, K.spiral);
        this.audio.play('splash', 0.4, 0.85, this.pan(ev.x));
        this.hint('fangpflanze', 'Die <b>Fangpflanze</b> bremst dich kurz aus. Du kannst weiter angreifen.');
        break;
      }
      case 'radiate': {
        // the planet's radiation burns: a small number, a flicker, now and then a quiet crackle
        const v = this.blobs.get(ev.who);
        if (!v) break;
        const p = this.blobPos(ev.who), hot = ev.stone ? STRAHLSTEIN.farbe : this.radColour();
        this.hud.number(p.x, p.y + 0.9, p.z, `-${ev.amount}`, 'poison');
        fx.burst(p.x, p.y, p.z, { n: 3, kind: K.spark, colour: hot, colour2: '#ffffff', speed: 1.4, up: 1.6, size: 0.07, life: 0.5, drag: 2 });
        v.flash(hot, 0.25);
        this.hurtK = Math.min(0.5, this.hurtK + ev.amount / 80);
        if (sim.time - this.radT > 1.2) { this.radT = sim.time; this.audio.play('zap', 0.3, 0.7, this.pan(ev.x)); }
        if (ev.stone) this.hint('strahlstein', 'Der <b>Strahlstein</b> schadet dir und deinen Gegnern im gelben Kreis.');
        else this.hint('strahlung', 'Dieser Boden <b>strahlt</b>: hier verlierst du Leben. Raus aus dem leuchtenden Feld!');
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
        } else this.modSign(ev.mod, ev.id, ev.x, ev.z, y, c, p);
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
      // the boss (src/creatures/boss.ts): see `bossEvent`
      case 'bossIntro': case 'bossArrive': case 'bossTell': case 'bossAct': case 'bossShieldEnd': case 'bossBlock':
      case 'bossPhase': case 'bossBrood': case 'bossHeal': case 'bossDown':
        this.bossEvent(ev);
        break;
      case 'win':
      case 'lose': {
        this.dnaLauf?.ende(this.sim); // Runde 3, Phase 2/3: booked once (a second end event changes nothing)
        if (this.phase === 'over') break;
        if (this.dnaLauf) this.erfolgeMelden(sim);
        this.archivLauf?.ende(this.sim); // Runde 3, Phase 3/3: the archive counts nothing after the end
        this.tutAus();
        sim.messung.snapshot(sim); // vor Endkamera und möglichen Belohnungsdialogen
        this.phase = 'over';
        this.overT = 0;
        this.hud.keepLabels(new Set());
        if (ev.e === 'win' && this.dnaLauf?.abrechnung?.posten.expedition) {
          this.hud.banner('Expedition geschafft!', `+${EXPEDITION_BONUS.dna} DNA · +${EXPEDITION_BONUS.kristalle} Kristalle`, '#ffd76a');
        }
        if (ev.e === 'win') this.npcNachSiegOeffnen(sim);
        this.audio.play(ev.e, 1);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- the boss (src/creatures/boss.ts, src/ui/bossbar.ts)
  /** its body comes with its 'spawn' and rises out of the ground */
  private addBoss(e: Enemy) {
    this.dropBoss(true);
    const v = new BossView({ r: e.r, mods: e.def.mods as readonly ModId[] | undefined });
    v.id = e.id;
    v.group.position.set(e.x, groundHeight(e.x, e.z), e.z);
    v.onBurst = (x, y, z) => this.bossBurst(x, y, z);
    this.boss = v;
    this.scene.add(v.group);
  }

  /** the body goes at once (a new run, the GM took it off); `keepBar`: the bar stays and fades by itself */
  private dropBoss(keepBar = false) {
    if (this.boss) { this.scene.remove(this.boss.group); this.boss.dispose(); this.boss = null; }
    this.bossWarn.clear();
    if (!keepBar) { this.bossBar.clear(); this.bossKilled = false; this.bossRumble = 0; }
  }

  /** each picture: the body follows the sim, the warnings on the ground, the rumble before it comes, its glow and trails, the bar */
  private bossFrame(world: number, dt: number) {
    const B = this.sim.boss, fx = this.fx, v = this.boss;
    const e = v ? this.sim.enemies.find((q) => q.id === v.id && q.alive) ?? null : null;
    if (v && !v.sync(world, e, B)) { this.scene.remove(v.group); v.dispose(); this.boss = null; }
    this.bossWarn.update(world, e, B);
    this.bossBar.update(this.phase === 'title' ? null : B, e, dt);
    if (!B || world <= 0) return;
    // before it comes: the ground glows, cracks and trembles where it will break out
    if (B.state === 'auftritt') {
      this.bossRumble -= world;
      if (this.bossRumble <= 0) {
        this.bossRumble = 0.32;
        const k = clamp(1 - B.t / BOSS_TIMES.AUFTRITT), y = groundHeight(B.x, B.z);
        fx.ground(B.x, B.z, 0.6 + k * 1.6, 1.2 + k * 2.2, 0.6, '#ff5a3a', K.pool, 0.35 + k * 0.4);
        fx.burst(B.x, y + 0.15, B.z, { n: 3 + Math.round(k * 4), kind: K.dust, add: false, colour: '#8a5a96', colour2: '#c8a0c0', speed: 1.4 + k * 1.6, up: 0.5, size: 0.3, grow: 0.8, life: 0.7, alpha: 0.6, spread: 0.6 + k });
        fx.burst(B.x, y + 0.1, B.z, { n: 2 + Math.round(k * 5), kind: K.spark, colour: '#ff8a3a', colour2: '#ffe0a0', speed: 2.4, up: 2, size: 0.07, life: 0.6, grav: 6, spread: 0.5 + k });
        this.rig.shake(0.06 + k * 0.12);
        if (Math.random() < 0.5) this.audio.play('crack', 0.25 + k * 0.3, 0.55, this.pan(B.x));
      }
      return;
    }
    if (!this.boss || !e || this.boss.dead) return;
    const bv = this.boss;
    // the glow of its core (hotter with every phase), embers from the cracks from phase 3 on
    bv.heart(P);
    const heat = bv.heat;
    fx.halo(P.x, P.y, P.z, bv.r * (1.1 + heat * 1.1), BOSS_GLOW, 0.1 + heat * 0.4);
    if (B.phase >= 2 && Math.random() < world * 7 * heat) fx.burst(P.x + (Math.random() - 0.5) * bv.r, P.y, P.z + (Math.random() - 0.5) * bv.r, { n: 1, kind: K.spark, colour: '#ffb04a', colour2: '#ff4a7a', speed: 0.5, up: 2.2, size: 0.06, life: 0.8, drag: 1 });
    // moves in their running part: the whirl sweeps, the charge leaves dust
    const A = B.act;
    if (A && A.t >= A.hitAt && A.t < A.end && (this.bossTrail -= world) <= 0) {
      const y = groundHeight(e.x, e.z);
      if (A.kind === 'wirbel') {
        this.bossTrail = 0.11;
        fx.slash(e.x, y + bv.r * 0.45, e.z, Math.random() * TAU, A.r * 0.95, '#ff8a2a', 0, 0, 0.22);
        fx.burst(e.x, y + 0.2, e.z, { n: 6, kind: K.dust, add: false, colour: '#a87ab0', colour2: '#d8b0d0', speed: 3.2, up: 0.3, size: 0.3, grow: 0.8, life: 0.5, alpha: 0.6, spread: A.r * 0.5 });
      } else if (A.kind === 'ansturm') {
        this.bossTrail = 0.06;
        fx.burst(e.x - A.dx * bv.r * 0.8, y + 0.15, e.z - A.dz * bv.r * 0.8, { n: 3, kind: K.dust, add: false, colour: '#8a5a96', colour2: '#c8a0c0', speed: 1.6, up: 0.6, size: 0.36, grow: 1, life: 0.6, alpha: 0.65, dx: -A.dx, dz: -A.dz, spread: bv.r * 0.5 });
        this.rig.shake(0.05);
      }
    }
  }

  /** the boss's events: banner, rumble, camera, warnings, crashes, shield, change of phase, brood, healing, its fall */
  private bossEvent(ev: BossEv) {
    const fx = this.fx, v = this.boss;
    switch (ev.e) {
      case 'bossIntro': {
        this.bossKilled = false;
        this.bossRumble = 0;
        this.hud.banner(this.mitStufe(ev.name), ev.text || 'Der Boss erwacht', '#ff6a3a');
        this.rig.shake(0.55);
        if (this.phase === 'play') this.present(ev.x, ev.z, 0.82, 2.4);
        const y = groundHeight(ev.x, ev.z);
        fx.ground(ev.x, ev.z, 0.4, 4.6, 1.2, '#ff5a3a', K.shock, 0.9);
        fx.ground(ev.x, ev.z, 1.4, 2.6, 2.6, '#ff8a3a', K.pool, 0.7);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU;
          fx.burst(ev.x + Math.cos(a) * 1.2, y + 0.15, ev.z + Math.sin(a) * 1.2, { n: 1, kind: K.dust, add: false, colour: '#8a5a96', colour2: '#d8b0d0', speed: 2.4, up: 0.4, size: 0.4, grow: 1.2, life: 0.9, alpha: 0.7, dx: Math.cos(a), dz: Math.sin(a), drag: 2.5 });
        }
        fx.burst(ev.x, y + 0.2, ev.z, { n: 20, kind: K.spark, colour: '#ff8a3a', colour2: '#ffe0a0', speed: 4, up: 2.2, size: 0.09, life: 0.8, grav: 6, spread: 0.8 });
        this.caterpillar.boom(0.6);
        this.audio.play('swarm', 1, 0.72);
        this.audio.play('landing', 0.6, 0.55, this.pan(ev.x));
        break;
      }
      case 'bossArrive': {
        // it breaks out of the ground: stones, dust, a shock ring; the camera looks on for a moment
        v?.arrive();
        const y = groundHeight(ev.x, ev.z), p = this.pan(ev.x), r = v?.r ?? 1.4;
        this.rig.shake(1); this.flashK = 0.16; this.hitStop = Math.max(this.hitStop, 0.08);
        fx.ground(ev.x, ev.z, 0.5, r * 4.5, 0.8, '#ff7a3a', K.shock, 1);
        fx.ground(ev.x, ev.z, 0.3, r * 3.3, 1.0, '#ffe0c0', K.ring, 0.8, 0.14, 0.1);
        fx.ground(ev.x, ev.z, r * 2, r * 2.4, 1.8, '#ff6a3a', K.pool, 0.7);
        fx.burst(ev.x, y + 0.4, ev.z, { n: 40, kind: K.drop, add: false, colour: '#4a2a56', colour2: '#8a5a96', speed: 7, up: 1.8, size: 0.16, life: 1.1, grav: 15, floor: true });
        fx.burst(ev.x, y + 0.5, ev.z, { n: 50, kind: K.spark, colour: '#ff8a3a', colour2: '#fff0c0', speed: 10, up: 1.2, size: 0.13, life: 0.7, drag: 2.4 });
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * TAU;
          fx.burst(ev.x + Math.cos(a) * r, y + 0.2, ev.z + Math.sin(a) * r, { n: 1, kind: K.dust, add: false, colour: '#a87ab0', colour2: '#e0b8d0', speed: 4.8, up: 0.3, size: 0.55, grow: 1.7, life: 1.1, alpha: 0.8, dx: Math.cos(a), dz: Math.sin(a), drag: 3 });
        }
        fx.splat(ev.x, ev.z, r * 1.6, '#3a1c48', 20);
        this.caterpillar.boom();
        this.audio.play('landing', 1, 0.75, p);
        this.audio.play('burst', 0.8, 0.65, p);
        if (this.phase === 'play') { const m = this.sim.main; this.present(ev.x * 0.7 + m.x * 0.3, ev.z * 0.7 + m.z * 0.3, 0.88, 1.5); }
        this.hint('boss', 'Der <b>Boss</b>! Achte auf <b>rote Warnungen</b> am Boden und weich aus, bevor es kracht.');
        break;
      }
      case 'bossTell': {
        // the warning: a ring / a lane on the ground (BossWarn), a sound for each move
        this.bossWarn.tell(ev.kind);
        const p = this.pan(v ? v.group.position.x : ev.x);
        if (ev.kind === 'stampf') { this.audio.play('dive', 0.6, 0.55, p); this.hint('boss-stampf', 'Roter Ring: gleich kracht die <b>Stampfwelle</b> – raus da!'); }
        else if (ev.kind === 'ansturm') { this.audio.play('dive', 0.7, 0.7, p); this.hint('boss-ansturm', 'Die Pfeile zeigen ihren <b>Ansturm</b> – geh zur Seite!'); }
        else if (ev.kind === 'wirbel') { this.audio.play('zap', 0.45, 0.5, p); this.hint('boss-wirbel', 'Sie <b>wirbelt</b> gleich – halt Abstand!'); }
        else if (ev.kind === 'salve') this.audio.play('splash', 0.5, 1.4, p);
        else if (ev.kind === 'schild') this.audio.play('grow', 0.45, 0.8, p);
        else this.audio.play('snap', 0.35, 0.7, p);
        break;
      }
      case 'bossAct': {
        const y = groundHeight(ev.x, ev.z), p = this.pan(ev.x), r = v?.r ?? 1.4;
        if (ev.kind === 'stampf') {
          fx.ground(ev.x, ev.z, 0.5, ev.r * 1.15, 0.55, '#ff7a3a', K.shock, 1);
          fx.ground(ev.x, ev.z, 0.3, ev.r * 1.02, 0.7, '#ffe8d0', K.ring, 0.85, 0.14, 0.06);
          fx.ground(ev.x, ev.z, ev.r * 0.8, ev.r * 1.1, 0.4, '#ff4a3a', K.pool, 0.55);
          for (let i = 0; i < 24; i++) {
            const a = (i / 24) * TAU, rx = ev.x + Math.cos(a) * ev.r * 0.75, rz = ev.z + Math.sin(a) * ev.r * 0.75;
            fx.burst(rx, groundHeight(rx, rz) + 0.15, rz, { n: 2, kind: K.dust, add: false, colour: '#a87ab0', colour2: '#d8b0d0', speed: 2, up: 1, size: 0.34, grow: 0.95, life: 0.65, alpha: 0.75, dx: Math.cos(a), dz: Math.sin(a) });
            if (i % 2 === 0) fx.burst(rx, groundHeight(rx, rz) + 0.2, rz, { n: 2, kind: K.spark, colour: '#ff9a4a', colour2: '#fff0c0', speed: 5.5, up: 1.6, size: 0.11, life: 0.4, drag: 2 });
          }
          fx.burst(ev.x, y + 0.3, ev.z, { n: 22, kind: K.drop, add: false, colour: '#6a4478', colour2: '#9a6a98', speed: 5, up: 1.5, size: 0.13, life: 0.9, grav: 15, floor: true });
          this.rig.shake(0.85); this.hitStop = Math.max(this.hitStop, 0.09);
          this.caterpillar.boom(0.6);
          this.audio.play('slam', 1, 0.7, p);
          this.audio.play('landing', 0.5, 0.8, p);
        } else if (ev.kind === 'hieb') {
          const hx = ev.x + ev.dx * (r + 0.4), hz = ev.z + ev.dz * (r + 0.4), hy = groundHeight(hx, hz);
          fx.ground(hx, hz, 0.3, 1.6, 0.3, '#ff8a4a', K.shock, 0.7);
          fx.burst(hx, hy + 0.2, hz, { n: 8, kind: K.dust, add: false, colour: '#a87ab0', speed: 2.4, up: 0.6, size: 0.3, grow: 0.8, life: 0.5, alpha: 0.65 });
          fx.burst(hx, hy + 0.3, hz, { n: 10, kind: K.spark, colour: '#ffb04a', colour2: '#ffffff', speed: 4.5, up: 1, size: 0.08, life: 0.3, drag: 3 });
          this.rig.shake(0.35); this.hitStop = Math.max(this.hitStop, 0.05);
          this.audio.play('tackle', 0.9, 0.6, p);
        } else if (ev.kind === 'ansturm') {
          fx.ground(ev.x, ev.z, 0.4, r * 2.4, 0.4, '#ff7a3a', K.shock, 0.8);
          fx.burst(ev.x, y + 0.2, ev.z, { n: 14, kind: K.dust, add: false, colour: '#8a5a96', colour2: '#c8a0c0', speed: 3, up: 0.6, size: 0.42, grow: 1.1, life: 0.7, alpha: 0.7, dx: -ev.dx, dz: -ev.dz });
          this.rig.shake(0.3);
          this.audio.play('dive', 0.9, 0.6, p);
        } else if (ev.kind === 'wirbel') {
          fx.ground(ev.x, ev.z, 0.4, ev.r, 0.45, '#ff8a2a', K.shock, 0.85);
          this.rig.shake(0.25);
          this.audio.play('dive', 0.8, 0.85, p);
          this.audio.play('swarm', 0.3, 1.6, p);
        } else if (ev.kind === 'salve') {
          if (v) {
            v.mouth(P);
            fx.burst(P.x, P.y, P.z, { n: 14, kind: K.drop, add: false, colour: '#ff6ab8', colour2: '#ffb07a', speed: 3, up: 0.8, size: 0.12, life: 0.5, grav: 10, dx: ev.dx, dz: ev.dz });
            fx.burst(P.x, P.y, P.z, { n: 1, kind: K.star, colour: '#ffb07a', speed: 0, up: 0, size: 0.8, grow: 0.2, life: 0.15 });
          }
          this.audio.play('spit', 0.8, 0.6, p);
        } else if (ev.kind === 'schild') {
          fx.ground(ev.x, ev.z, r * 0.6, r * 2, 0.5, '#8ad8ff', K.ring, 0.9);
          fx.burst(ev.x, y + r * 0.8, ev.z, { n: 18, kind: K.star, colour: '#bfefff', colour2: '#ffffff', speed: 2.6, up: 1, size: 0.14, life: 0.5, spread: r * 0.6, drag: 2 });
          this.audio.play('crack', 0.7, 1.3, p);
          this.audio.play('grow', 0.5, 0.75, p);
          this.hint('boss-schild', 'Ihr <b>Schild</b> hält viel ab – warte, bis er bricht.');
        }
        break;
      }
      case 'bossBlock': {
        v?.block();
        const y = v ? v.hitY : groundHeight(ev.x, ev.z) + 1;
        fx.burst(ev.x, y + 0.2, ev.z, { n: 8, kind: K.spark, colour: '#8ad8ff', colour2: '#ffffff', speed: 3.6, up: 0.8, size: 0.08, life: 0.3, drag: 3, spread: (v?.r ?? 1) * 0.5 });
        this.audio.play('hit', 0.5, 1.9, this.pan(ev.x));
        break;
      }
      case 'bossShieldEnd': {
        if (!v) break;
        const q = v.group.position;
        fx.burst(q.x, v.hitY + 0.2, q.z, { n: 20, kind: K.star, colour: '#bfefff', colour2: '#8ad8ff', speed: 3.8, up: 1.4, size: 0.13, life: 0.6, grav: 6, spread: v.r * 0.6 });
        fx.ground(q.x, q.z, v.r, v.r * 2.2, 0.45, '#8ad8ff', K.ring, 0.7);
        this.audio.play('crack', 0.6, 1.6, this.pan(q.x));
        break;
      }
      case 'bossPhase': {
        // the change (the body does it from `BossRun.wandel`): light, a shock, shell splinters spring off in the middle of it
        const y = groundHeight(ev.x, ev.z), p = this.pan(ev.x), r = v?.r ?? 1.4, last = ev.index + 1 >= ev.of;
        this.hud.banner(`Phase ${ev.index + 1} · ${ev.name}`, last ? 'Letzte Phase – sie gibt alles!' : ev.index === 1 ? 'Ihr Panzer bricht auf!' : 'Ihr Kern glüht heißer!', '#ff5ac8');
        this.flashK = 0.12; this.rig.shake(0.7);
        fx.ground(ev.x, ev.z, 0.5, r * 4.2, 0.7, '#ff8ad0', K.shock, 1);
        fx.ground(ev.x, ev.z, r * 1.6, r * 2.2, 1.6, '#ff5a8a', K.pool, 0.7);
        fx.burst(ev.x, y + r * 0.9, ev.z, { n: 30, kind: K.drop, add: false, colour: '#a02c40', colour2: '#f0745e', speed: 6, up: 1.8, size: 0.13, life: 1.1, grav: 14, floor: true, delay: 0.7, spread: r * 0.5 });
        fx.burst(ev.x, y + r * 0.9, ev.z, { n: 36, kind: K.spark, colour: '#ffb04a', colour2: '#ff5ac8', speed: 7, up: 1.6, size: 0.11, life: 0.6, drag: 2, delay: 0.7, spread: r * 0.4 });
        this.audio.play('swarm', 0.8, 0.85, p);
        this.audio.play('crack', 0.9, 0.7, p);
        setTimeout(() => this.audio.play('burst', 0.7, 0.8, p), 700);
        break;
      }
      case 'bossBrood': {
        // the egg sac pumps and spits out the brood (their 'spawn' follows a moment later round it)
        v?.brood();
        const p = this.pan(ev.x);
        if (v) {
          v.tail(P);
          fx.burst(P.x, P.y, P.z, { n: 16, kind: K.drop, add: false, colour: '#ffb07a', colour2: '#fff4b0', speed: 3.4, up: 1.4, size: 0.13, life: 0.9, grav: 12, floor: true, splat: true, delay: 0.3 });
          fx.ground(P.x, P.z, 0.3, 1.8, 0.5, '#ffb07a', K.ring, 0.85);
        }
        this.audio.play('split', 0.7, 0.7, p);
        setTimeout(() => this.audio.play('splash', 0.6, 0.8, p), 280);
        this.hint('boss-brut', 'Sie legt <b>Brut</b> – die Kleinen helfen ihr. Räum sie schnell ab!');
        break;
      }
      case 'bossHeal': {
        v?.heal();
        if (!v) break;
        const q = v.group.position, y = v.hitY;
        for (let i = 0; i < 2; i++) fx.ground(q.x, q.z, 0.4, v.r * (2 + i * 0.6), 0.7, '#5aff9a', K.ring, 0.85, 0.14, i * 0.13);
        fx.burst(q.x, y, q.z, { n: 10, kind: K.heart, add: false, colour: '#5af08a', colour2: '#c8ffd8', speed: 1.6, up: 2, size: 0.2, life: 1, spin: 1.5, spread: v.r * 0.5 });
        this.hud.number(q.x, y + 0.8, q.z, `+${ev.amount}`, 'mend');
        this.audio.play('heal', 0.55, 0.7, this.pan(q.x));
        break;
      }
      case 'bossDown': {
        // beaten ('kill' came just before: the body sags, glows up and bursts – `bossBurst`); taken off by the GM: nothing to show
        this.bossWarn.clear();
        if (!this.bossKilled) break;
        const t = Math.max(0, Math.round(ev.time)), time = t >= 60 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} min` : `${t} s`;
        this.hud.banner(`${ev.name} besiegt!`, `Kampfzeit ${time}`, '#ffd76a');
        this.slow = Math.max(this.slow, 0.9);
        this.rig.shake(0.6); this.flashK = Math.max(this.flashK, 0.12);
        this.audio.play('burst', 1, 0.6, this.pan(ev.x));
        break;
      }
    }
  }

  /** the boss is beaten: the body begins to die (src/creatures/boss.ts), a first flash, its experience flies to the bars */
  private bossKill(ev: Extract<Ev, { e: 'kill' }>) {
    const v = this.boss, fx = this.fx, sim = this.sim;
    if (!v) return;
    v.die();
    this.bossKilled = true;
    this.bossWarn.clear();
    const y = v.hitY;
    fx.burst(ev.x, y, ev.z, { n: 30, kind: K.spark, colour: '#ffb04a', colour2: '#fff2d8', speed: 8, up: 1, size: 0.1, life: 0.4, drag: 3 });
    fx.burst(ev.x, y, ev.z, { n: 1, kind: K.star, colour: '#fff2d8', speed: 0, up: 0, size: v.r * 1.4, grow: v.r * 0.4, life: 0.2 });
    fx.ground(ev.x, ev.z, 0.4, v.r * 3, 0.5, '#ffb04a', K.shock, 0.9);
    if (ev.xp > 0) {
      fx.gather(ev.x, y, ev.z, this.blobPos(sim.main.id), 24, '#b9a2ff', 0.24, 1.1);
      const [px, py] = this.rig.project(ev.x, y, ev.z);
      this.hud.fx.fly([px, py], this.hud.anchor('xp'), '#d29aff', 24, '', 1);
      this.hud.fx.fly([px, py], this.hud.anchor('dna'), '#7ae8ff', Math.min(30, ev.dna * 3), '', 1.1);
      setTimeout(() => this.audio.play('xp', 0.7, 1.2), 420);
    }
    this.audio.play('crit', 0.9, 0.7, this.pan(ev.x));
    this.rig.shake(0.5);
    this.hitStop = Math.max(this.hitStop, 0.14);
    this.blobs.get(sim.main.id)?.surge();
  }

  /** the body bursts (after it sagged): the big explosion */
  private bossBurst(x: number, y: number, z: number) {
    const fx = this.fx, r = this.boss?.r ?? 1.4, p = this.pan(x);
    fx.burst(x, y, z, { n: 80, kind: K.spark, colour: '#ffb04a', colour2: '#fff2c8', speed: 12, up: 1.3, size: 0.15, life: 0.8, drag: 2.2 });
    fx.burst(x, y, z, { n: 50, kind: K.drop, add: false, colour: '#ff7a4a', colour2: '#ff5ab0', speed: 7, up: 1.8, size: 0.2, life: 1.3, grav: 14, floor: true, splat: true });
    fx.burst(x, y, z, { n: 30, kind: K.drop, add: false, colour: '#a02c40', colour2: '#4a0f24', speed: 6, up: 2, size: 0.16, life: 1.2, grav: 15, floor: true });
    fx.burst(x, y, z, { n: 24, kind: K.dust, add: false, colour: '#7a4a86', colour2: '#c8a0c0', speed: 3.6, up: 0.9, size: 0.6, grow: 1.9, life: 1.2, alpha: 0.75 });
    fx.burst(x, y, z, { n: 26, kind: K.star, colour: '#ffe27a', colour2: '#ff8ad0', speed: 5, up: 2.4, size: 0.2, life: 1.1, drag: 1.4 });
    fx.burst(x, y, z, { n: 1, colour: '#fff2d8', speed: 0, up: 0, size: r * 1.6, grow: r * 3, life: 0.3, alpha: 0.7 });
    fx.ground(x, z, 0.5, r * 6, 0.8, '#ff8a3a', K.shock, 1);
    fx.ground(x, z, 0.3, r * 4.4, 1.1, '#ffe8c8', K.ring, 0.85, 0.14, 0.1);
    fx.ground(x, z, r * 2.6, r * 3, 2, '#ff6a3a', K.pool, 0.8);
    fx.splat(x, z, r * 2, '#ff7a4a', 16);
    this.rig.shake(1); this.flashK = 0.22; this.hitStop = Math.max(this.hitStop, 0.1);
    this.caterpillar.boom();
    this.audio.play('burst', 1, 0.75, p);
    this.audio.play('landing', 0.8, 0.9, p);
    setTimeout(() => this.audio.play('artefact', 0.7, 0.85), 450);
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
    if (HAS_POND && !sim.pondGuarded && !this.seen.has('pond') && (Math.hypot(this.rig.target.x - POND.x, this.rig.target.z - POND.z) < 8.5 || sim.time > 16)) {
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
    if (HAS_CATERPILLAR && !this.seen.has('worm') && Math.hypot(m.x - CATERPILLAR.x, m.z - CATERPILLAR.z) < 8.5) {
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

  /** what stands over the fight next (src/game/ablauf.ts `naechsteWahl`): every waiting level-up first, then the stage's choice. Old runs:
   * the level-up cards as ever */
  private wahlZeigen() {
    const sim = this.sim;
    const art = sim.skript ? naechsteWahl(sim) : sim.pending > 0 ? 'level' : null;
    if (!art) return;
    if (art !== 'level') {
      const offers = sim.wahlOffers();
      if (!offers.length) { sim.skipWahl(); return; }
      this.phase = 'levelup';
      const kopf = wahlKopf(art, sim.level, sim.stufe);
      if (sim.station) kopf.klein = `Einzelmission · Station ${sim.stufe}`;
      // Gespräch 6 Genmanipulation: einmal pro Run die Verbesserungs-Karten neu würfeln
      // Overnight 01 (Molli): ein kostenloses Neu-Ziehen der Mutationskarten, solange der Vorrat reicht
      const neu = art === 'verbesserung' && sim.skill?.neuMoeglich() ? () => { if (sim.neuWuerfeln()) this.wahlZeigen(); }
        : art === 'mutation' && (sim.ov.molliNeu ?? 0) > 0 ? () => { if (sim.verbraucheOvMolliNeu()) this.wahlZeigen(); } : undefined;
      this.hud.levelUp(offers, sim.level, sim, (o) => this.pick(o), { ...kopf, art, ...(neu ? { neu } : {}) });
      return;
    }
    this.phase = 'levelup';
    const level = sim.level - sim.pending + 1;
    this.hud.levelUp(sim.offers(), level, sim, (o) => this.pick(o), sim.skript ? { ...wahlKopf('level', level, sim.stufe), art: 'werte' } : undefined);
  }

  /** Phase 3: the tutorial begins (the next wave waits until it is done or skipped) */
  private tutAn() {
    this.tutT = -1;
    if (this.tut || tutorialGesehen() || this.sim.over) return;
    this.sim.halt = true;
    this.tut = startTutorial(this.hud.root, {
      hero: this.sim.hero, audio: this.audio, fx: this.hud.fx,
      ende: () => { this.sim.halt = false; },
    });
  }
  /** the tutorial goes at once (a new run, the end) */
  private tutAus() {
    this.tutT = -1;
    this.tut?.stop();
    this.tut = null;
    this.sim.halt = false;
  }

  private pick(o: Offer) {
    // Nach jeder Karte geht der Kampf direkt im eingestellten Tempo weiter.
    this.sim.choose(o);
    this.slow = 0;
    this.hitStop = 0;
    this.phase = 'play';
    if (o.kind === 'attr') {
      const a = ATTR_UP[o.attr], p = this.blobPos(this.sim.main.id);
      this.fx.ground(p.x, p.z, 0.4, 3.2, 0.6, a.colour, K.shock, 1, 0.14, 0.45);
      this.fx.burst(p.x, p.y, p.z, { n: 30, kind: K.spark, colour: a.colour, colour2: '#ffffff', speed: 3.2, up: 2.4, size: 0.12, life: 0.7, spread: 0.9, drag: 1.4 });
      this.blobs.get(this.sim.main.id)?.flash(a.colour, 0.4);
      this.blobs.get(this.sim.main.id)?.bounce(3);
      this.hud.number(p.x, p.y + 1.2, p.z, `${attrPlus(o.attr)} ${a.kurz}`, 'wort', a.colour);
      this.audio.play('grow', 0.8, 1.2);
      // Auftrag 003: the random value on top (sim.ts `choose` drew it) – a second, smaller pulse in its own colour and its words above the first
      const zid = this.sim.zufaelle[this.sim.zufaelle.length - 1];
      if (zid) {
        const z = ATTR_UP[zid];
        this.fx.ground(p.x, p.z, 0.3, 2.4, 0.5, z.colour, K.shock, 1, 0.12, 0.4);
        this.fx.burst(p.x, p.y + 0.4, p.z, { n: 16, kind: K.spark, colour: z.colour, colour2: '#ffffff', speed: 2.4, up: 2.8, size: 0.1, life: 0.6, spread: 0.7, drag: 1.4 });
        this.hud.number(p.x, p.y + 1.9, p.z, `Zufall: ${attrPlus(zid)} ${z.name}`, 'wort zufall', z.colour);
        this.audio.play('grow', 0.5, 1.5);
      }
      return;
    }
    for (const [, v] of this.blobs) {
      v.setParts(this.sim.parts);
      v.pop(0.78);
    }
    const p = this.blobPos(this.sim.main.id);
    const c = o.kind === 'wert' ? '#ffd76a' : PARTS[o.part].colour;
    this.fx.gather(p.x, p.y + 3.5, p.z, this.blobPos(this.sim.main.id), 40, c, 0.28, 0.55);
    this.fx.ground(p.x, p.z, 3.2, 0.5, 0.5, c, K.ring, 1);
    this.fx.ground(p.x, p.z, 0.4, 3.6, 0.6, c, K.shock, 1, 0.14, 0.45);
    this.blobs.get(this.sim.main.id)?.flash(c, 0.45);
    this.audio.play('grow', 1);
  }

  /** GM test bar only (src/ui/gmtest.ts, "Mutation sofort"): a part was given through `sim.choose` without a level-up – the bodies follow at once
   * as in `pick` */
  partsGrown(colour: string) {
    for (const [, v] of this.blobs) { v.setParts(this.sim.parts); v.pop(0.78); }
    this.blobs.get(this.sim.main.id)?.flash(colour, 0.45);
    this.audio.play('grow', 1);
  }

  // GM test bar only (Gespräch 6, step 2; src/ui/gmtest.ts): choose an enemy by a tap on the world, a ring under it. Nothing else sets these.
  /** set by the bar while it is open: takes a tap on the world (true = taken, the game does nothing else with it); null for players */
  gmTap: ((x: number, y: number) => boolean) | null = null;
  /** the enemy the GM chose (0 = none): a mint ring runs along under it and goes when it dies */
  gmPick = 0;
  /** step 3: the bar's counters read every step's events (only set on an unlocked device; reads only, changes nothing) */
  gmFeed: ((sim: Sim, events: readonly Ev[]) => void) | null = null;
  private gmRing: THREE.Mesh | null = null;
  private gmRay: THREE.Raycaster | null = null;

  /** the living enemy (never an echo of the show) under a screen point: first a ray through the camera into the beetles' bodies, else the
   * nearest one round the finger – a generous circle for a thumb (`reach` px beyond its body's size on the screen). 0 = none */
  enemyAt(x: number, y: number, reach = 64): number {
    const live = this.sim.enemies.filter((e) => e.alive && !e.dummy && this.beetles.has(e.id));
    const rect = this.screen.renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const ray = (this.gmRay ??= new THREE.Raycaster());
      ray.setFromCamera(new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1), this.rig.camera);
      let hit = 0, hd = Infinity;
      for (const e of live) {
        const h = ray.intersectObject(this.beetles.get(e.id)!.group, true).find((i) => i.object.visible);
        if (h && h.distance < hd) { hd = h.distance; hit = e.id; }
      }
      if (hit) return hit;
    }
    let best = 0, bd = reach;
    for (const e of live) {
      const y0 = groundHeight(e.x, e.z) + 0.6;
      const [px, py] = this.rig.project(e.x, y0, e.z), [ex] = this.rig.project(e.x + e.r, y0, e.z);
      const d = Math.hypot(px - x, py - y) - Math.abs(ex - px);
      if (d < bd) { bd = d; best = e.id; }
    }
    return best;
  }

  /** the ring under the chosen enemy: mint like the GM room, a turning dashed circle with four brackets (unlike the hunt's marker) */
  private gmMark() {
    const e = this.gmPick && this.phase !== 'title' ? this.sim.enemies.find((v) => v.id === this.gmPick && v.alive && !v.dummy) : undefined;
    if (!e) { if (this.gmRing) this.gmRing.visible = false; return; }
    if (!this.gmRing) {
      this.gmRing = new THREE.Mesh(this.marker.geometry, new THREE.ShaderMaterial({
        uniforms: { uTime: SHARED.uTime },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uTime; varying vec2 vUv;
          void main() { float r = length(vUv), a = atan(vUv.y, vUv.x);
            float dash = step(0.0, sin(a * 8.0 - uTime * 2.2));
            float ring = smoothstep(0.06, 0.02, abs(r - 0.8)) * mix(0.45, 1.0, dash);
            float brk = smoothstep(0.05, 0.02, abs(r - 0.95)) * step(0.93, cos((a + uTime * 0.6) * 4.0));
            float glow = smoothstep(1.0, 0.7, r) * smoothstep(0.35, 0.8, r) * (0.22 + 0.1 * sin(uTime * 4.0));
            gl_FragColor = vec4(mix(vec3(0.48, 1.0, 0.85), vec3(0.92, 1.0, 0.97), ring * 0.5), clamp(ring + brk + glow, 0.0, 1.0)); }`,
        transparent: true, depthWrite: false,
      }));
      this.gmRing.renderOrder = 4;
      this.scene.add(this.gmRing);
    }
    this.gmRing.visible = true;
    this.gmRing.position.set(e.x, groundHeight(e.x, e.z) + 0.14, e.z);
    this.gmRing.scale.setScalar(e.r * 2.3 + 0.3);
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
    } else if (this.phase === 'play') {
      // Gespräch 10, Runde 2: the open values at the left slow the running fight (× WERTE_ZEITLUPE, also at 2×)
      let k = kampfTempo(this.speed, this.zeitlupe);
      if (this.slow > 0) { this.slow -= dt; k *= 0.22; }
      if (this.hitStop > 0) { this.hitStop -= dt; k *= 0.06; }
      world = dt * k;
      this.acc = Math.min(this.acc + world, STEP * stepCap(this.speed));
      while (this.acc >= STEP && !this.cine) {
        this.acc -= STEP;
        sim.step(STEP);
        kampf.feed(sim, sim.events);
        this.gmFeed?.(sim, sim.events); // GM test bar (src/ui/gmtest.ts): Schaden und Heilung live mitlesen
        for (const ev of sim.events.splice(0)) this.onEvent(ev);
      }
      this.dnaLauf?.frame(sim); // Runde 3, Phase 2/3: the run's DNA so far is kept (a reload books it once)
      this.archivLauf?.frame(sim); // Runde 3, Phase 3/3: written at most once per picture
      if (this.dnaLauf && sim.time - this.erfolgeT >= 0.5) this.erfolgeMelden(sim); // Gespräch 11: Erfolge sichern + Hinweis
      if (this.phase === 'play' && this.slow <= 0 && !sim.over && sim.splitLeft <= 0 && !this.hud.blocked) this.wahlZeigen();
      if (this.phase === 'play' && !this.cine) this.sights();
    }
    // Ab dem ersten Bild mit offenen Karten steht die Welt in jeder Laufart still.
    if (this.phase === 'levelup') world = 0;
    // Phase 3: the tutorial (its bubble follows its button; while it runs the next wave waits)
    if (this.tutT >= 0 && this.phase === 'play' && !this.cine && !this.hud.blocked && (this.tutT -= dt) < 0) this.tutAn();
    if (this.tut && !this.tut.frame(dt)) this.tut = null;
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
        this.kg.held(v, b, world);
        if (b.body?.part === 'sprungfuesse' && b.body.t > 0.28 && b.body.t < 0.64) {
          const p = v.group.position;
          this.fx.burst(p.x, p.y + 0.8, p.z, { n: 2, colour: '#ffc84a', speed: 0.7, up: 0.2, size: 0.22, grow: 0.04, life: 0.24, alpha: 0.55, spread: 0.3 });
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
    if (this.phase !== 'title') this.kfx.frame(world, this.phase === 'play');
    this.kg.frame(world);
    this.zeichen.frame(world);

    // prey
    for (const [id, v] of this.beetles) {
      const e = sim.enemies.find((q) => q.id === id && q.alive) ?? null;
      if (!v.update(world, e, SHARED.uTime.value)) { this.scene.remove(v.group); this.beetles.delete(id); continue; }
      if (e) { this.kg.gegner(v, e, world); this.zeichen.gegner(v, e); }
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
    this.dying = this.dying.filter((v) => { const keep = this.kg.sterben(v, world, SHARED.uTime.value); if (!keep) this.scene.remove(v.group); return keep; });
    this.fallen = this.fallen.filter((v) => { const keep = v.fade(world); if (!keep) this.scene.remove(v.group); return keep; });
    this.bossFrame(world, dt);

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
    // Gespräch 7: the picture holds SICHT² as much ground – as many motes per patch of ground as before
    const every = 0.24 / (SICHT * SICHT);
    while (this.ambient > every) {
      this.ambient -= every;
      const t = this.rig.target;
      const x = t.x + (Math.random() - 0.5) * this.rig.viewW * 1.1, z = t.z + (Math.random() - 0.5) * this.rig.viewH;
      this.fx.burst(x, 0.4 + Math.random() * 2.2, z, { n: 1, colour: Math.random() < 0.6 ? '#ffb8e8' : '#a8fff0', speed: 0.35, up: 0.8, size: 0.07, life: 3.4, drag: 0.1, alpha: 0.75 });
    }
    this.weather(world);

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
    let gr = 0, sr = 0;
    this.setGlint -= dt;
    const glint = this.setGlint <= 0;
    if (glint) this.setGlint = 0.09;
    for (const e of sim.enemies) {
      if (!e.unique || !e.alive || this.phase === 'title' || !this.beetles.has(e.id)) continue;
      const set = e.unique.set;
      // Gespräch 5: a set mutant has a ring in its set's colour and a shimmer of sparks rising round it
      if (!set && gr === this.guardRings.length) {
        const extra = this.guardRings[0].clone();
        this.guardRings.push(extra);
        this.scene.add(extra);
      }
      const ring = set ? this.setRings[sr++] : this.guardRings[gr++];
      if (ring) {
        ring.visible = true; ring.position.set(e.x, groundHeight(e.x, e.z) + 0.11, e.z); ring.scale.setScalar(e.r * (set ? 2.4 : 2.1));
        if (set) ((ring.material as THREE.ShaderMaterial).uniforms.uCol.value as THREE.Color).set(set.colour);
      }
      if (set && glint && this.phase === 'play') {
        const a = Math.random() * TAU, d = e.r * (0.6 + Math.random() * 0.5);
        this.fx.burst(e.x + Math.cos(a) * d, groundHeight(e.x, e.z) + 0.2 + Math.random() * e.r, e.z + Math.sin(a) * d, { n: 1, kind: K.star, colour: set.colour, colour2: '#ffffff', speed: 0.3, up: 1.6, size: 0.11, life: 0.8, grav: -0.6 });
      }
      if (e.aggro && this.phase === 'play' && !this.met.has(e.id)) {
        this.met.add(e.id);
        if (e.unique.elite) continue; // Phase 3: its wave's banner named it already
        this.hud.banner(e.unique.name, e.unique.text || (e.unique.lead ? 'Führt diese Begegnung an' :'Ein Wächter stellt sich dir'), set ? set.colour : '#d6a0ff');
        this.audio.play('swarm', 0.45, 1.3, this.pan(e.x));
        if (set) this.audio.play('artefact', 0.35, 1.4);
      }
    }
    for (let i = gr; i < this.guardRings.length; i++) this.guardRings[i].visible = false;
    for (let i = sr; i < this.setRings.length; i++) this.setRings[i].visible = false;
    this.gmMark(); // GM test bar: the mint ring under the chosen enemy

    // effects play out at full pace while the blob holds still, so no blast stays frozen behind the cards
    this.fx.update(this.phase === 'levelup' ? dt : world);
    this.camera(dt);
    this.rig.update(dt, this.phase === 'intro' || this.cine ? 4.6 : 3.4);
    this.place();

    const shown = new Set<number>();
    if (this.phase === 'play') {
      for (const e of sim.enemies) {
        const v = this.beetles.get(e.id);
        if (!v || !e.alive || e.dummy) continue;
        // Gespräch 7: the wider lens shows enemies further off – their bars show as far (the bars keep their size on screen)
        if (Math.hypot(e.x - m.x, e.z - m.z) > 11 * SICHT) continue;
        const [x, y] = this.rig.project(e.x, v.y + v.head, e.z);
        this.hud.label(e.id, x, y, clamp(e.hp / e.max), e.level, e.dummy, sim.focus === e.id, e.unique?.name, e.unique?.set?.colour);
        shown.add(e.id);
      }
      if (sim.time > 5) this.hint('tap', 'Tippe einen Gegner an, um ihn zu jagen');
      if (m.hp / m.max < 0.45 && sim.healCd <= 0) this.hint('heal', 'Wenig Leben? <b>Heilung</b> drücken!');
      if (sim.blob.abilities.split && sim.time > 22 && sim.splitCd <= 0) this.hint('split', '<b>Teilung</b>: drei Blobs jagen zugleich');
    }
    this.hud.keepLabels(shown);
    if (this.phase !== 'title') this.hud.update(sim, dt);
    // „Zeitlupe“ shows only while it really slows the fight (not in a level-up, a cut scene or after the end)
    this.hud.zeitlupeZeigen(this.zeitlupe && this.phase === 'play' && !this.cine && !sim.over);
    this.hud.step(dt);
    this.hud.stepNumbers(world, (x, y, z) => this.rig.project(x, y, z));
    this.gmHook?.frame(dt);

    this.hurtK = damp(this.hurtK, m.hp / m.max < 0.3 && this.phase === 'play' ? 0.22 + Math.sin(SHARED.uTime.value * 5) * 0.08 : 0, 4, dt);
    this.healK = damp(this.healK, 0, 2.6, dt);
    this.flashK = damp(this.flashK, 0, 7, dt);
    this.dimK = damp(this.dimK, this.phase === 'levelup' ? 0.78 : this.phase === 'over' && this.overT > 1.4 ? 0.55 : 0, 5, dt);
    const u = this.screen.last.uniforms;
    u.uHurt.value = this.hurtK; u.uHeal.value = this.healK; u.uFlash.value = this.flashK; u.uDim.value = this.dimK;
    // the planet's night darkens the picture away from the hero (src/gfx/screen.ts); not behind the lobby
    u.uNight.value = damp(u.uNight.value as number, this.phase === 'title' ? 0 : sim.night, 1.5, dt);
    const p = this.blobs.get(m.id);
    if (p) {
      const [x, y] = this.rig.project(p.group.position.x, p.group.position.y + 0.7, p.group.position.z);
      (u.uFocus.value as THREE.Vector2).set(x / window.innerWidth, 1 - y / window.innerHeight);
    }
  }

  /** the planet's weather in the picture: snow, ash, glowing motes or storm dust drifting with the wind, wind streaks, the radiation fields
   * pulsing, a soft light round the blobs at night. Few particles (at most a handful per picture, thinned with the quality tier), no new passes. */
  private weather(world: number) {
    if (this.phase === 'title' || world <= 0) return;
    const sim = this.sim, k = sim.planet.klima, t = this.rig.target, fx = this.fx;
    const wx = sim.windX, wz = sim.windZ, wind = Math.hypot(wx, wz), streaks = wind > 0.05 ? 5 * wind : 0;
    // Gespräch 7: the wider picture spreads them over SICHT² as much ground – as thick as before
    this.weatherT += world * (WEATHER_RATE[k.teilchen] + streaks) * fx.density * SICHT * SICHT;
    // a burst moves `dx * speed * 0.8` along: this makes it drift with `f` times the wind
    const drift = (speed: number, f: number) => ({ dx: (wx * f) / (speed * 0.8), dz: (wz * f) / (speed * 0.8) });
    for (let guard = 0; this.weatherT >= 1 && guard < 8; guard++) {
      this.weatherT -= 1;
      const x = t.x + (Math.random() - 0.5) * this.rig.viewW * 1.2, z = t.z + (Math.random() - 0.5) * this.rig.viewH * 1.1;
      if (streaks && Math.random() < streaks / (WEATHER_RATE[k.teilchen] + streaks)) {
        fx.burst(x, 0.5 + Math.random() * 2.2, z, { n: 1, kind: K.spark, colour: '#ffffff', colour2: k.nebel, speed: 0.4, up: 0, size: 0.035, life: 0.9, drag: 0, alpha: 0.4, ...drift(0.4, 3.2) });
      } else if (k.teilchen === 'schnee') {
        fx.burst(x, 2.5 + Math.random() * 2.5, z, { n: 1, colour: '#ffffff', colour2: '#cfeeff', speed: 0.2, up: 0, size: 0.085, life: 3.4, grav: 0.7, drag: 0.4, alpha: 0.9, ...drift(0.2, 1.4) });
      } else if (k.teilchen === 'asche') {
        fx.burst(x, 0.3 + Math.random() * 3, z, Math.random() < 0.3
          ? { n: 1, kind: K.spark, colour: '#ffb04a', colour2: '#ff5a1a', speed: 0.3, up: 1.2, size: 0.05, life: 2, drag: 0.6, ...drift(0.3, 1.2) }
          : { n: 1, kind: K.dust, add: false, colour: '#5a4a56', colour2: '#8a7680', speed: 0.2, up: 0, size: 0.09, grow: 0.05, life: 3.2, grav: 0.35, drag: 0.4, alpha: 0.7, ...drift(0.2, 1.2) });
      } else if (k.teilchen === 'leuchten') {
        fx.burst(x, 0.3 + Math.random() * 1.6, z, { n: 1, kind: K.star, colour: '#d8a8ff', colour2: '#7affe8', speed: 0.25, up: 0.3, size: 0.09, life: 3, drag: 0.5, alpha: 0.85, ...drift(0.25, 1) });
      } else if (k.teilchen === 'staub') {
        fx.burst(x, 0.2 + Math.random() * 1.2, z, { n: 1, kind: K.dust, add: false, colour: k.boden, colour2: '#fff0dc', speed: 0.3, up: 0.1, size: 0.25, grow: 0.5, life: 1.8, drag: 0.3, alpha: 0.3, ...drift(0.3, 2.2) });
      }
    }
    this.weatherT = Math.min(this.weatherT, 2);
    // radiation: the fields pulse on the ground and let off a few sparks (only the ones near the picture)
    const s = sim.planet.welt.strahlung;
    if (s.dps > 0 && (this.zoneT -= world) <= 0) {
      this.zoneT = 0.55;
      const hot = this.radColour();
      if (s.ueberall) {
        for (let i = 0; i < 3; i++) {
          const x = t.x + (Math.random() - 0.5) * this.rig.viewW, z = t.z + (Math.random() - 0.5) * this.rig.viewH;
          fx.burst(x, groundHeight(x, z) + 0.1, z, { n: 1, kind: K.spark, colour: hot, speed: 0.3, up: 2, size: 0.05, life: 1.2, alpha: 0.6 });
        }
      } else for (const q of s.zonen) {
        if (Math.abs(q.x - t.x) > this.rig.viewW * 0.8 + q.r || Math.abs(q.z - t.z) > this.rig.viewH * 0.8 + q.r) continue;
        fx.ground(q.x, q.z, q.r * 0.82, q.r, 0.65, hot, K.pool, 0.3);
        fx.ground(q.x, q.z, q.r * 0.96, q.r * 1.02, 0.65, hot, K.ring, 0.55);
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * q.r * 0.9, px = q.x + Math.cos(a) * d, pz = q.z + Math.sin(a) * d;
        fx.burst(px, groundHeight(px, pz) + 0.1, pz, { n: 2, kind: K.spark, colour: hot, colour2: '#ffffff', speed: 0.4, up: 2.2, size: 0.06, life: 1, drag: 0.8, alpha: 0.8 });
      }
    }
    // night: a soft light round each blob, so the hero glows in the dark
    if (sim.night > 0.15) for (const v of this.blobs.values()) { const p = v.group.position; fx.halo(p.x, p.y + v.radius * 0.6, p.z, v.radius * (2.4 + sim.night), NIGHT_GLOW, 0.22 * sim.night); }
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
    // Gespräch 7: measured against the wider least view (13.2 × SICHT across)
    return Math.min(1.28, Math.max(1.08, (across + 3.2) / (13.2 * SICHT)));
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
      // Gespräch 8: a map without caterpillar or pond shows the landing place instead
      if (worm) { if (HAS_CATERPILLAR) rig.look(this.caterpillar.face.x, this.caterpillar.face.z + 1.5); else rig.look(LANDING.x, LANDING.z - 5); }
      else if (HAS_POND) rig.look(POND.x + 0.8, POND.z + 0.8);
      else rig.look(LANDING.x - 0.9, LANDING.z - 2);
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
    const close = this.phase === 'levelup';
    // Gespräch 7: the level-up close-up keeps its old framing in world units – the wider lens is divided out again
    const near = Math.max(0.6, (12.4 * SICHT) / rig.viewH + 0.22) / SICHT;
    rig.zoom = close ? near : this.phase === 'over' ? 0.72 : sim.splitLeft > 0 ? this.wide() : 1;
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
      const pl = this.sim.planet;
      if (this.sim.startWahl) {
        const name = this.sim.stufen.abschnitte[this.sim.stufe - 1].name;
        this.hud.banner(this.sim.station ? 'Einzelmission' : 'Expedition', this.mitStufe(name), pl.klima.boden);
      } else if (pl.id !== DEFAULT_PLANET || this.run.fixed) this.hud.banner(`${pl.name}${this.run.fixed ? ` · Seed ${this.run.seed}` : ''}`, pl.klima.text, pl.klima.boden);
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
      this.hud.results(this.sim, win, this.dnaLauf?.abrechnung ?? null);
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
