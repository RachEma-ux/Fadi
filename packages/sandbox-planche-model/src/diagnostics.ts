/**
 * Codes de diagnostic stables de la famille d'extrusion (lot L19, cahier V1 EX-ERR-01). Les fonctions de géométrie
 * lèvent une `ErreurPlanche` : une `RangeError` qui garde son message français détaillé (source de l'interface,
 * traduit par le dictionnaire) et porte un code stable que l'interface relie à un libellé et à un recours traduits.
 * Aucune trace de pile n'est montrée à l'utilisateur ; un journal de développement peut citer le code et des comptes,
 * jamais le texte ni les coordonnées du projet.
 */

export const CODES_DIAGNOSTIC = [
  "EX_SOURCE_INVALID",
  "EX_CONTEXT_MISMATCH",
  "EX_CONTEXT_TRANSFORM_UNSUPPORTED",
  "EX_DISTANCE_INVALID",
  "EX_PROFILE_INVALID",
  "EX_PATH_DISCONNECTED",
  "EX_PATH_BRANCH",
  "EX_JOIN_INVALID",
  "EX_SELF_INTERSECTION",
  "EX_AXIS_INVALID",
  "EX_LINK_UNAVAILABLE",
  "EX_PREVIEW_STALE",
  "EX_TEXT_GLYPHS",
  "EX_COMPLEXITY_LIMIT",
] as const;

export type CodeDiagnostic = (typeof CODES_DIAGNOSTIC)[number];

/** Erreur de domaine codée : `instanceof RangeError` reste vrai (les appelants existants n'ont rien à changer). */
export class ErreurPlanche extends RangeError {
  readonly code: CodeDiagnostic;
  constructor(code: CodeDiagnostic, message: string) {
    super(message);
    this.name = "ErreurPlanche";
    this.code = code;
  }
}

export const erreurPlanche = (code: CodeDiagnostic, message: string): ErreurPlanche => new ErreurPlanche(code, message);

/** Code d'une erreur levée (ou `null` : erreur non codée, à traiter comme un message brut). */
export function codeDe(err: unknown): CodeDiagnostic | null {
  return err instanceof ErreurPlanche ? err.code : null;
}

/**
 * Plafond de complexité (EX-PERF-02) : nombre de triangles nouvellement produits par une opération ; au-delà,
 * l'opération est refusée sans tronquer la géométrie. Le cahier propose 200 000, « à régler sur mesures ». Les mesures
 * du lot L19 (`docs/planche/mesures/l19-extrusion.md`) montrent un coût quasi quadratique de l'insertion :
 * ≈ 1 s pour 1 150 triangles, 3,3 s pour 1 900, 20 s pour 4 600 et ≈ 100 s pour 10 000 (Xeon 2,8 GHz, Node 22). Le
 * plafond initial est donc fixé à 2 000 triangles (≈ 3 à 4 s au pire sur la machine de référence) jusqu'à
 * l'optimisation du balayage ; il reste réglable par opération (`plafondTriangles`).
 */
export const PLAFOND_TRIANGLES = 2_000;

const nombre = (x: number): string => Math.round(x).toLocaleString("fr-FR").replace(/\s/g, "\u202f");

export const messagePlafond = (estimes: number, plafond: number): string =>
  `Trop complexe : environ ${nombre(estimes)} triangles, ${nombre(plafond)} au plus. Réduisez le profil, le chemin ou la segmentation.`;

/** Refus avant génération si l'estimation dépasse le plafond (`plafond` réglable, défaut `PLAFOND_TRIANGLES`). */
export function exigerComplexite(estimes: number, plafond: number = PLAFOND_TRIANGLES): void {
  if (!Number.isFinite(estimes) || estimes > plafond) throw erreurPlanche("EX_COMPLEXITY_LIMIT", messagePlafond(estimes, plafond));
}
