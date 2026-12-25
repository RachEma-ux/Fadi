/**
 * Trait et hachures d'une couche vectorielle (GEO-048) et style enregistré (GEO-050), logique pure. Chaque réglage est
 * indépendant du remplissage ; un réglage absent garde le dessin d'origine et n'est pas écrit. Fadi ne fournit aucun style.
 */
const COULEUR = /^#[0-9a-fA-F]{6}$/;
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

export const MOTIFS_HACHURES = ["obliques", "croisees", "points"] as const;
export type MotifHachures = (typeof MOTIFS_HACHURES)[number];
/** Épaisseur du trait à l'écran, en pixels ; 0 : aucun trait. */
export const EPAISSEUR_TRAIT_MAX = 8;
/** Couleur des hachures quand la couche garde son trait d'origine (encre du contour déjà employée). */
export const COULEUR_HACHURES = "#29434a";

export interface DessinCouche {
  /** Couleur du trait et des hachures ; absente : trait d'origine. */
  readonly trait?: string;
  readonly epaisseur?: number;
  readonly hachures?: MotifHachures;
}

/** Dessin relu ; `undefined` s'il n'y a aucun réglage, `null` s'il est mal formé. */
export function lireDessin(x: unknown): DessinCouche | undefined | null {
  if (x === undefined) return undefined;
  if (!objet(x)) return null;
  const { trait, epaisseur, hachures } = x;
  if (trait !== undefined && (typeof trait !== "string" || !COULEUR.test(trait))) return null;
  if (epaisseur !== undefined && (!nombre(epaisseur) || epaisseur < 0 || epaisseur > EPAISSEUR_TRAIT_MAX)) return null;
  if (hachures !== undefined && !MOTIFS_HACHURES.includes(hachures as MotifHachures)) return null;
  const d: DessinCouche = {
    ...(trait !== undefined ? { trait: trait as string } : {}),
    ...(epaisseur !== undefined ? { epaisseur: epaisseur as number } : {}),
    ...(hachures !== undefined ? { hachures: hachures as MotifHachures } : {}),
  };
  return Object.keys(d).length ? d : undefined;
}

/** Style gardé par un compte : l'apparence seule, jamais une couche, une version, un filtre ni une valeur. */
export interface StyleEnregistre {
  readonly schemaVersion: 1;
  readonly couleur: string;
  /** 0 à 1. */
  readonly opacite: number;
  readonly dessin?: DessinCouche;
}

/** Style reçu, reconstruit champ par champ (un champ inconnu n'est jamais gardé) ; `null` s'il est mal formé. */
export function lireStyleEnregistre(x: unknown): StyleEnregistre | null {
  if (!objet(x) || x["schemaVersion"] !== 1) return null;
  const { couleur, opacite } = x;
  if (typeof couleur !== "string" || !COULEUR.test(couleur) || !nombre(opacite) || opacite < 0 || opacite > 1) return null;
  const dessin = lireDessin(x["dessin"]);
  return dessin === null ? null : { schemaVersion: 1, couleur, opacite, ...(dessin ? { dessin } : {}) };
}
