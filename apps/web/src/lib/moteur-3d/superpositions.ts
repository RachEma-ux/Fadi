/**
 * Superpositions d'analyse (A11) : ce qu'une analyse doit fournir pour colorer la scène, et ce que la scène montre en
 * retour (plage, classes, unité, provenance, points sans valeur). Pur, sans React ni module : l'hôte calcule l'analyse,
 * écrit les textes et dessine les points. Une valeur absente n'est jamais zéro ; une couleur n'est jamais une preuve de
 * conformité.
 */
interface Vecteur {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Révision du dessin et des réglages : identifiant enregistré, ou jeton comparé par identité. */
type RevisionSuperposition = string | object;

export interface PointAnalyse {
  readonly position: Vecteur;
  readonly normale: Vecteur;
  /** Aire représentée (m²). */
  readonly aire: number;
  /** `null` : point sans valeur, hors de la plage et des classes. */
  readonly valeur: number | null;
}

export interface EntreeSuperposition {
  /** Révision pour laquelle l'analyse a été calculée. */
  readonly revision: RevisionSuperposition;
  readonly titre: string;
  readonly unite: string;
  readonly source: string;
  /** Ce que l'analyse ne prend pas en compte, dans les mots de l'hôte. */
  readonly horsCalcul: readonly string[];
  /** Une couleur par classe, de la plus basse à la plus haute. */
  readonly palette: readonly string[];
  /** Plage commune à plusieurs cartes (avant et après, par exemple) ; sans elle, celle des points. */
  readonly plage?: { readonly min: number; readonly max: number };
  /** Valeur réelle montrée hors des classes, dans les mots de l'hôte (« sans ombre ajoutée »). */
  readonly aPart?: { readonly valeur: number; readonly texte: string; readonly couleur: string };
  readonly points: readonly PointAnalyse[];
}

export interface ClasseSuperposition {
  readonly de: number;
  readonly a: number;
  readonly couleur: string;
}

/** Carré à poser sur sa face, à la couleur de sa classe. */
interface PointColore {
  readonly position: Vecteur;
  readonly normale: Vecteur;
  readonly cote: number;
  readonly couleur: string;
}

export interface Superposition extends Pick<EntreeSuperposition, "titre" | "unite" | "source" | "horsCalcul"> {
  readonly min: number;
  readonly max: number;
  /** Classes d'égale étendue, de la plus basse à la plus haute ; aucune si tous les points évalués sont à part. */
  readonly classes: readonly ClasseSuperposition[];
  readonly aPart: { readonly texte: string; readonly couleur: string } | null;
  readonly pointsSansValeur: number;
  readonly points: readonly PointColore[];
}

type MotifSuperposition = "resultat-absent" | "revision-perimee" | "unite-absente" | "source-absente" | "resultat-illisible" | "sans-valeur";

export type LectureSuperposition =
  | { readonly etat: "non-evalue"; readonly valeur: null; readonly motif: MotifSuperposition }
  | { readonly etat: "evalue"; readonly valeur: Superposition };

/** Gris des points sans valeur : le même que la valeur absente des cartes GeoData. */
export const COULEUR_SANS_VALEUR = "#9e9e9e";

const refus = (motif: MotifSuperposition): LectureSuperposition => ({ etat: "non-evalue", valeur: null, motif });
const fini = ({ x, y, z }: Vecteur): boolean => Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);

/** Couleur de la classe d'une valeur de la plage (borne haute comprise dans la dernière classe). */
export function couleurSuperposition({ min, classes }: Pick<Superposition, "min" | "classes">, valeur: number): string {
  const pas = classes[0]!.a - classes[0]!.de;
  const rang = Math.floor((valeur - min) / pas + 1e-9);
  return classes[Math.max(0, Math.min(classes.length - 1, rang))]!.couleur;
}

/** Superposition à montrer pour la révision affichée, ou le motif qui l'empêche. */
export function composerSuperposition(entree: EntreeSuperposition | null, revisionAffichee: RevisionSuperposition): LectureSuperposition {
  if (!entree) return refus("resultat-absent");
  if (entree.revision !== revisionAffichee) return refus("revision-perimee");
  if (!entree.unite.trim()) return refus("unite-absente");
  if (!entree.source.trim()) return refus("source-absente");
  if (entree.palette.length === 0) return refus("resultat-illisible");

  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let pointsSansValeur = 0;
  let pointsAPart = 0;
  const { plage, aPart } = entree;
  for (const { position, normale, aire, valeur } of entree.points) {
    if (!fini(position) || !fini(normale) || !(aire > 0 && Number.isFinite(aire))) return refus("resultat-illisible");
    if (valeur === null) {
      pointsSansValeur++;
      continue;
    }
    if (!Number.isFinite(valeur)) return refus("resultat-illisible");
    if (valeur === aPart?.valeur) {
      pointsAPart++;
      continue;
    }
    if (plage && !(valeur >= plage.min && valeur <= plage.max)) return refus("resultat-illisible");
    min = Math.min(min, valeur);
    max = Math.max(max, valeur);
  }
  if (min > max && pointsAPart === 0) return refus("sans-valeur");
  const classer = min <= max;
  if (!classer) min = max = aPart!.valeur;
  else if (plage) ({ min, max } = plage);

  // Une seule valeur : des classes d'étendue 1, la valeur au bas de la première.
  const pas = (max - min) / entree.palette.length || 1;
  const classes = classer ? entree.palette.map((couleur, i) => ({ de: min + i * pas, a: min + (i + 1) * pas, couleur })) : [];
  const { titre, unite, source, horsCalcul } = entree;
  return {
    etat: "evalue",
    valeur: {
      titre, unite, source, horsCalcul, min, max, classes, pointsSansValeur,
      aPart: aPart && pointsAPart > 0 ? { texte: aPart.texte, couleur: aPart.couleur } : null,
      points: entree.points.map(({ position, normale, aire, valeur }) => ({
        position, normale, cote: Math.sqrt(aire),
        couleur: valeur === null ? COULEUR_SANS_VALEUR : valeur === aPart?.valeur ? aPart.couleur : couleurSuperposition({ min, classes }, valeur),
      })),
    },
  };
}
