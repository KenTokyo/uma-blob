/** Rechte des Game Masters (Gespräch 6, Schritt 1): „Vollzugriff“ – ein entsperrtes Gerät kommt überall hin, ohne erst zu spielen.
 * Reine Logik, kein DOM, kein three, KEINE Importe: so entsteht kein Kreis (freischalt.ts ↔ ui/gm.ts ↔ ui/lobbydata.ts).
 *
 * - Der Schalter „Vollzugriff“ (GM-Bereich, src/ui/gm.ts) steht in localStorage `ab.gmrechte.v1`. Standard: an. Gespeichert wird nur „aus“
 *   (`{"v":1,"voll":false}`); fehlt der Eintrag, ist er kaputt oder gibt es keinen Speicher, gilt „an“ (ohne Speicher hält ein „aus“ bis die Seite zugeht).
 * - `gmVollzugriff()` = Gerät entsperrt UND Schalter an. Ob das Gerät entsperrt ist, sagt src/ui/gm.ts über `registriereGm(gmUnlocked)`
 *   (ohne Anmeldung: nie Vollzugriff – für Spieler ändert sich nichts) und meldet An-/Abmelden über `gmRechteGeaendert()`.
 * - Wirkung heute: alle Planeten in der Lobby offen (`wendePlanetenAn` in src/game/freischalt.ts hört über `onVollzugriff`). Der gespeicherte
 *   Freischalt-Stand bleibt unberührt; Vollzugriff legt sich nur darüber.
 * Geprüft von tools/gmrechte-check.mts. */

export const GMRECHTE_KEY = 'ab.gmrechte.v1';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** der Stand für einen Browser, der keinen Speicher gibt (gilt dann bis die Seite zugeht) */
let memory = true;
let gmOffen: () => boolean = () => false;
const listeners = new Set<() => void>();

function melde() { listeners.forEach((fn) => { try { fn(); } catch { /* ein Zuhörer darf die anderen nicht aufhalten */ } }); }

/** src/ui/gm.ts sagt hier, wie man fragt, ob dieses Gerät entsperrt ist */
export function registriereGm(fn: () => boolean) { gmOffen = fn; melde(); }
/** An- oder Abmelden ist passiert (src/ui/gm.ts): wer zuhört, rechnet neu */
export function gmRechteGeaendert() { melde(); }

/** der Schalter selbst (ohne Rücksicht auf die Anmeldung); kaputt oder fehlend → an */
export function vollzugriffSchalter(): boolean {
  const s = defaultStore();
  if (!s) return memory;
  let text: string | null;
  try { text = s.getItem(GMRECHTE_KEY); } catch { return memory; }
  if (!text) return true;
  try { const o = JSON.parse(text) as unknown; return !(o && typeof o === 'object' && (o as Record<string, unknown>).voll === false); } catch { return true; }
}

/** Vollzugriff gilt jetzt: das Gerät ist als Game Master entsperrt und der Schalter ist an */
export function gmVollzugriff(): boolean {
  let offen = false;
  try { offen = gmOffen() === true; } catch { offen = false; }
  return offen && vollzugriffSchalter();
}

/** den Schalter setzen (an = Eintrag weg, aus = gespeichert) und es melden */
export function setzeVollzugriff(on: boolean) {
  memory = !!on;
  const s = defaultStore();
  try { if (on) s?.removeItem(GMRECHTE_KEY); else s?.setItem(GMRECHTE_KEY, JSON.stringify({ v: 1, voll: false })); } catch { /* bleibt in `memory` */ }
  melde();
}

/** nach jeder Änderung (Schalter, An-/Abmelden) `fn` rufen; gibt das Abmelden zurück */
export function onVollzugriff(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
