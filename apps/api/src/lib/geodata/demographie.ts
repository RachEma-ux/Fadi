/** Données lues mais contradictoires : le jeu n'est pas publié, avec ce motif. Distinct d'une panne de lecture. */
export class DonneesIncoherentes extends Error {}

/** G23. Une série de population légale par niveau, même recensement et même territoire.
 * Les villes et les arrondissements ne s'ajoutent pas aux communes.
 * Les codes restent des chaînes, y compris leurs zéros initiaux. */
export interface SerieRecensement {
  readonly periode: string;
  readonly versionId: string;
  readonly lignes: readonly { code: string; population: number | null }[];
}

function total(serie: SerieRecensement) {
  const codes = new Set<string>();
  let somme = 0;
  let absences = 0;
  for (const { code, population } of serie.lignes) {
    if (!code.trim() || code !== code.trim() || codes.has(code)) throw new DonneesIncoherentes("Code territorial absent, ambigu ou dupliqué");
    codes.add(code);
    if (population === null) {
      absences++;
      continue;
    }
    if (!Number.isSafeInteger(population) || population < 0 || !Number.isSafeInteger(somme + population))
      throw new DonneesIncoherentes("Effectif de population invalide");
    somme += population;
  }
  return { versionId: serie.versionId, unites: codes.size, absences, effectif: absences || !codes.size ? null : somme };
}

export function rapprocherPopulationLegale(series: Record<"royaume" | "regions" | "provinces" | "communes", SerieRecensement>) {
  const periode = series.royaume.periode;
  if (!/^RGPH \d{4}$/.test(periode) || Object.values(series).some(s => s.periode !== periode || !s.versionId.trim()))
    throw new DonneesIncoherentes("Recensement non comparable ou version absente");
  if (series.royaume.lignes.length !== 1) throw new DonneesIncoherentes("Une seule référence nationale est attendue");
  const royaume = total(series.royaume);
  const regions = total(series.regions);
  const provinces = total(series.provinces);
  const communes = total(series.communes);
  const n = royaume.effectif;
  const concordance = n === null || regions.effectif === null || provinces.effectif === null
    ? null : n === regions.effectif && n === provinces.effectif;
  const ecartCommunes = concordance && n !== null && communes.effectif !== null ? n - communes.effectif : null;
  // L'écart reste un diagnostic. Il n'est distribué à aucune commune sans contour.
  const couvertureCommunes = ecartCommunes !== null && ecartCommunes >= 0 && n !== null && n > 0
    ? communes.effectif! / n : null;
  return { periode, royaume, regions, provinces, communes, concordance, ecartCommunes, couvertureCommunes };
}

/** Les cellules WorldPop sont des estimations rééchantillonnées. Leur somme
 * n'est pas une population légale et ne sert jamais de base à une évolution RGPH. */
export function bilanCellules(valeurs: Float32Array, nodata: number | null) {
  let sansDonnee = 0;
  let zeros = 0;
  let minimum = Infinity;
  let maximum = -Infinity;
  for (const x of valeurs) {
    if (!Number.isFinite(x) || x === nodata) { sansDonnee++; continue; }
    if (x < 0) throw new DonneesIncoherentes("Population estimée négative hors masque");
    if (x === 0) zeros++;
    minimum = Math.min(minimum, x);
    maximum = Math.max(maximum, x);
  }
  const valides = valeurs.length - sansDonnee;
  return { valides, sansDonnee, zeros, minimum: valides ? minimum : null, maximum: valides ? maximum : null };
}
