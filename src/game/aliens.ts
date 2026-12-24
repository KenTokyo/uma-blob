/** The alien workshop's data layer: saved changes per species, mixed into the live `SPECIES` table.
 *
 * Nothing here runs by itself. The game calls `loadAliens()` once at start (src/main.ts); tools/sim-check.mts never does,
 * so the check always plays with the factory values from `BASE_SPECIES`.
 *
 * Numbers live in `FIELDS` (label, limits, step), yes/no behaviours in `FLAGS`; saving, loading, limits, reset and the
 * mix-in work for every entry there. The way of fighting (melee / ranged / healer) is a choice made of the two flags
 * `ranged` and `healer` (see `behaviourOf` / `setBehaviour`). Step 3: `slots` (six places) hold one change (`MODS`) or none per place; the live
 * table gets them as `mods` (a list of ids) and sim.ts acts on them. Step 4 can build the 3D parts from `MODS` (id, slot, colour).
 *
 * Factory slots: a creature whose own traits are changes (the Nippelzwicker, `mods` in `BASE_SPECIES`) has them in its slots from the
 * factory (`FACTORY_SLOTS`). What is saved is only the difference: a different change, or `null` for a factory slot that was emptied.
 * "Zurücksetzen" removes the difference and the factory slots are back; old saves (no species had factory slots) mean the same as before. */
import { BASE_SPECIES, SPECIES, type Species, type SpeciesDef } from './data.ts';

export const SPECIES_IDS = Object.keys(BASE_SPECIES) as Species[];

/** the six places for a change on every alien (step 3; "Körper" came as Lowkey's addition) */
export const SLOT_IDS = ['kopf', 'koerper', 'hand', 'ruecken', 'fuesse', 'spezial'] as const;
export type SlotId = (typeof SLOT_IDS)[number];
export const SLOT_NAMES: Record<SlotId, string> = { kopf: 'Kopf', koerper: 'Körper', hand: 'Hand', ruecken: 'Rücken', fuesse: 'Füße', spezial: 'Spezial' };

export type ModId =
  | 'hoerner' | 'augen' | 'helm'
  | 'leucht' | 'dickhaut' | 'glas' | 'riese'
  | 'scheren' | 'gift' | 'saugnapf'
  | 'platten' | 'stacheln' | 'fluegelchen'
  | 'sprung' | 'saugfuesse' | 'flink'
  | 'wut' | 'teilen' | 'explosion' | 'ruft'
  // the Nippelzwicker's own traits (its factory slots), wearable by every alien
  | 'hypnoaugen' | 'nippelbauch' | 'zwickhand' | 'minifuesse' | 'hypnoblick'
  // the bleeding pincer (step 3 of the Nippelzwicker: what its blood variant does, as a part for everyone)
  | 'blutzwicker'
  // Gespräch 5: changes that sound like the names on Lowkey's list (`pate` names the one that stood godparent)
  | 'kreisch' | 'schwabbel' | 'elektro' | 'fress' | 'wuerg' | 'kamm' | 'schleier' | 'trampel' | 'zickzack' | 'schreck' | 'unbeugsam';
/** `pate`: the name from Lowkey's name list whose sound the change follows (later the alien sets are named after them) */
export interface ModDef { id: ModId; slot: SlotId; name: string; text: string; colour: string; pate?: string }

/** every change, by place: what the list in the workshop shows, what sim.ts does (numbers there: `MOD` in sim.ts) and, in step 4,
 * what is built onto the beetle (`id` names the part, `colour` is its colour). An empty slot is the factory state. */
export const MODS: readonly ModDef[] = [
  { id: 'hoerner', slot: 'kopf', name: 'Hörner', text: 'Schläge im Nahkampf treffen 30 % härter und stoßen dich weg.', colour: '#ffb24a' },
  { id: 'augen', slot: 'kopf', name: 'Stielaugen', text: 'Wird schon aus großer Entfernung wach und greift früher an.', colour: '#ff7ad9' },
  { id: 'helm', slot: 'kopf', name: 'Helm', text: 'Treffer von vorn machen 40 % weniger Schaden, von der Seite 10 %.', colour: '#9fb4d8' },
  { id: 'leucht', slot: 'koerper', name: 'Leuchtkörper', text: 'Heilt sich von selbst: 3 % Leben pro Sekunde.', colour: '#7affb0' },
  { id: 'dickhaut', slot: 'koerper', name: 'Dicke Haut', text: 'Jeder Treffer macht 3 Schaden weniger (mindestens 1).', colour: '#d8a878' },
  { id: 'glas', slot: 'koerper', name: 'Glaskörper', text: '30 % weniger Leben, dafür 50 % mehr Schaden.', colour: '#8fe8ff' },
  { id: 'riese', slot: 'koerper', name: 'Riesenwuchs', text: '30 % größer und 25 % härtere Schläge, aber 10 % langsamer.', colour: '#e89cff' },
  { id: 'scheren', slot: 'hand', name: 'Große Scheren', text: 'Jeder Angriff macht 40 % mehr Schaden.', colour: '#ffd45a' },
  { id: 'gift', slot: 'hand', name: 'Giftstachel', text: 'Ein Treffer vergiftet dich: 4 Sekunden Schaden und keine Heilung.', colour: '#8dff5a' },
  { id: 'saugnapf', slot: 'hand', name: 'Saugnapf-Klauen', text: 'Ein Treffer macht dich 2,5 Sekunden lang langsam.', colour: '#6fd0ff' },
  { id: 'platten', slot: 'ruecken', name: 'Panzerplatten', text: '50 % mehr Leben, aber 20 % langsamer.', colour: '#4fd6b0' },
  { id: 'stacheln', slot: 'ruecken', name: 'Stacheln', text: 'Wer ihn im Nahkampf trifft, bekommt 30 % des Schadens zurück.', colour: '#ff8a5a' },
  { id: 'fluegelchen', slot: 'ruecken', name: 'Flügelchen', text: '15 % schneller und weicht jedem vierten Treffer aus.', colour: '#f0d8ff' },
  { id: 'sprung', slot: 'fuesse', name: 'Sprungbeine', text: 'Duckt sich, zeigt mit einer Marke, wo er landet, und springt aus der Ferne auf dich zu (alle 3,5 Sekunden) – Schaden erst bei der Landung.', colour: '#b6e83c' },
  { id: 'saugfuesse', slot: 'fuesse', name: 'Saugfüße', text: 'Steht fest: Treffer schieben ihn nicht zurück.', colour: '#c49bff' },
  { id: 'flink', slot: 'fuesse', name: 'Flinke Füße', text: '35 % schneller.', colour: '#7aa8ff' },
  { id: 'wut', slot: 'spezial', name: 'Wut', text: 'Unter 30 % Leben: 35 % schneller, 50 % mehr Schaden, glüht rot.', colour: '#ff3a4a' },
  { id: 'teilen', slot: 'spezial', name: 'Teilen', text: 'Beim Tod zerfällt er in 2 Mini-Käfer (je ¼ Leben, keine Erfahrung).', colour: '#6fe6ff' },
  { id: 'explosion', slot: 'spezial', name: 'Explodiert', text: 'Beim Tod knallt es: Schaden für dich in der Nähe.', colour: '#ff7a2a' },
  { id: 'ruft', slot: 'spezial', name: 'Ruft Hilfe', text: 'Unter 60 % Leben ruft er einmal einen kleinen Begleiter.', colour: '#ffd86a' },
  // the Nippelzwicker's traits
  { id: 'hypnoaugen', slot: 'kopf', name: 'Hypnoaugen', text: 'Riesige Spiralaugen: sieht dich schon aus großer Entfernung (8,5 statt 5,4) und macht sich allein auf den Weg.', colour: '#ffd23a' },
  { id: 'nippelbauch', slot: 'koerper', name: 'Nippelbauch', text: 'Birnenbauch mit kleinen Nippeln: 25 % mehr Leben.', colour: '#ff8a6a' },
  { id: 'zwickhand', slot: 'hand', name: 'Zwicker-Hand', text: 'Lange Arme mit zwei Fingern: greift 0,5 weiter und zwickt präzise (weicht man kaum aus).', colour: '#ffe0b0' },
  { id: 'minifuesse', slot: 'fuesse', name: 'Mini-Füße', text: 'Fluch: winzige Füße, 38 % langsamer.', colour: '#c9573a' },
  { id: 'hypnoblick', slot: 'spezial', name: 'Hypnoblick', text: 'Hat er dich nah im Blick, fixiert er dich (Augen glühen): 1 s geblendet, deine Teile greifen nicht an, und sein nächster Zwick reicht weiter und trifft sicher. Höchstens alle 8 s, danach bist du 3 s davor sicher.', colour: '#fff04a' },
  // what the Nippelzwicker's blood variant does, as a part every alien can wear
  { id: 'blutzwicker', slot: 'hand', name: 'Blutzwicker', text: 'Gezackte Zwicker: ein Treffer lässt dich 3 Sekunden bluten (höchstens 3 Wunden zugleich, Heilen stillt sie).', colour: '#e8243c' },
  // Gespräch 5 (Lowkeys Namensliste): jede klingt nach einem Namen der Liste (`pate`)
  { id: 'kreisch', slot: 'kopf', name: 'Kreischmaul', text: 'Kreischt alle 7 s, wenn du nah bist: du bist 1,6 Sekunden lang langsam (Laufen und Angriffe).', colour: '#ff4fd8', pate: 'Kreesh' },
  { id: 'schwabbel', slot: 'koerper', name: 'Schwabbelleib', text: 'Wabbelt: Treffer schieben ihn kaum, und 3 Treffer prallen halb ab (alle 4 s wächst ein Polster nach).', colour: '#ff9ac8', pate: 'Gwobbler' },
  { id: 'elektro', slot: 'koerper', name: 'Elektrohaut', text: 'Wer ihn im Nahkampf trifft, bekommt einen Schlag (60 % seines Schlags, höchstens alle 1,2 s) und ist kurz langsam.', colour: '#3ad8ff', pate: 'Zwuuk' },
  { id: 'fress', slot: 'hand', name: 'Fressmaul', text: 'Mäuler an den Händen: heilt sich um die Hälfte des Schadens, den er dir macht.', colour: '#ff9a3a', pate: 'Mnum' },
  { id: 'wuerg', slot: 'hand', name: 'Würgeschleim', text: 'Würgt alle 6 s einen Schleimklumpen auf dich (bis 6,5 weit): halber Schaden, und du klebst 2,5 s fest (langsam).', colour: '#a8e83a', pate: 'Gweup' },
  { id: 'kamm', slot: 'ruecken', name: 'Stachelkamm', text: 'Stellt alle 5 s den Kamm auf und schießt 3 Stacheln im Fächer auf dich (je 35 % seines Schlags, bis 7 weit).', colour: '#ff4a6a', pate: 'Tzrak' },
  { id: 'schleier', slot: 'ruecken', name: 'Schattenschleier', text: 'Hüllt sich alle 6 s für 2,2 s in Schatten: halb durchsichtig, jeder zweite Treffer geht daneben.', colour: '#8a5ae8', pate: 'Ghade' },
  { id: 'trampel', slot: 'fuesse', name: 'Trampelfüße', text: 'Stampft alle 4,5 s, wenn du nah bist: eine Bebenwelle rundum (60 % seines Schlags) schubst dich weg.', colour: '#d08a3a', pate: 'Dromp' },
  { id: 'zickzack', slot: 'fuesse', name: 'Zickzack-Beine', text: '10 % schneller, hüpft unberechenbar hin und her und weicht alle 3,5 s einem Treffer ganz aus.', colour: '#4affc8', pate: 'Wizik' },
  { id: 'schreck', slot: 'spezial', name: 'Schreckhaft', text: 'Unter 35 % Leben erschrickt er einmal: rennt 2,5 s schnell weg und heilt dabei 30 % seines Lebens.', colour: '#ffe45a', pate: 'Eep' },
  { id: 'unbeugsam', slot: 'spezial', name: 'Unbeugsam', text: 'Überlebt einmal einen tödlichen Treffer mit 1 Leben und ist danach eine halbe Sekunde unverwundbar.', colour: '#8fa4cc', pate: 'Brutluk' },
];
export const MODS_BY_SLOT = Object.fromEntries(SLOT_IDS.map((s) => [s, MODS.filter((m) => m.slot === s)])) as Record<SlotId, ModDef[]>;
export const modDef = (id: string | null | undefined): ModDef | undefined => MODS.find((m) => m.id === id);
/** does this id belong in this place? */
export const fitsSlot = (slot: SlotId, id: string): boolean => MODS.some((m) => m.id === id && m.slot === slot);

/** the factory slots of every species (empty for the five beetles): its own traits from `mods` in `BASE_SPECIES`, slot → id */
export const FACTORY_SLOTS = Object.fromEntries(SPECIES_IDS.map((sp) => {
  const own: Partial<Record<SlotId, ModId>> = {};
  for (const id of BASE_SPECIES[sp].mods ?? []) { const m = modDef(id); if (m && !own[m.slot]) own[m.slot] = m.id; }
  return [sp, own];
})) as Record<Species, Readonly<Partial<Record<SlotId, ModId>>>>;
/** what a slot holds at the factory (null = empty) */
export const factorySlot = (sp: Species, slot: SlotId): ModId | null => FACTORY_SLOTS[sp][slot] ?? null;

// ---------------------------------------------------------------- variants and colours (Gespräch 4, step 3)
/** A variant is a look and a boost on top of the slots (the slots stay as they are and can still be changed one by one). Only species in
 * `VARIANT_SPECIES` have them. "Gemischt": now and then (about every fourth) a spawned one is a random variant, the elite rarer (sim.ts).
 * Numbers in sim.ts (`VAR`), the look in src/creatures/nippel.ts. */
export const VARIANT_IDS = ['standard', 'hypnose', 'blutung', 'elite', 'gemischt'] as const;
export type VariantChoice = (typeof VARIANT_IDS)[number];
/** what a single creature is (a spawned one never is "gemischt") */
export type VariantId = 'hypnose' | 'blutung' | 'elite';
export const VARIANTS: Record<VariantChoice, { name: string; text: string; colour: string; colour2: string }> = {
  standard: { name: 'Standard', text: 'Wie im Entwurf: seine Merkmale, sonst nichts obendrauf.', colour: '#e2543a', colour2: '#ff9c7c' },
  hypnose: { name: 'Hypnose', text: 'Lila, die Augen glühen stärker: blendet 1,5 s statt 1, schon ab 5 statt 3,6 Abstand, und alle Blobs in der Nähe (auch deine Abspaltungen). Danach 3 s Schutz.', colour: '#8a46d0', colour2: '#d6a0ff' },
  blutung: { name: 'Blutung', text: 'Blut an den Zwickern: zwickt 30 % härter, und jeder Treffer lässt dich 3 s bluten (höchstens 3 Wunden).', colour: '#c8102e', colour2: '#ff5a5a' },
  elite: { name: 'Elite', text: 'Gold mit Krone: 60 % mehr Leben, greift 0,6 weiter, sieht dich 2 weiter und bringt 40 % mehr Erfahrung.', colour: '#e8a820', colour2: '#fff06a' },
  gemischt: { name: 'Gemischt', text: 'Ab und zu (etwa jeder vierte) ist einer im Level eine zufällige Variante, Elite am seltensten.', colour: '#e2543a', colour2: '#e8a820' },
};
export const VARIANT_SPECIES: readonly Species[] = ['nippel'];
export const hasVariants = (sp: Species) => VARIANT_SPECIES.includes(sp);

/** the five area colours of the design ("Farbvarianten (Biom)"); `dots` are the two dots under each one in the design */
export const FARBE_IDS = ['pilz', 'sumpf', 'kristall', 'salz', 'thermal'] as const;
export type FarbeId = (typeof FARBE_IDS)[number];
export type FarbeChoice = 'gebiet' | FarbeId;
export const FARBEN: Record<FarbeId, { name: string; sub: string; dots: [string, string] }> = {
  pilz: { name: 'Standard', sub: 'Pilzfeld, rot', dots: ['#e2543a', '#d87862'] },
  sumpf: { name: 'Sumpf', sub: 'moosig grün', dots: ['#86a83a', '#a8c45a'] },
  kristall: { name: 'Kristall', sub: 'lila', dots: ['#a46ad2', '#c89ae8'] },
  salz: { name: 'Salzsteppe', sub: 'blass', dots: ['#e6d4bc', '#d2b494'] },
  thermal: { name: 'Thermal', sub: 'orange', dots: ['#f0901e', '#ffb43a'] },
};
export const FARBE_SPECIES: readonly Species[] = ['nippel'];
export const hasFarben = (sp: Species) => FARBE_SPECIES.includes(sp);
/** which colour an area gives ("Nach Gebiet"). Today only planet 1 is played (its creatures wear the standard red); the others are ready
 * for when their areas come: frost → pale salt steppe, embers → thermal orange, crystals → lilac, storm giant → moss (until it gets a
 * swamp of its own). */
export const GEBIET_FARBE: Record<string, FarbeId> = { moosmond: 'pilz', zuckerfrost: 'salz', glutklumpen: 'thermal', kristallgarten: 'kristall', sturmriese: 'sumpf' };
let gebiet = 'moosmond';
/** the area that is played now (planet id of the lobby); only the colour "Nach Gebiet" reads it */
export const setGebiet = (id: string) => { gebiet = id; };
export const gebietNow = () => gebiet;
/** the colour a creature wears: its fixed choice, or the one of the area */
export const farbeFor = (choice: string | undefined, area = gebiet): FarbeId =>
  (FARBE_IDS as readonly string[]).includes(choice ?? '') ? choice as FarbeId : GEBIET_FARBE[area] ?? 'pilz';
/** THE RULE when variant and colour meet: Elite stays gold and Hypnose stays lilac – the variant wins; Standard and Blutung wear the colour
 * (Blutung with blood drops on top). The result names the paint (src/creatures/nippel.ts, `PAINTS`). */
export type PaintId = FarbeId | 'gold' | 'hypnose';
export const paintOf = (variant: VariantId | null | undefined, farbe: FarbeId): PaintId => (variant === 'elite' ? 'gold' : variant === 'hypnose' ? 'hypnose' : farbe);

/** numbers that can be changed: label, limits, step, decimals, a one-line explanation for the detail view.
 * The limits keep the game whole: size is the collision radius and the body is scaled with it (0.3 – 1.2 against 0.5 – 0.78 at the
 * factory), a shot must still be able to reach the range (see sim.ts), the attack pause cannot go below one blow. */
export const FIELDS = {
  hp: { label: 'Leben', min: 1, max: 999, step: 1, digits: 0, why: 'Wie viel er aushält (höhere Stufen haben mehr davon).' },
  dmg: { label: 'Schaden', min: 0, max: 99, step: 1, digits: 0, why: 'Wie hart ein Treffer ist (höhere Stufen schlagen härter).' },
  speed: { label: 'Tempo', min: 0.3, max: 6, step: 0.05, digits: 2, why: 'Wie schnell er läuft.' },
  range: { label: 'Reichweite', min: 0.3, max: 8, step: 0.05, digits: 2, why: 'Ab welchem Abstand er angreift. Schützen brauchen mehr.' },
  cd: { label: 'Angriffspause', min: 0.3, max: 10, step: 0.1, digits: 1, why: 'Sekunden zwischen zwei Angriffen.' },
  r: { label: 'Größe', min: 0.3, max: 1.2, step: 0.05, digits: 2, why: 'Wie groß er ist: Körper, Platz und Trefferfläche.' },
  xp: { label: 'Erfahrung', min: 1, max: 50, step: 1, digits: 0, why: 'Erfahrung für dich, wenn er besiegt ist (DNA: 1 je Gegner, Elite 10, Wächter 25, Boss 50).' },
} as const satisfies Record<string, { label: string; min: number; max: number; step: number; digits: number; why: string }>;
export type FieldId = keyof typeof FIELDS;
export const FIELD_IDS = Object.keys(FIELDS) as FieldId[];

/** yes/no behaviours */
export const FLAGS = ['ranged', 'healer', 'flies'] as const satisfies readonly (keyof SpeciesDef)[];
export type FlagId = (typeof FLAGS)[number];

/** how an alien fights: the choice behind the flags `ranged` / `healer` (a healer always shoots, too) */
export const BEHAVIOURS = ['nah', 'fern', 'heiler'] as const;
export type Behaviour = (typeof BEHAVIOURS)[number];
export const BEHAVIOUR_NAMES: Record<Behaviour, string> = { nah: 'Nahkampf', fern: 'Fernkampf', heiler: 'Heiler' };
export const BEHAVIOUR_HINTS: Record<Behaviour, string> = {
  nah: 'Läuft hin und schlägt zu.',
  fern: 'Bleibt auf Abstand und schießt.',
  heiler: 'Schießt und heilt verletzte Verbündete in der Nähe.',
};
/** a range that fits a way of fighting when the current one does not (shooters need room, fists do not) */
export const BEHAVIOUR_RANGE: Record<Behaviour, number> = { nah: 0.5, fern: BASE_SPECIES.spucker.range, heiler: BASE_SPECIES.heiler.range };
/** below this a shooter stands almost on its target; above it a fist would swing at thin air */
export const SHOOTER_MIN_RANGE = 2.5;

/** what is stored per species: only values that differ from the factory */
export type AlienFields = { [K in FieldId]?: number } & { [K in FlagId]?: boolean };
export interface AlienPatch extends AlienFields {
  /** step 3: slot → id of the change that differs from the factory; `null` = a factory slot that was emptied; missing = as at the factory */
  slots?: Partial<Record<SlotId, string | null>>;
  /** step 3 of the Nippelzwicker: the variant (missing = standard) and the colour (missing = by area); only where the species has them */
  variant?: Exclude<VariantChoice, 'standard'>;
  farbe?: FarbeId;
}
export type AlienSave = Partial<Record<Species, AlienPatch>>;

export const STORAGE_KEY = 'ab.aliens.v1';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let patches: AlienSave = {};
const listeners = new Set<() => void>();

const isSpecies = (k: string): k is Species => k in BASE_SPECIES;
const isSlot = (k: string): k is SlotId => (SLOT_IDS as readonly string[]).includes(k);
const isField = (k: string): k is FieldId => k in FIELDS;

/** a value inside its limits, rounded to its decimals; NaN stays NaN */
export function clampField(f: FieldId, v: number): number {
  const d = FIELDS[f];
  const k = 10 ** d.digits;
  return Math.min(d.max, Math.max(d.min, Math.round(v * k) / k));
}

/** the factory value of one number or yes/no */
export const baseValue = (sp: Species, f: FieldId): number => BASE_SPECIES[sp][f];
/** the value that counts now */
export const valueOf = (sp: Species, f: FieldId): number => SPECIES[sp][f];

export const isChanged = (sp: Species, f?: FieldId): boolean => {
  const p = patches[sp];
  if (!p) return false;
  return f ? p[f] !== undefined : Object.keys(p).length > 0;
};
export const anyChanged = (): boolean => SPECIES_IDS.some((s) => isChanged(s));
/** a copy of what is changed for one species */
export const patchOf = (sp: Species): Readonly<AlienPatch> => ({ ...patches[sp] });

/** read only what is valid; anything else is dropped without a word */
function clean(raw: unknown): AlienSave {
  const out: AlienSave = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [sp, src] of Object.entries(raw as Record<string, unknown>)) {
    if (!isSpecies(sp) || !src || typeof src !== 'object') continue;
    const p: AlienPatch = {};
    for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
      if (isField(k)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const n = clampField(k, v);
        if (n !== BASE_SPECIES[sp][k]) (p as Record<string, number>)[k] = n;
      } else if ((FLAGS as readonly string[]).includes(k)) {
        if (typeof v === 'boolean' && v !== !!BASE_SPECIES[sp][k as FlagId]) (p as Record<string, boolean>)[k] = v;
      } else if (k === 'slots' && v && typeof v === 'object') {
        const slots: Partial<Record<SlotId, string | null>> = {};
        for (const [s, id] of Object.entries(v as Record<string, unknown>)) {
          if (!isSlot(s)) continue;
          const fac = factorySlot(sp, s);
          // only what differs from the factory: another change, or an emptied factory slot
          if (typeof id === 'string' && fitsSlot(s, id) && id !== fac) slots[s] = id;
          else if (id === null && fac) slots[s] = null;
        }
        if (Object.keys(slots).length) p.slots = slots;
      } else if (k === 'variant') {
        if (hasVariants(sp) && typeof v === 'string' && v !== 'standard' && (VARIANT_IDS as readonly string[]).includes(v)) p.variant = v as AlienPatch['variant'];
      } else if (k === 'farbe') {
        if (hasFarben(sp) && typeof v === 'string' && (FARBE_IDS as readonly string[]).includes(v)) p.farbe = v as FarbeId;
      }
    }
    // a healer always shoots: a saved "healer without ranged" would only be a leftover
    if (p.healer && p.ranged === false) delete p.ranged;
    if (Object.keys(p).length) out[sp] = p;
  }
  return out;
}

/** the change in a slot that counts now: the saved difference, else the factory slot */
function slotNow(sp: Species, slot: SlotId): string | null {
  const s = patches[sp]?.slots;
  return s && slot in s ? s[slot] ?? null : factorySlot(sp, slot);
}

/** put the saved changes into the live SPECIES table (the factory values stay in BASE_SPECIES) */
function apply(sp: Species) {
  const live = SPECIES[sp] as unknown as Record<string, unknown>;
  delete live.mods; delete live.variant; delete live.farbe;
  for (const f of FLAGS) delete live[f]; // yes/no keys the factory does not have (e.g. `ranged` on a beetle) must not stay behind
  Object.assign(live, BASE_SPECIES[sp]);
  delete live.mods;
  const p = patches[sp];
  if (p) {
    for (const f of FIELD_IDS) if (p[f] !== undefined) live[f] = p[f];
    for (const f of FLAGS) if (p[f] !== undefined) live[f] = p[f];
    if (live.healer) live.ranged = true; // a healer always shoots
    if (p.variant) live.variant = p.variant;
    if (p.farbe) live.farbe = p.farbe;
  }
  // factory slots and saved differences, in slot order
  const ids = SLOT_IDS.map((s) => slotNow(sp, s)).filter((id): id is string => !!id);
  if (ids.length) live.mods = ids;
}

function save() {
  try {
    if (Object.keys(patches).length) store?.setItem(STORAGE_KEY, JSON.stringify({ v: 1, aliens: patches }));
    else store?.removeItem(STORAGE_KEY);
  } catch { /* storage full or blocked: the change still counts until the page closes */ }
}

function changed() { save(); listeners.forEach((fn) => fn()); }

const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** read the saved changes and apply them; call once before the game is created. Broken or old data is ignored. */
export function loadAliens(storage: Store | null = defaultStore()) {
  store = storage;
  patches = {};
  try {
    const text = store?.getItem(STORAGE_KEY);
    const data = text ? JSON.parse(text) : null;
    if (data && typeof data === 'object' && data.v === 1) patches = clean(data.aliens);
  } catch { patches = {}; }
  for (const sp of SPECIES_IDS) apply(sp);
}

/** set one number; returns the value that now counts (inside the limits). The factory value removes the change. */
export function setField(sp: Species, f: FieldId, v: number): number {
  if (!Number.isFinite(v)) return valueOf(sp, f);
  const n = clampField(f, v);
  const p = (patches[sp] ??= {});
  if (n === BASE_SPECIES[sp][f]) delete p[f]; else p[f] = n;
  if (!Object.keys(p).length) delete patches[sp];
  apply(sp);
  changed();
  return n;
}

/** the value of a yes/no that counts now / at the factory */
export const flagOf = (sp: Species, f: FlagId): boolean => !!SPECIES[sp][f];
export const baseFlag = (sp: Species, f: FlagId): boolean => !!BASE_SPECIES[sp][f];
export const isFlagChanged = (sp: Species, f: FlagId): boolean => patches[sp]?.[f] !== undefined;

/** set one yes/no; the factory value removes the change */
export function setFlag(sp: Species, f: FlagId, v: boolean): boolean {
  const p = (patches[sp] ??= {});
  if (v === baseFlag(sp, f)) delete p[f]; else p[f] = v;
  if (!Object.keys(p).length) delete patches[sp];
  apply(sp);
  changed();
  return flagOf(sp, f);
}

export const behaviourOf = (sp: Species, live: Pick<SpeciesDef, 'ranged' | 'healer'> = SPECIES[sp]): Behaviour => live.healer ? 'heiler' : live.ranged ? 'fern' : 'nah';
export const baseBehaviour = (sp: Species): Behaviour => behaviourOf(sp, BASE_SPECIES[sp]);
export const isBehaviourChanged = (sp: Species): boolean => isFlagChanged(sp, 'ranged') || isFlagChanged(sp, 'healer');

/** change the way of fighting. If the current range does not fit the new way (a fist with a spit range, a shooter standing
 * on its target) a fitting one is set: the species' own factory range when going back to its own way, else a typical one.
 * Returns the range that counts afterwards. */
export function setBehaviour(sp: Species, b: Behaviour): number {
  setFlag(sp, 'ranged', b !== 'nah');
  setFlag(sp, 'healer', b === 'heiler');
  const range = valueOf(sp, 'range'), shooter = b !== 'nah';
  const misfit = shooter ? range < SHOOTER_MIN_RANGE : range >= SHOOTER_MIN_RANGE;
  if (!misfit) return range;
  const own = b === baseBehaviour(sp) || (shooter && baseBehaviour(sp) !== 'nah');
  return setField(sp, 'range', own ? baseValue(sp, 'range') : BEHAVIOUR_RANGE[b]);
}

/** put a change into a slot (null = empty); an id that does not belong in that place is refused (false).
 * The factory's choice removes the saved difference; emptying a factory slot is saved as `null`. */
export function setSlot(sp: Species, slot: SlotId, id: string | null): boolean {
  if (id && !fitsSlot(slot, id)) return false;
  const p = (patches[sp] ??= {});
  const slots = (p.slots ??= {});
  const fac = factorySlot(sp, slot);
  if ((id ?? null) === fac) delete slots[slot]; else slots[slot] = id ?? null;
  if (!Object.keys(slots).length) delete p.slots;
  if (!Object.keys(p).length) delete patches[sp];
  apply(sp);
  changed();
  return true;
}
/** Gespräch 5 (Alien-Sets): all six places at once – `slots[s]` is the change for place `s`, a missing or null entry EMPTIES that place.
 * One save, one call to the listeners. An id in the wrong place refuses the whole call (false, nothing changed). */
export function setSlots(sp: Species, slots: Partial<Record<SlotId, string | null>>): boolean {
  if (SLOT_IDS.some((s) => { const id = slots[s]; return !!id && !fitsSlot(s, id); })) return false;
  const p = (patches[sp] ??= {});
  const out: Partial<Record<SlotId, string | null>> = {};
  for (const s of SLOT_IDS) {
    const id = slots[s] ?? null, fac = factorySlot(sp, s);
    if (id !== fac) out[s] = id;
  }
  if (Object.keys(out).length) p.slots = out; else delete p.slots;
  if (!Object.keys(p).length) delete patches[sp];
  apply(sp);
  changed();
  return true;
}
export const slotOf = (sp: Species, slot: SlotId): string | null => slotNow(sp, slot);
/** is this slot different from the factory? */
export const isSlotChanged = (sp: Species, slot: SlotId): boolean => !!patches[sp]?.slots && slot in patches[sp]!.slots!;
/** the changes that count now for one species, in slot order */
export const modsOf = (sp: Species): ModDef[] => SLOT_IDS.map((s) => modDef(slotOf(sp, s))).filter((m): m is ModDef => !!m);

/** the variant chosen for a species ('standard' when none) */
export const variantOf = (sp: Species): VariantChoice => patches[sp]?.variant ?? 'standard';
/** choose a variant; 'standard' removes the choice. A species without variants refuses (false). */
export function setVariant(sp: Species, v: VariantChoice): boolean {
  if (!hasVariants(sp) || !(VARIANT_IDS as readonly string[]).includes(v)) return false;
  const p = (patches[sp] ??= {});
  if (v === 'standard') delete p.variant; else p.variant = v;
  if (!Object.keys(p).length) delete patches[sp];
  apply(sp);
  changed();
  return true;
}
/** the colour chosen for a species ('gebiet' when none) */
export const farbeChoiceOf = (sp: Species): FarbeChoice => patches[sp]?.farbe ?? 'gebiet';
/** choose a colour; 'gebiet' removes the choice. A species without colours refuses (false). */
export function setFarbe(sp: Species, f: FarbeChoice): boolean {
  if (!hasFarben(sp) || (f !== 'gebiet' && !(FARBE_IDS as readonly string[]).includes(f))) return false;
  const p = (patches[sp] ??= {});
  if (f === 'gebiet') delete p.farbe; else p.farbe = f;
  if (!Object.keys(p).length) delete patches[sp];
  apply(sp);
  changed();
  return true;
}

export function resetAlien(sp: Species) {
  delete patches[sp];
  apply(sp);
  changed();
}

export function resetAll() {
  patches = {};
  for (const sp of SPECIES_IDS) apply(sp);
  changed();
}

/** call `fn` after every change; returns the way to stop */
export function onAliens(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
