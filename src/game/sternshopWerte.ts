/** Gespräch 6 (Overnight 3/3): zentrale Werte des Sternenshops – alle zehn dauerhaften Grundwerte, Höchststände und Sternenpreise.
 * Reine Daten, kein Speicher, kein DOM – so können heldenkampf.ts, der Shop und die Prüfungen dieselben Zahlen lesen.
 *
 * Jeder Wert ist ein dauerhafter, additiver Grundbonus (0 … 10 Ränge). Die Berechnungsreihenfolge in heldenkampf.ts `heroValues`:
 *   1. Charakterbasiswerte → 2. diese Shopboni → 3. permanenter Skilltree (Evolution) → 4. temporäre Run-Verbesserungen
 *   (Level, Karten, Mutationen, GM-Profil) → 5. situationsabhängige Effekte (Skill-Lauf). */
export const SHOP_MAX_RANG = 10;

/** was EIN Rang je Wert addiert (in den Einheiten des Spiels: HP, Schadenspunkte, Prozentpunkte, m/s …) */
export const SHOP_WERTE = {
  maxHp: 5,
  schaden: 0.5,
  intelligenz: 0.5,
  beweglichkeit: 0.5,
  tempo: 1,
  mana: 3,
  krit: 0.005,
  kritSchaden: 0.01,
  ruestung: 0.5,
  manaRegen: 0.1,
} as const;

export type ShopStatId = keyof typeof SHOP_WERTE;

/** Sternenpreis je Rang (1 … 10) eines Werts – steigt mit jedem Rang; zentral änderbar */
export const SHOP_STANDARD_KOSTEN: readonly number[] = [1, 2, 3, 5, 7, 10, 13, 17, 22, 30];

export interface ShopStatDef {
  id: ShopStatId;
  name: string;
  /** was der Wert tut, in Alltagswörtern */
  text: string;
  /** die Wirkung EINES Rangs als kurzer Text */
  proRang: string;
  icon: string;
  farbe: string;
  kosten: readonly number[];
}

export const SHOP_STATS: readonly ShopStatDef[] = [
  { id: 'maxHp', name: 'Maximale HP', text: 'Mehr Leben für jeden Helden – von Anfang an in jedem Lauf.', proRang: '+' + SHOP_WERTE.maxHp + ' HP pro Rang', icon: 'heart', farbe: '#46e07a', kosten: SHOP_STANDARD_KOSTEN },
  { id: 'schaden', name: 'Physischer Schaden', text: 'Jeder physische Angriff (Nahkampf wie Geschoss) schlägt härter zu.', proRang: '+' + SHOP_WERTE.schaden.toLocaleString('de-DE') + ' Schaden pro Rang', icon: 'sword', farbe: '#ffb02e', kosten: SHOP_STANDARD_KOSTEN },
  { id: 'intelligenz', name: 'Intelligenz', text: 'Stärkt Spezialfähigkeiten und den Manastrom.', proRang: '+' + SHOP_WERTE.intelligenz.toLocaleString('de-DE') + ' Intelligenz pro Rang', icon: 'helix', farbe: '#b98aff', kosten: SHOP_STANDARD_KOSTEN },
  { id: 'beweglichkeit', name: 'Beweglichkeit', text: 'Mehr Beweglichkeit: schnelleres Zuschlagen und stärkere Fernangriffe.', proRang: '+' + SHOP_WERTE.beweglichkeit.toLocaleString('de-DE') + ' Beweglichkeit pro Rang', icon: 'boot', farbe: '#7aa8ff', kosten: SHOP_STANDARD_KOSTEN },
  { id: 'tempo', name: 'Bewegungstempo', text: 'Der Blob kommt schneller voran – und ist damit schwerer zu treffen.', proRang: '+' + SHOP_WERTE.tempo + ' Bewegungstempo pro Rang', icon: 'haste', farbe: '#ffd35a', kosten: SHOP_STANDARD_KOSTEN },
  { id: 'mana', name: 'Mana', text: 'Mehr maximales Mana: Spezialfähigkeiten sind öfter einsatzbereit.', proRang: '+' + SHOP_WERTE.mana + ' Mana pro Rang', icon: 'dna', farbe: '#7ee9ff', kosten: SHOP_STANDARD_KOSTEN },
  { id: 'krit', name: 'Kritische Trefferchance', text: 'Öfter kritische Treffer mit vollem Krit-Schaden.', proRang: '+' + (SHOP_WERTE.krit * 100).toLocaleString('de-DE') + ' %-Punkte Krit pro Rang', icon: 'crit', farbe: '#ff6a9a', kosten: SHOP_STANDARD_KOSTEN },
  { id: 'kritSchaden', name: 'Kritischer Schaden', text: 'Kritische Treffer richten noch mehr Schaden an.', proRang: '+' + (SHOP_WERTE.kritSchaden * 100).toLocaleString('de-DE') + ' %-Punkt Krit-Schaden pro Rang', icon: 'kraft', farbe: '#ff8a4c', kosten: SHOP_STANDARD_KOSTEN },
  { id: 'ruestung', name: 'Rüstung', text: 'Jeder Treffer nimmt ein Stück weniger Leben weg.', proRang: '+' + SHOP_WERTE.ruestung.toLocaleString('de-DE') + ' Rüstung pro Rang', icon: 'shield', farbe: '#9fb4d8', kosten: SHOP_STANDARD_KOSTEN },
  { id: 'manaRegen', name: 'Manaregeneration', text: 'Mana füllt sich schneller von selbst wieder auf.', proRang: '+' + SHOP_WERTE.manaRegen.toLocaleString('de-DE') + ' Mana/s pro Rang', icon: 'zeit', farbe: '#52e5ff', kosten: SHOP_STANDARD_KOSTEN },
];

export const SHOP_BY_ID: Readonly<Record<ShopStatId, ShopStatDef>> = Object.fromEntries(SHOP_STATS.map((s) => [s.id, s])) as Record<ShopStatId, ShopStatDef>;

/** frische Rang-Tabelle (alles 0) */
export type ShopRanks = Record<ShopStatId, number>;
export const leereRaenge = (): ShopRanks => ({ maxHp: 0, schaden: 0, intelligenz: 0, beweglichkeit: 0, tempo: 0, mana: 0, krit: 0, kritSchaden: 0, ruestung: 0, manaRegen: 0 });

/** Preis des nächsten Rangs (null = maxed) */
export const rangKosten = (id: ShopStatId, rang: number): number | null => SHOP_BY_ID[id].kosten[rang] ?? null;
