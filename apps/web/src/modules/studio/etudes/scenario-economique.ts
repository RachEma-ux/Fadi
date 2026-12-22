/** S02 : calculs d'un scénario saisi, sans donnée, taux ni devise par défaut. */
export type PeriodeScenario = "mois" | "annee";
export interface HypothesesScenario {
  readonly devise: string;
  readonly periode: PeriodeScenario | null;
  readonly tauxPourcent: number | null;
  readonly flux: readonly (number | null)[];
}

export function nombreHypothese(texte: string): number | null {
  const propre = texte.trim().replace(",", ".");
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(propre)) return null;
  const n = Number(propre);
  return Number.isFinite(n) ? n : null;
}

/** Horner : un seul calcul selon l'ordre exact des périodes, sans compensation ni annualisation implicites. */
function valeurActualisee(flux: readonly number[], taux: number): number | null {
  if (!Number.isFinite(taux) || taux <= -1) return null;
  let total = 0;
  for (let i = flux.length - 1; i >= 0; i--) total = total / (1 + taux) + flux[i]!;
  return Number.isFinite(total) ? total : null;
}

function triUnique(flux: readonly number[]): number | null {
  const signes = flux.filter((v) => v !== 0).map(Math.sign);
  if (signes.slice(1).filter((s, i) => s !== signes[i]).length !== 1) return null;
  // Les bornes définissent la plage calculable, et non un taux recommandé ou une hypothèse.
  let bas = -0.999999;
  let haut = 10000;
  const echelle = Math.max(...flux.map(Math.abs));
  // Pour le signe seul, les zéros terminaux ajoutent un facteur qui peut s'arrondir à zéro.
  let dernierePeriodeNonNulle = flux.length - 1;
  while (flux[dernierePeriodeNonNulle] === 0) dernierePeriodeNonNulle--;
  const normalises = flux.slice(0, dernierePeriodeNonNulle + 1).map((v) => v / echelle);
  const signeVan = (taux: number): number => {
    let v = 0;
    const facteur = 1 + taux;
    // Sous zéro, multiplier la VAN par (1+taux)^N préserve son signe sans gonfler les valeurs.
    if (taux < 0) for (const f of normalises) v = v * facteur + f;
    else for (let i = normalises.length - 1; i >= 0; i--) v = v / facteur + normalises[i]!;
    return Math.sign(v);
  };
  const vb = signeVan(bas), vh = signeVan(haut);
  if (vb === 0) return bas;
  if (vh === 0) return haut;
  if (Math.sign(vb) === Math.sign(vh)) return null;
  for (let i = 0; i < 96; i++) {
    const m = (bas + haut) / 2;
    const v = signeVan(m);
    if (v === 0 || haut - bas < 1e-12) return m;
    if (Math.sign(v) === Math.sign(vb)) bas = m;
    else haut = m;
  }
  return null;
}

/**
 * `limite` : nombre maximal de périodes. 61 pour la saisie de session (S02, S03) ; les flux enregistrés de
 * l'étude (ECO-L07) vont jusqu'à l'horizon de Cadrer, 1 201 périodes au plus.
 */
export function evaluerScenario(h: HypothesesScenario, limite = 61): { van: number | null; triPourcent: number | null } {
  const vide = { van: null, triPourcent: null };
  if (!/^[A-Z]{3}$/.test(h.devise) || !h.periode || h.flux.length < 2 || h.flux.length > limite ||
      !h.flux.every((v): v is number => v !== null && Number.isFinite(v))) return vide;
  const tri = triUnique(h.flux);
  return { van: h.tauxPourcent === null ? null : valeurActualisee(h.flux, h.tauxPourcent / 100),
    triPourcent: tri === null ? null : tri * 100 };
}
