/** Gespräch 10, Runde 3 (UMA Blob v0.2), Abschluss: alles zusammen – so wie game.ts es verdrahtet.
 *
 * Ganze Läufe aller drei Helden mit gekaufter Evolution (leer / mittel / voll), DNA-Lauf und Archiv-Lauf am selben Lauf (Haken wie in
 * game.ts: Archiv je Ereignis, DNA + Archiv je Bild, Ende bei 'win'/'lose'), Planet 1 (Ablauf, viele Seeds) und Planet 2–15 (je Held ein Lauf
 * je Evolution). Geprüft:
 *  - jeder Lauf endet (kein Endloslauf), kein NaN, keine Leerlaufzeit (Held trifft nicht, wird nicht getroffen, Gegner im Feld) > 6 s
 *  - Balance im Rahmen: Planet 1 leer mit Spezial-Bot ≥ 80 % Siege, Voll-Evolution macht nicht unverwundbar (jeder Lauf nimmt Schaden,
 *    Schaden je Sekunde am Helden ≥ 35 % von leer), Level am Ende ≤ 8, Laufdauer voll ≥ 45 % von leer
 *  - DNA: verbucht = unabhängig aus den 'kill'-Ereignissen + Stufen + erster Planetensieg gezählt, Konto steigt genau einmal (zweites
 *    Ende, doppeltes 'win' ändern nichts), Helfer 0
 *  - Archiv: Begegnungen/Besiegte je Eintrag = unabhängig aus den Ereignissen gezählt (Helfer nicht), über alle Läufe aufsummiert
 *  - Kampfgefühl, Kampf-Optik und Gegnerzeichen ändern keine Sim-Ereignisse (gleicher Seed mit/ohne alle drei Schichten, volle Evolution)
 *  - Messung: Sim-Schritt (ms je Bild) im Lauf und bei vollem Feld, Gegner/Geschosse zugleich, Teilchen je Bild, localStorage-Größe
 * Aufruf: node tools/zusammenspiel-check.mts  (SEEDS=n Läufe je Held und Evolution auf Planet 1, Standard 8) */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    // gegnerzeichen.ts nutzt eine Parameter-Eigenschaft (Vite kann das, Node nur im Umwandel-Modus)
    if (url.endsWith('/src/gfx/gegnerzeichen.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});
installDom({ fine: true, storage: true });

const { HERO_IDS, HEROES } = await import('../src/game/helden.ts');
const { naechsteWahl } = await import('../src/game/ablauf.ts');
const { Sim } = await import('../src/game/sim.ts');
const { EVO_KNOTEN, evoBoni, evoSumme, punkteVerbraucht, vorausErfuellt } = await import('../src/game/evolution.ts');
const { DnaLauf, dnaFuerGegner, dnaKonto, dnaStand, DNA_BELOHNUNG, DNA_KEY } = await import('../src/game/dna.ts');
const { ArchivLauf, archivStand, kreaturVon, KREATUR_IDS, ARCHIV_KEY } = await import('../src/game/archiv.ts');
const { EVO_KEY } = await import('../src/game/evolution.ts');
const { karteFuer } = await import('../src/game/kartenspiel.ts');
const { PLANET_IDS } = await import('../src/game/planetprofile.ts');
type SimT = InstanceType<typeof Sim>;
type HeroId = typeof HERO_IDS[number];
type Ev = import('../src/game/sim.ts').Ev;
type EvoArt = 'leer' | 'mittel' | 'voll';

const DT = 1 / 60;
const SEEDS = Math.max(2, Number(process.env.SEEDS) || 8);
const LIMIT = 600;

/** Wie im evolution-check ist „voll“ der gesamte Baum, auch über dem Kauf-Limit von 250 Punkten.
 * „mittel“ nimmt erreichbare Knoten auf halbem Rang (aufgerundet), ohne Einzelränge. */
function stand(art: EvoArt): import('../src/game/evolution.ts').EvoStand {
  const s: import('../src/game/evolution.ts').EvoStand = { version: 2, punkte: 0, verbraucht: {} };
  if (art === 'leer') return s;
  for (let runde = 0; runde < 6; runde++) for (const k of EVO_KNOTEN) {
    if (!vorausErfuellt(k, s)) continue;
    s.verbraucht[k.id] = art === 'voll' ? k.rang : Math.ceil(k.rang / 2);
  }
  if (art === 'mittel') for (const k of EVO_KNOTEN) if (k.rang === 1) delete s.verbraucht[k.id];
  s.punkte = punkteVerbraucht(s);
  return s;
}

interface Auftrag { hero: HeroId; seed: number; evo: EvoArt; planet: string; optik?: boolean; voll?: boolean }
interface Ergebnis {
  a: Auftrag; over: string; t: number; minHp: number; hurt: number; level: number; stufe: number; nan: boolean;
  leerlauf: number; luecke: number;
  dna: { erwartet: number; verdient: number; konto: number; doppelt: number; helfer: number; ersterSieg: boolean };
  archiv: { ok: boolean; text: string; besiegt: number; begegnet: number };
  ms: number[]; maxGegner: number; maxGeschosse: number; maxBlobs: number;
  optik?: { gleich: boolean; n: number; peak: number; neuPeak: number; err: string };
  speicher: Record<string, number>;
}

function bot(sim: SimT, rnd: () => number): boolean {
  const art = sim.ablauf ? naechsteWahl(sim) : sim.pending > 0 ? 'level' : null;
  if (!art) return false;
  if (art === 'level') {
    const o = sim.offers();
    if (!o.length) { sim.pending = 0; return true; }
    sim.choose(o[Math.floor(rnd() * o.length)]);
    return true;
  }
  const o = sim.wahlOffers();
  if (!o.length) { sim.skipWahl(); return true; }
  const pick = o[Math.floor(rnd() * o.length)];
  sim.choose(pick);
  sim.startEncore(pick.kind === 'neu' || pick.kind === 'stufe' ? pick.part : 'tackle');
  return true;
}

/** die Kampf-Ereignisse, die zählen (Schaden, Tod, Heilung, Spezial, Ausholen) – müssen mit und ohne Optik gleich sein */
const record = (evs: Ev[], t: number, out: string[]) => {
  for (const e of evs) if (e.e === 'hit' || e.e === 'kill' || e.e === 'hurt' || e.e === 'strike' || e.e === 'mend' || e.e === 'special' || e.e === 'ausholen' || e.e === 'spawn' || e.e === 'win' || e.e === 'lose') out.push(`${t.toFixed(3)} ${JSON.stringify(e)}`);
};

async function lauf(a: Auftrag): Promise<Ergebnis> {
  const evo = a.evo === 'leer' ? null : evoBoni(stand(a.evo));
  const ablauf = a.planet === PLANET_IDS[0];
  const sim = new Sim(a.seed, { planet: a.planet, map: a.planet, karte: karteFuer(a.planet), hero: a.hero, evo, ablauf });
  if (a.voll) for (const sp of ['zwick', 'falter', 'panzer', 'spucker', 'heiler', 'nippel'] as const) sim.gmReinforce(sp, 2, 4);
  let s = (a.seed * 2654435761) >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const kontoVor = dnaKonto(), siegeVor = [...dnaStand().siege];
  const archivVor = structuredClone(archivStand().kreaturen);
  const dl = new DnaLauf(a.planet), al = new ArchivLauf(sim);
  const R: Ergebnis = {
    a, over: '', t: 0, minHp: 1, hurt: 0, level: 1, stufe: 1, nan: false, leerlauf: 0, luecke: 0,
    dna: { erwartet: 0, verdient: 0, konto: 0, doppelt: 0, helfer: 0, ersterSieg: false },
    archiv: { ok: true, text: '', besiegt: 0, begegnet: 0 }, ms: [], maxGegner: 0, maxGeschosse: 0, maxBlobs: 0, speicher: {},
  };
  // unabhängig gezählt
  const begegnet = new Map<number, string>(), besiegt = new Set<number>();
  // die Sim nimmt Besiegte gleich aus `enemies`: jeder Gegner, der je da war, bleibt hier greifbar
  const kennt = new Map<number, SimT['enemies'][number]>();
  const merke = () => { for (const e of sim.enemies) kennt.set(e.id, e); };
  let killDna = 0;
  const zaehle = (id: number, tot: boolean) => {
    const e = kennt.get(id);
    if (!e) return;
    const k = kreaturVon(e);
    if (!k) return;
    if (!begegnet.has(id)) begegnet.set(id, k);
    if (tot) besiegt.add(id);
  };
  // Optik (Kampfgefühl + Kampf-Optik + Gegnerzeichen) wie in game.ts
  let O: null | { fx: any; kg: any; kfx: any; zeichen: any; views: Map<number, any>; beetles: Map<number, any>; dying: any[]; out: string[]; peak: number; neuPeak: number; neu: number; err: string } = null;
  if (a.optik) {
    const THREE = await import('three');
    const { Fx } = await import('../src/gfx/fx.ts');
    const { KampfGefuehl } = await import('../src/gfx/kampfgefuehl.ts');
    const { KampfFx } = await import('../src/gfx/kampffx.ts');
    const { GegnerZeichen } = await import('../src/gfx/gegnerzeichen.ts');
    const { BlobView } = await import('../src/creatures/blob.ts');
    const { Beetle } = await import('../src/creatures/beetles.ts');
    const { factoryBlob } = await import('../src/game/blobprofile.ts');
    const fx = new Fx() as any;
    const views = new Map<number, any>(), beetles = new Map<number, any>();
    const o = { fx, kg: null as any, kfx: null as any, zeichen: null as any, views, beetles, dying: [] as any[], out: [] as string[], peak: 0, neuPeak: 0, neu: 0, err: '', BlobView, Beetle, factoryBlob };
    for (const pool of [fx.add, fx.solid]) { const add = pool.add.bind(pool); pool.add = (p: unknown) => { o.neu++; add(p); }; }
    o.kg = new KampfGefuehl({ fx, audio: { play() {} }, sim: () => sim, gegner: (id: number) => beetles.get(id), held: (id: number) => views.get(id), pan: () => 0 });
    o.kfx = new KampfFx({ fx, rig: { shake() {} } as never, audio: { play() {} } as never, sim: () => sim, view: (id) => views.get(id), stop() {}, flash() {}, pan: () => 0, number() {} });
    o.zeichen = new GegnerZeichen({ scene: new THREE.Scene(), fx });
    O = o as never;
    (O as any).BlobView = BlobView; (O as any).Beetle = Beetle; (O as any).factoryBlob = factoryBlob;
  }
  let ruhig = 0, leer = 0, rawT = 0;
  const lebend = () => sim.enemies.filter((e) => e.alive && !e.dummy).length;
  while (!sim.over && rawT < LIMIT) {
    if (bot(sim, rnd)) continue;
    if (!sim.encore && sim.specialReady) sim.useSpecial();
    merke();
    const t0 = performance.now();
    sim.step(DT);
    const ms = performance.now() - t0;
    if (sim.encore) { sim.events.splice(0); continue; }
    rawT += DT; R.t = rawT; R.ms.push(ms);
    const evs = sim.events.splice(0);
    merke();
    let aktiv = false;
    for (const ev of evs) {
      al.event(sim, ev); // game.ts: vorn in onEvent
      if (ev.e === 'spawn' && typeof ev.id === 'number') zaehle(ev.id, false);
      if (ev.e === 'kill') {
        zaehle(ev.id, true);
        const e = kennt.get(ev.id);
        if (e) { const d = dnaFuerGegner(e); killDna += d.dna; if (!d.quelle) R.dna.helfer++; }
      }
      if (ev.e === 'hit' && !ev.dummy) aktiv = true;
      if (ev.e === 'hurt' && ev.who === sim.main.id) { R.hurt += ev.amount; aktiv = true; }
      if (ev.e === 'win' || ev.e === 'lose') {
        dl.ende(sim); al.ende(sim);
        // ein zweites Ende-Ereignis (doppelt gefeuert) darf nichts mehr buchen
        const k = dnaKonto(); dl.ende(sim); al.ende(sim); if (dnaKonto() !== k) R.dna.doppelt++;
      }
    }
    if (O) {
      O.neu = 0;
      try {
        record(evs, sim.time, O.out);
        for (const ev of evs) {
          O.kg.event(ev); O.zeichen.event(ev);
          if (!O.kfx.event(ev)) {
            if (ev.e === 'hit' && ev.source === 'tackle') O.kfx.hit(ev, ev.x, 0.6, ev.z);
            if (ev.e === 'hurt') O.kfx.hurt(ev);
          }
          if (ev.e === 'kill') { const v = O.beetles.get(ev.id); if (v) { v.die(0, 0); O.dying.push(v); O.beetles.delete(ev.id); } }
        }
        for (const b of sim.blobs) {
          if (!b.alive) continue;
          let v = O.views.get(b.id);
          if (!v) { v = new (O as any).BlobView((O as any).factoryBlob(), a.hero); O.views.set(b.id, v); }
          v.update(DT, b, sim.flying, null);
          O.kg.held(v, b, DT);
        }
        O.kfx.frame(DT, true); O.kg.frame(DT); O.zeichen.frame(DT);
        for (const e of sim.enemies) if (e.alive && !e.boss && !O.beetles.has(e.id)) O.beetles.set(e.id, new (O as any).Beetle(e));
        for (const [id, v] of O.beetles) {
          const e = sim.enemies.find((q) => q.id === id && q.alive) ?? null;
          if (!v.update(DT, e, rawT)) { O.beetles.delete(id); continue; }
          if (e) { O.kg.gegner(v, e, DT); O.zeichen.gegner(v, e); }
        }
        O.dying = O.dying.filter((v) => O!.kg.sterben(v, DT, rawT));
        O.fx.update(DT);
        O.peak = Math.max(O.peak, O.fx.add.list.length + O.fx.solid.list.length);
        O.neuPeak = Math.max(O.neuPeak, O.neu);
      } catch (e) { O.err ||= String((e as Error).stack ?? e); }
    }
    dl.frame(sim); al.frame(sim); // game.ts: je Bild
    for (const e of sim.enemies) if (e.alive && !begegnet.has(e.id)) zaehle(e.id, false);
    const n = lebend();
    R.maxGegner = Math.max(R.maxGegner, n);
    R.maxGeschosse = Math.max(R.maxGeschosse, sim.shots.length);
    R.maxBlobs = Math.max(R.maxBlobs, sim.blobs.filter((b) => b.alive).length);
    const nah = sim.enemies.some((e) => e.alive && !e.dummy && Math.hypot(e.x - sim.main.x, e.z - sim.main.z) < 8);
    if (nah && !aktiv) ruhig += DT; else ruhig = 0;
    R.leerlauf = Math.max(R.leerlauf, ruhig);
    if (n === 0 && !sim.over) leer += DT; else leer = 0;
    R.luecke = Math.max(R.luecke, leer);
    R.minHp = Math.min(R.minHp, sim.main.hp / sim.main.max);
    if (!Number.isFinite(sim.main.hp) || !Number.isFinite(sim.main.x) || sim.enemies.some((e) => e.alive && (!Number.isFinite(e.x) || !Number.isFinite(e.hp)))) R.nan = true;
  }
  // Abbruch (Grenze erreicht): wie game.ts beim nächsten Lauf
  if (!sim.over) { dl.ende(sim); al.ende(sim); }
  R.over = sim.over || 'offen'; R.level = sim.level; R.stufe = sim.stufe;
  const ab = dl.abrechnung;
  const stufen = sim.over === 'win' ? sim.stufen.gesamt : Math.max(0, sim.stufe - 1);
  R.dna.ersterSieg = sim.over === 'win' && !siegeVor.includes(a.planet);
  R.dna.erwartet = killDna + stufen * DNA_BELOHNUNG.stufe + (R.dna.ersterSieg ? DNA_BELOHNUNG.planetensieg : 0);
  R.dna.verdient = ab?.verdient ?? -1;
  R.dna.konto = dnaKonto() - kontoVor;
  // Archiv: Zuwachs je Eintrag = unabhängig gezählt
  const nach = archivStand().kreaturen, fehler: string[] = [];
  for (const id of KREATUR_IDS) {
    const bg = [...begegnet.values()].filter((k) => k === id).length, bs = [...besiegt].filter((x) => begegnet.get(x) === id).length;
    const dBg = (nach[id]?.begegnet ?? 0) - (archivVor[id]?.begegnet ?? 0), dBs = (nach[id]?.besiegt ?? 0) - (archivVor[id]?.besiegt ?? 0);
    if (dBg !== bg || dBs !== bs) fehler.push(`${id}: begegnet ${dBg}/${bg}, besiegt ${dBs}/${bs}`);
    R.archiv.begegnet += bg; R.archiv.besiegt += bs;
  }
  R.archiv.ok = !fehler.length; R.archiv.text = fehler.join('; ');
  for (const k of [DNA_KEY, ARCHIV_KEY, EVO_KEY]) R.speicher[k] = (localStorage.getItem(k) ?? '').length;
  if (O) {
    // derselbe Lauf ohne Optik
    const ref: string[] = [];
    const s2 = new Sim(a.seed, { planet: a.planet, map: a.planet, karte: karteFuer(a.planet), hero: a.hero, evo, ablauf });
    let s3 = (a.seed * 2654435761) >>> 0;
    const rnd2 = () => { s3 = (s3 + 0x6d2b79f5) >>> 0; let t = s3; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    let t2 = 0;
    while (!s2.over && t2 < LIMIT) {
      if (bot(s2, rnd2)) continue;
      if (!s2.encore && s2.specialReady) s2.useSpecial();
      s2.step(DT);
      if (s2.encore) { s2.events.splice(0); continue; }
      t2 += DT;
      record(s2.events.splice(0), s2.time, ref);
    }
    R.optik = { gleich: ref.length === O.out.length && ref.every((l, i) => l === O!.out[i]), n: O.out.length, peak: O.peak, neuPeak: O.neuPeak, err: O.err };
    for (const v of O.views.values()) v.dispose?.();
  }
  return R;
}

if (!isMainThread) {
  // jeder Arbeiter hat seinen eigenen Speicher: Konto, Archiv, Siege laufen über seine Läufe weiter
  const out: Ergebnis[] = [];
  for (const a of workerData as Auftrag[]) out.push(await lauf(a));
  parentPort!.postMessage(out);
} else await haupt();

async function haupt() {
  let bad = 0, good = 0;
  const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
  const T0 = performance.now();
  const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const s = [...xs].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
  const mit = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
  const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–');
  const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '–');
  const pz = (x: number) => `${Math.round(x * 100)} %`;

  async function verteile(auftraege: Auftrag[]): Promise<Ergebnis[]> {
    const n = Math.max(1, Math.min(availableParallelism() - 1, 8, auftraege.length));
    const teile: Auftrag[][] = Array.from({ length: n }, () => []);
    auftraege.forEach((a, i) => teile[i % n].push(a));
    const res = await Promise.all(teile.filter((t) => t.length).map((t) => new Promise<Ergebnis[]>((ja, nein) => {
      const w = new Worker(new URL(import.meta.url), { workerData: t });
      w.once('message', ja); w.once('error', nein);
    })));
    return res.flat();
  }

  const EVOS: EvoArt[] = ['leer', 'mittel', 'voll'];
  console.log(`Evolution: ${EVOS.map((e) => { const s = evoSumme(stand(e)); return `${e} ${s.stufen}/${s.von} Stufen (${s.dna} DNA)`; }).join(' · ')}`);
  const P1 = PLANET_IDS[0];
  const auf: Auftrag[] = [];
  for (const hero of HERO_IDS) for (const evo of EVOS) for (let i = 1; i <= SEEDS; i++) auf.push({ hero, seed: 1100 + i, evo, planet: P1 });
  for (const planet of PLANET_IDS.slice(1)) for (const hero of HERO_IDS) for (const evo of ['leer', 'voll'] as const) auf.push({ hero, seed: 1200, evo, planet });
  for (const hero of HERO_IDS) auf.push({ hero, seed: 1300, evo: 'voll', planet: P1, optik: true });
  for (const planet of ['sturmriese', 'sturmzonen']) for (const hero of HERO_IDS) auf.push({ hero, seed: 1300, evo: 'mittel', planet, optik: true }); // mit Endboss und Brut
  for (const hero of HERO_IDS) auf.push({ hero, seed: 1400, evo: 'leer', planet: P1, voll: true });
  const alle = await verteile(auf);
  const L = alle.filter((r) => r.a.planet === P1 && !r.a.optik && !r.a.voll);
  const PL = alle.filter((r) => r.a.planet !== P1 && !r.a.optik);

  // ---------------------------------------------------------------- 1. jeder Lauf endet, kein NaN, kein Leerlauf
  console.log(`\n— Ablauf (${alle.length} Läufe)`);
  ok(new Set(alle.map((r) => r.a.planet)).size === 15 && PLANET_IDS.every((p) => HERO_IDS.every((h) =>
    ['leer', 'voll'].every((e) => alle.some((r) => r.a.planet === p && r.a.hero === h && r.a.evo === e && !r.a.optik && !r.a.voll)))),
    'Alle 15 Planeten mit jedem Helden ohne und mit voller Evolution');
  const offen = alle.filter((r) => r.over === 'offen');
  ok(!offen.length, `jeder Lauf endet (kein Endloslauf, Grenze ${LIMIT} s)${offen.length ? `: ${offen.map((r) => `${r.a.hero} ${r.a.planet} ${r.a.evo} Seed ${r.a.seed}`).join(', ')}` : ''}`);
  ok(alle.every((r) => !r.nan), 'kein NaN bei Held und Gegnern');
  const lauf1 = alle.filter((r) => r.a.planet === P1);
  ok(q(lauf1.map((r) => r.leerlauf), 1) <= 6, `Planet 1: längste Zeit mit Gegnern in 8 m, ohne Treffer und ohne getroffen zu werden ${f1(q(lauf1.map((r) => r.leerlauf), 1))} s (≤ 6 s), Mittel des längsten ${f1(mit(lauf1.map((r) => r.leerlauf)))} s`);
  ok(q(lauf1.map((r) => r.luecke), 1) <= 3.5, `Planet 1: längstes leeres Feld ${f1(q(lauf1.map((r) => r.luecke), 1))} s (≤ 3,5 s, bewusste Pausen inklusive)`);
  console.log(`· Planet 2–15: längster Leerlauf (Gegner in 8 m) ${f1(q(PL.map((r) => r.leerlauf), 1))} s, längstes leeres Feld ${f1(q(PL.map((r) => r.luecke), 1))} s (Wege zwischen den Stufen)`);

  // ---------------------------------------------------------------- 2. Balance mit Evolution
  console.log(`\n— Balance Planet 1 (Spezial-Bot, Karten zufällig, ${SEEDS} Seeds je Held und Evolution)`);
  const zeile: Record<string, Record<EvoArt, { sieg: number; n: number; t: number; minHp: number; dps: number; level: number }>> = {};
  for (const h of HERO_IDS) {
    zeile[h] = {} as never;
    for (const e of EVOS) {
      const r = L.filter((x) => x.a.hero === h && x.a.evo === e);
      zeile[h][e] = { sieg: r.filter((x) => x.over === 'win').length, n: r.length, t: q(r.map((x) => x.t), 0.5), minHp: q(r.map((x) => x.minHp), 0.5), dps: mit(r.map((x) => x.hurt / Math.max(1, x.t))), level: Math.max(...r.map((x) => x.level)) };
    }
    console.log(`  ${HEROES[h].name.padEnd(5)} ${EVOS.map((e) => { const z = zeile[h][e]; return `${e} ${z.sieg}/${z.n} Siege, ${f1(z.t)} s, Leben min ${pz(z.minHp)}, Schaden am Helden ${f1(z.dps)}/s, Level ≤ ${z.level}`; }).join(' · ')}`);
  }
  ok(HERO_IDS.every((h) => zeile[h].leer.sieg / zeile[h].leer.n >= 0.75), `ohne Evolution gewinnt jeder Held ≥ 75 % (${HERO_IDS.map((h) => `${HEROES[h].name} ${pz(zeile[h].leer.sieg / zeile[h].leer.n)}`).join(', ')})`);
  ok(HERO_IDS.every((h) => zeile[h].voll.sieg >= zeile[h].leer.sieg - 1 && zeile[h].mittel.sieg >= zeile[h].leer.sieg - 1), 'Evolution macht nicht schwächer (Siege mittel/voll ≥ leer − 1)');
  const vollL = L.filter((r) => r.a.evo === 'voll');
  ok(vollL.every((r) => r.hurt > 0), `Voll-Evolution macht nicht unverwundbar: jeder Lauf nimmt Schaden (niedrigstes Leben Median ${pz(q(vollL.map((r) => r.minHp), 0.5))}, bestes ${pz(Math.max(...vollL.map((r) => r.minHp)))})`);
  ok(HERO_IDS.every((h) => zeile[h].voll.dps >= 0.35 * zeile[h].leer.dps), `Voll-Evolution: Schaden am Helden je Sekunde ≥ 35 % von leer (${HERO_IDS.map((h) => `${HEROES[h].name} ${f1(zeile[h].leer.dps)} → ${f1(zeile[h].voll.dps)}`).join(', ')})`);
  ok(HERO_IDS.every((h) => zeile[h].voll.t >= 0.45 * zeile[h].leer.t), `Voll-Evolution: Lauf nicht zu kurz (≥ 45 % von leer: ${HERO_IDS.map((h) => `${HEROES[h].name} ${f1(zeile[h].leer.t)} → ${f1(zeile[h].voll.t)} s`).join(', ')})`);
  ok(L.every((r) => r.level <= 8), `Level am Ende höchstens 8 (höchstes ${Math.max(...L.map((r) => r.level))})`);

  console.log('\n— Planet 2–15 (je Held ein Lauf, Seed 1200, leer → voll): Sieg/Niederlage, erreichte Stufe, Dauer');
  for (const p of PLANET_IDS.slice(1)) console.log(`  ${p.padEnd(15)} ${HERO_IDS.map((h) => {
    const z = (e: EvoArt) => { const r = PL.find((x) => x.a.planet === p && x.a.hero === h && x.a.evo === e)!; return `${r.over === 'win' ? 'Sieg' : 'tot'} St. ${r.stufe} ${f1(r.t)} s`; };
    return `${HEROES[h].name} ${z('leer')} → ${z('voll')}`;
  }).join(' · ')}`);
  const plVoll = PL.filter((r) => r.a.evo === 'voll');
  ok(plVoll.every((r) => r.hurt > 0), `Planet 2–15 mit voller Evolution: jeder Lauf nimmt Schaden (${plVoll.filter((r) => r.over === 'win').length}/${plVoll.length} Siege, leer ${PL.filter((r) => r.a.evo === 'leer' && r.over === 'win').length}/${PL.length / 2})`);

  // ---------------------------------------------------------------- 3. DNA einmal verbucht
  console.log('\n— DNA');
  const dnaFalsch = alle.filter((r) => r.dna.verdient !== r.dna.erwartet || r.dna.konto !== r.dna.erwartet);
  ok(!dnaFalsch.length, `jeder Lauf verbucht genau die unabhängig gezählte DNA, Konto steigt genau so viel (${alle.length} Läufe, zusammen ${alle.reduce((s, r) => s + r.dna.verdient, 0)} DNA)${dnaFalsch.length ? `: ${dnaFalsch.slice(0, 4).map((r) => `${r.a.hero} ${r.a.planet} ${r.a.evo}: erwartet ${r.dna.erwartet}, verdient ${r.dna.verdient}, Konto ${r.dna.konto}`).join('; ')}` : ''}`);
  ok(alle.every((r) => r.dna.doppelt === 0), 'zweites Ende (doppeltes win/lose, Ende nach Ende) bucht nichts');
  ok(alle.some((r) => r.dna.helfer > 0), `Helfer (Mini-Kebos, Brut) geben 0 DNA (${alle.reduce((s, r) => s + r.dna.helfer, 0)} Helfer besiegt)`);
  const ersteSiege = alle.filter((r) => r.dna.ersterSieg).length;
  console.log(`· erste Planetensiege (je Arbeiter-Speicher einmal je Planet): ${ersteSiege}; DNA je Sieg auf Planet 1 (Median) ${q(L.filter((r) => r.over === 'win' && !r.dna.ersterSieg).map((r) => r.dna.verdient), 0.5)}`);

  // ---------------------------------------------------------------- 4. Archiv
  console.log('\n— Archiv');
  const arFalsch = alle.filter((r) => !r.archiv.ok);
  ok(!arFalsch.length, `Archiv zählt in jedem Lauf genau die unabhängig gezählten Begegnungen/Besiegten (zusammen ${alle.reduce((s, r) => s + r.archiv.begegnet, 0)} / ${alle.reduce((s, r) => s + r.archiv.besiegt, 0)})${arFalsch.length ? `: ${arFalsch.slice(0, 3).map((r) => `${r.a.hero} ${r.a.planet}: ${r.archiv.text}`).join(' | ')}` : ''}`);

  // ---------------------------------------------------------------- 5. Optik ändert nichts
  console.log('\n— Kampfgefühl, Kampf-Optik, Gegnerzeichen (Planet 1 volle Evolution, Planet 5 und 15 mittel mit Endboss)');
  for (const r of alle.filter((x) => x.a.optik)) {
    const o = r.optik!;
    ok(!o.err && o.gleich, `${HEROES[r.a.hero].name} ${r.a.planet}: ${o.n} Kampf-Ereignisse mit Optik genau wie ohne (${r.over}, ${f1(r.t)} s)${o.err ? `\n${o.err}` : ''}`);
    ok(o.peak < 900 && o.neuPeak < 120, `${HEROES[r.a.hero].name}: Teilchen je Bild höchstens ${o.peak} (Pools 1100 + 700), neu je Bild höchstens ${o.neuPeak}`);
  }

  // ---------------------------------------------------------------- 6. Messung
  console.log('\n— Messung (Node, ohne Zeichnen; ein Rechenkern je Arbeiter)');
  const ms = lauf1.filter((r) => !r.a.voll).flatMap((r) => r.ms), msP = PL.flatMap((r) => r.ms), msV = alle.filter((r) => r.a.voll).flatMap((r) => r.ms);
  const zeig = (n: string, xs: number[]) => console.log(`  ${n}: Sim-Schritt Median ${f2(q(xs, 0.5))} ms, 99 % ${f2(q(xs, 0.99))} ms, 99,9 % ${f2(q(xs, 0.999))} ms, höchstens ${f2(q(xs, 1))} ms`);
  zeig('Planet 1', ms); zeig('Planet 2–15', msP); zeig('volles Feld (Ablauf + 24 Gegner per GM)', msV);
  console.log(`  Gegner zugleich höchstens: Planet 1 ${Math.max(...L.map((r) => r.maxGegner))}, Planet 2–15 ${Math.max(...PL.map((r) => r.maxGegner))}, volles Feld ${Math.max(...alle.filter((r) => r.a.voll).map((r) => r.maxGegner))}`);
  console.log(`  Geschosse zugleich höchstens: Planet 1 ${Math.max(...L.map((r) => r.maxGeschosse))}, Planet 2–15 ${Math.max(...PL.map((r) => r.maxGeschosse))}, volles Feld ${Math.max(...alle.filter((r) => r.a.voll).map((r) => r.maxGeschosse))}`);
  ok(q(msV, 0.99) < 4, `volles Feld: 99 % der Sim-Schritte < 4 ms (ein Bild bei 60 fps hat 16,7 ms)`);
  const sp: Record<string, number> = {};
  for (const r of alle) for (const [k, v] of Object.entries(r.speicher)) sp[k] = Math.max(sp[k] ?? 0, v);
  console.log(`  localStorage höchstens: ${Object.entries(sp).map(([k, v]) => `${k} ${v} Zeichen`).join(', ')} (Läufe je Arbeiter-Speicher: ${Math.ceil(alle.length / Math.min(availableParallelism() - 1, 8))})`);
  ok(Object.values(sp).reduce((s, v) => s + v, 0) < 40_000, `localStorage für DNA + Archiv + Evolution zusammen < 40 000 Zeichen (${Object.values(sp).reduce((s, v) => s + v, 0)})`);

  console.log(`\n${bad ? '✗' : '✓'} zusammenspiel-check: ${good} ok, ${bad} fehlgeschlagen (${((performance.now() - T0) / 1000).toFixed(1)} s)`);
  process.exitCode = bad ? 1 : 0;
}
