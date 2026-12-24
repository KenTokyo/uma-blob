import { ARTEFACTS, PARTS, type ArtefactId, type PartId } from './data.ts';

export const RUNOPTIONEN_KEY = 'ab.runoptionen.v1';

export interface RunOptionen {
  heilungZwischenStationen: number;
  manaRegenZwischenStationen: number;
  cooldownsBehalten: boolean;
  buffsUeberStationen: boolean;
  autoSpeichern: boolean;
  testStartLevel: number;
  testStartTeile: Partial<Record<PartId, number>>;
  testStartArtefakte: ArtefactId[];
}

export const STANDARD_RUNOPTIONEN: RunOptionen = {
  heilungZwischenStationen: 0,
  manaRegenZwischenStationen: 0,
  cooldownsBehalten: true,
  buffsUeberStationen: true,
  autoSpeichern: true,
  testStartLevel: 1,
  testStartTeile: {},
  testStartArtefakte: [],
};

const objekt = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const zahl = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
const schalter = (v: unknown, fallback: boolean) => typeof v === 'boolean' ? v : fallback;

export function sanitizeRunOptionen(raw: unknown): RunOptionen {
  const basis = STANDARD_RUNOPTIONEN;
  try {
    const input = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const o = objekt(input) ? { ...input } : {};
    const teile: RunOptionen['testStartTeile'] = {};
    if (objekt(o.testStartTeile)) {
      for (const [id, stufe] of Object.entries(o.testStartTeile)) {
        if (id === 'tackle' || !Object.hasOwn(PARTS, id)) continue;
        const wert = zahl(stufe, 0, 3, 0);
        if (wert) teile[id as PartId] = wert;
      }
    }
    const artefakte = new Set<ArtefactId>();
    if (Array.isArray(o.testStartArtefakte)) {
      for (const id of o.testStartArtefakte) {
        if (typeof id === 'string' && Object.hasOwn(ARTEFACTS, id)) artefakte.add(id as ArtefactId);
      }
    }
    return {
      heilungZwischenStationen: zahl(o.heilungZwischenStationen, 0, 100, basis.heilungZwischenStationen),
      manaRegenZwischenStationen: zahl(o.manaRegenZwischenStationen, 0, 100, basis.manaRegenZwischenStationen),
      cooldownsBehalten: schalter(o.cooldownsBehalten, basis.cooldownsBehalten),
      buffsUeberStationen: schalter(o.buffsUeberStationen, basis.buffsUeberStationen),
      autoSpeichern: schalter(o.autoSpeichern, basis.autoSpeichern),
      testStartLevel: zahl(o.testStartLevel, 1, 10, basis.testStartLevel),
      testStartTeile: teile,
      testStartArtefakte: [...artefakte],
    };
  } catch {
    return { ...basis, testStartTeile: {}, testStartArtefakte: [] };
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let aktuell: RunOptionen | undefined;
let gespeichert = true;
const listeners = new Set<(optionen: RunOptionen) => void>();

function kopie(o: RunOptionen): RunOptionen {
  return { ...o, testStartTeile: { ...o.testStartTeile }, testStartArtefakte: [...o.testStartArtefakte] };
}

export function ladeRunOptionen(storage?: Store | null): RunOptionen {
  store = null;
  try {
    store = storage === undefined ? globalThis.localStorage ?? null : storage;
    aktuell = sanitizeRunOptionen(store?.getItem(RUNOPTIONEN_KEY));
    gespeichert = !!store;
  } catch {
    aktuell = kopie(STANDARD_RUNOPTIONEN);
    gespeichert = false;
  }
  return kopie(aktuell);
}

export function runOptionen(): RunOptionen {
  return aktuell ? kopie(aktuell) : ladeRunOptionen();
}

export const runOptionenGespeichert = () => gespeichert;

/** Die beiden Auswahlen werden als Ganzes ersetzt, damit auch das letzte Teil abwählbar ist. */
export function setzeRunOptionen(patch: Partial<RunOptionen>): RunOptionen {
  const vorher = runOptionen();
  try {
    aktuell = sanitizeRunOptionen({ ...vorher, ...patch });
  } catch { return vorher; }
  try {
    const text = JSON.stringify(aktuell);
    if (text === JSON.stringify(STANDARD_RUNOPTIONEN)) store?.removeItem(RUNOPTIONEN_KEY);
    else store?.setItem(RUNOPTIONEN_KEY, text);
    gespeichert = !!store;
  } catch { gespeichert = false; }
  for (const fn of listeners) {
    try { fn(runOptionen()); } catch { /* Andere Zuhörer weiter benachrichtigen. */ }
  }
  return runOptionen();
}

export function onRunOptionen(fn: (optionen: RunOptionen) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function resetRunOptionen(): RunOptionen {
  return setzeRunOptionen(STANDARD_RUNOPTIONEN);
}
