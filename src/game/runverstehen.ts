/** Messpunkte der Sim. Keine eigene Uhr, keine Spielentscheidungen und kein Profilspeicher. */
import { HERO_SOURCE_NAMES, PARTS, SOURCE_NAMES, isHeroSource, type HitSource, type PartId } from './data.ts';
import type { Sim, Ev } from './sim.ts';

export const RING_GROESSE = 16384;
export interface Treffer {
  gegner: string; angriff: string; vorher: number; verloren: number; schild: number;
  bereit: boolean; cooldown: number; ausgang?: 'Lazarus' | 'Gefallen' | 'Tödlich';
}
type Eintrag = { zeit: number; art: 'Treffer' | 'Heilung' | 'Schaden' | 'Status' | 'Schild'; name: string;
  bis?: number; gemeinsam?: boolean; menge?: number; treffer?: Treffer; teil?: boolean };
export type Sonderquelle = 'Teilstücke' | 'Artefakt-Dornen' | 'Artefakt-Explosion' | 'Apex' | 'Doppelschaltung';
export type Quelle = HitSource | Sonderquelle;
export function quellname(id: Quelle, primaer = PARTS.tackle.name): string {
  if (id === 'tackle') return primaer;
  if (id === 'Teilstücke' || id === 'Artefakt-Dornen' || id === 'Artefakt-Explosion' || id === 'Apex' || id === 'Doppelschaltung') return id;
  if (id === 'schimmerbeine') return 'Schimmerbeine · Giftspur';
  if (id === 'spiegelhaut') return 'Spiegelhaut · Reflexion';
  if (isHeroSource(id)) return HERO_SOURCE_NAMES[id];
  return id === 'sterne' || id === 'glut' ? SOURCE_NAMES[id] : PARTS[id].name;
}

// Erst nach dem Sortieren runden. Größte Nachkommarestwerte bekommen die fehlenden Zehntel.
export function topDrei(quellen: ReadonlyMap<Quelle, number>, primaer?: string) {
  const liste = [...quellen].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const gesamt = liste.reduce((s, [, n]) => s + n, 0);
  const top = liste.slice(0, 3).map(([id, wert]) => ({ name: quellname(id, primaer), wert }));
  if (liste.length > 3) top.push({ name: 'Übrige', wert: liste.slice(3).reduce((s, [, n]) => s + n, 0) });
  const zeilen = top.map(q => {
    const genau = 1000 * q.wert / gesamt;
    return { ...q, zehntel: Math.floor(genau), rest: genau % 1 };
  });
  const fehlt = 1000 - zeilen.reduce((s, q) => s + q.zehntel, 0);
  for (const q of [...zeilen].sort((a, b) => b.rest - a.rest).slice(0, fehlt)) q.zehntel++;
  return { gesamt, zeilen };
}

export interface Wirkung { schaden: number; heilung: number; langsam: number; kontakte: number; schutz: number; ausgewichen: number; verstaerkt: number }
export class RunMessung {
  primaer = PARTS.tackle.name;
  private ring: (Eintrag | undefined)[] = [];
  private start = 0;
  private anzahl = 0;
  private zeit = 0;
  private vollBis = -1;
  private fertig?: RunErgebnis;
  private quellen = new Map<Quelle, number>();
  private teile = new Map<PartId, Wirkung>();
  private summen = { heilung: 0, ueberheilung: 0, overkill: 0, ausgewichen: 0, rohAusgewichen: 0, mana: 0, rettungen: 0 };
  get belegt() { return this.anzahl; }

  tick(zeit: number) {
    this.zeit = zeit;
    while (this.anzahl && this.ring[this.start]!.zeit < zeit - 10) this.entferne();
  }
  private entferne() {
    this.ring[this.start] = undefined;
    this.start = (this.start + 1) % RING_GROESSE;
    this.anzahl--;
  }
  private eintrag(e: Eintrag) {
    if (this.fertig) return;
    if (this.anzahl === RING_GROESSE) {
      this.vollBis = this.ring[this.start]!.zeit + 10;
      this.entferne();
    }
    this.ring[(this.start + this.anzahl++) % RING_GROESSE] = e;
  }
  wirkung(p: PartId) {
    let w = this.teile.get(p);
    if (!w) {
      w = { schaden: 0, heilung: 0, langsam: 0, kontakte: 0, schutz: 0, ausgewichen: 0, verstaerkt: 0 };
      this.teile.set(p, w);
    }
    return w;
  }
  schaden(von: HitSource, echt: number, schaden: number, quelle?: Sonderquelle) {
    const id = quelle ?? von;
    this.quellen.set(id, (this.quellen.get(id) ?? 0) + echt);
    this.summen.overkill += Math.max(0, schaden - echt);
    if (!quelle && !isHeroSource(von) && von !== 'tackle' && von !== 'glut' && von !== 'sterne') this.wirkung(von).schaden += echt;
    this.eintrag({ art: 'Schaden', zeit: this.zeit, name: quellname(id, this.primaer), menge: echt });
  }
  heilung(name: string, soll: number, gut: number, teil = false, mutation?: PartId) {
    const echt = Math.max(0, gut);
    this.summen.heilung += echt;
    this.summen.ueberheilung += Math.max(0, soll - echt);
    if (mutation) this.wirkung(mutation).heilung += echt;
    if (echt || name === 'Heilknopf') this.eintrag({ art: 'Heilung', zeit: this.zeit, name, menge: echt, teil });
  }
  ausweichen(roh: number, name: string, fluegel: boolean) {
    this.summen.ausgewichen++;
    this.summen.rohAusgewichen += roh;
    if (fluegel) this.wirkung('fluegel').ausgewichen++;
    this.status(name + ' · ausgewichen');
  }
  membran(weg: number) { this.summen.mana += weg; }
  treffer(treffer: Treffer, teil: boolean) {
    this.eintrag({ zeit: this.zeit, art: 'Treffer', name: treffer.gegner, treffer, teil });
  }
  status(name: string) { this.eintrag({ zeit: this.zeit, art: 'Status', name }); }
  event(e: Ev) {
    if (e.e === 'shield' && (e.state === 'an' || e.state === 'aus'))
      this.eintrag({ zeit: this.zeit, art: 'Schild', name: e.state === 'an' ? 'Schild aufgebaut' : 'Schild abgelaufen', menge: e.amount });
    if (e.e === 'afflict') this.status(({ blut: 'Blutung', gift: 'Vergiftet', saugnapf: 'Verlangsamt' })[e.kind]);
    if (e.e === 'hypno' && e.dazed) this.status('Benommen');
    if (e.e === 'snare') this.status('Fangpflanze · verlangsamt');
    if (e.e === 'split') this.status('Geteilt');
    if (e.e === 'merge') this.status('Vereint');
  }
  gerettet() { this.summen.rettungen++; }

  snapshot(sim: Sim) {
    if (this.fertig) return this.fertig;
    this.tick(sim.time);
    const verlauf: Eintrag[] = [];
    for (let i = 0; i < this.anzahl; i++) {
      const e = this.ring[(this.start + i) % RING_GROESSE]!;
      const vor = verlauf.at(-1);
      // Nur aufeinanderfolgende gleichartige Impulse innerhalb derselben Sekunde bündeln.
      const regen = e.art === 'Heilung' && e.name === 'Regeneration';
      if (vor && (e.art === 'Schaden' || regen) && vor.art === e.art && vor.name === e.name &&
          Math.floor(this.zeit - e.zeit) === Math.floor(this.zeit - vor.zeit)) {
        if (regen && vor.teil !== e.teil) vor.gemeinsam = true;
        vor.menge! += e.menge!;
        vor.bis = e.zeit;
      } else verlauf.push({ ...e });
    }
    const { raw, reduced, shielded } = sim.held.tally;
    const teile = [...new Set([...sim.parts.keys(), ...sim.ovLeih.keys()])].filter(p => p !== 'tackle')
      .map(p => {
        const passiv = PARTS[p].passiv;
        let bonus = 0;
        if (passiv) sim.passivSumme(passiv.art, (id, wert) => { if (id === p) bonus = wert; });
        return { id: p, rang: sim.lvl(p), bonus, ...this.wirkung(p) };
      });
    const ergebnis = { ...this.summen, zeit: this.zeit, verlauf, begrenzt: this.vollBis >= this.zeit, teile,
      schild: shielded, panzerhaut: raw - reduced, quellen: new Map(this.quellen), ...topDrei(this.quellen, this.primaer) };
    if (sim.over) {
      this.fertig = ergebnis;
      this.ring = [];
      this.anzahl = 0;
      this.teile.clear();
      this.quellen.clear();
    }
    return ergebnis;
  }
}
export type RunErgebnis = { zeit: number; verlauf: Eintrag[]; begrenzt: boolean; teile: (Wirkung & { id: PartId; rang: number; bonus: number })[];
  schild: number; panzerhaut: number; quellen: Map<Quelle, number>; heilung: number; ueberheilung: number; overkill: number;
  ausgewichen: number; rohAusgewichen: number; mana: number; rettungen: number } & ReturnType<typeof topDrei>;
