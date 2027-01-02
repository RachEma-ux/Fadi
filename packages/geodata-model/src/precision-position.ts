/**
 * Précision de position d'un objet (GWS-480) : ce que la source déclare pour CET objet, jamais déduit ni calculé. La
 * précision d'une version vaut pour toute la source ; un point peut pourtant être l'emplacement exact, une adresse, ou le
 * centre d'un programme ou d'une commune. Sans déclaration, la précision est « non évaluée ». Pur, sans React ni réseau.
 */

/** Propriétés par lesquelles une source ou un fichier importé déclare la précision de chaque objet. */
export const PROPRIETE_PRECISION_POSITION = "precision_position";
/** Écart déclaré, en mètres. */
export const PROPRIETE_PRECISION_POSITION_M = "precision_position_m";

export const CLASSES_PRECISION_POSITION = ["exacte", "adresse", "programme", "commune"] as const;
export type ClassePrecisionPosition = (typeof CLASSES_PRECISION_POSITION)[number];

/** Libellés (français source, traduits par le dictionnaire de l'interface). */
export const LIBELLES_PRECISION_POSITION: Readonly<Record<ClassePrecisionPosition, string>> = {
  exacte: "Position exacte",
  adresse: "Position de l'adresse",
  programme: "Centre du programme",
  commune: "Centre de la commune",
};

export type PrecisionPosition =
  | { readonly etat: "non-evaluee" }
  | {
      readonly etat: "declaree";
      /** Classe reconnue, ou null : `texte` porte alors la déclaration telle que reçue. */
      readonly classe: ClassePrecisionPosition | null;
      readonly texte: string | null;
      readonly ecartM: number | null;
    };

/** Lit la précision déclarée d'un objet dans ses propriétés exposées ; une déclaration vide ou un écart négatif ne compte pas. */
export function lirePrecisionPosition(proprietes: Readonly<Record<string, unknown>>): PrecisionPosition {
  const lire = (cle: string): unknown => (Object.hasOwn(proprietes, cle) ? proprietes[cle] : null);
  const declaration = lire(PROPRIETE_PRECISION_POSITION);
  const texte = typeof declaration === "string" ? declaration.trim() : "";
  const classe = CLASSES_PRECISION_POSITION.find((c) => c === texte.toLowerCase()) ?? null;
  const ecart = lire(PROPRIETE_PRECISION_POSITION_M);
  const m = typeof ecart === "number" ? ecart : typeof ecart === "string" && ecart.trim() ? Number(ecart.trim().replace(",", ".")) : NaN;
  const ecartM = Number.isFinite(m) && m >= 0 ? m : null;
  if (!texte && ecartM === null) return { etat: "non-evaluee" };
  return { etat: "declaree", classe, texte: classe || !texte ? null : texte, ecartM };
}
