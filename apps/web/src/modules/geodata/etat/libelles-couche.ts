// Libellés lisibles d'une couche et de sa version : jamais l'identifiant technique (gdcou_…, gdver_…) à l'écran.
// Un nom ou un libellé absent, vide ou égal à l'identifiant est dit indisponible ; pendant la lecture, la lecture est dite.

export const NOM_INDISPONIBLE = "Nom indisponible";
export const LIBELLE_VERSION_INDISPONIBLE = "Libellé de version indisponible";
export const COUCHE_EN_LECTURE = "Lecture de la couche";

const lisible = (texte: string | null | undefined, identifiant: string) => {
  const t = texte?.trim();
  return t && t !== identifiant ? t : null;
};

export const COUCHE_MASQUEE = "Couche masquée";

/**
 * Nom d'une couche : son titre, « Lecture de la couche » tant qu'elle n'est pas lue, sinon « Nom indisponible ». Une
 * couche masquée n'est pas relue : sans nom déjà lu, elle est dite « Couche masquée » (`masquee`), jamais indisponible.
 */
export function nomCouche(titre: string | null | undefined, coucheId: string, lue: boolean, masquee = false): string {
  return lisible(titre, coucheId) ?? (masquee ? COUCHE_MASQUEE : lue ? NOM_INDISPONIBLE : COUCHE_EN_LECTURE);
}

/** Libellé d'une version : son libellé, sinon « Libellé de version indisponible ». */
export function libelleVersion(libelle: string | null | undefined, versionId: string): string {
  return lisible(libelle, versionId) ?? LIBELLE_VERSION_INDISPONIBLE;
}

/**
 * Résumé d'une ligne de la section pliée « Source et version » : année et nom court de la source (producteur, sinon titre),
 * année lue dans le libellé de version ou le titre ; sans année lisible, le nom seul (aucune année inventée).
 */
export function resumeSource(producteur: string | null | undefined, titre: string | null | undefined, libelle: string | null | undefined): string {
  const nom = producteur?.trim() || titre?.trim() || NOM_INDISPONIBLE;
  const annee = `${libelle ?? ""} ${titre ?? ""}`.match(/\b(19|20)\d{2}\b/)?.[0];
  // Année d'abord : un nom long est tronqué à 390 px, l'année reste lisible.
  return annee ? `${annee} · ${nom}` : nom;
}
