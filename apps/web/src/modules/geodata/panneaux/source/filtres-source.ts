export const AXES_SOURCE = ["familles", "natures", "fournisseurs"] as const;
export type AxeSource = typeof AXES_SOURCE[number];
export type FiltresAxesSource = Record<AxeSource, readonly string[]>;
export const FILTRES_AXES_VIDES: FiltresAxesSource = { familles: [], natures: [], fournisseurs: [] };
export const normaliserRechercheSource = (texte: string): string =>
  texte.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function basculerFiltreSource(filtres: FiltresAxesSource, axe: AxeSource, code: string): FiltresAxesSource {
  const actifs = filtres[axe];
  return { ...filtres, [axe]: actifs.includes(code) ? actifs.filter((actif) => actif !== code) : [...actifs, code].sort() };
}

export function effacerAxeSource(filtres: FiltresAxesSource, axe: AxeSource): FiltresAxesSource {
  return filtres[axe].length ? { ...filtres, [axe]: [] } : filtres;
}

/** Pour une sélection par nature, les rangs sont ceux de la réponse documentaire, pas de la preuve. */
export function rangNatureSelectionnee(natures: readonly { code: string | null; rang: number }[], codes: readonly string[]): number {
  return natures.reduce((rang, nature) =>
    codes.includes(nature.code ?? "inconnue") ? Math.min(rang, nature.rang) : rang, Number.MAX_SAFE_INTEGER);
}
