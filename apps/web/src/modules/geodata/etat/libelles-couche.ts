// Libellés lisibles d'une couche et de sa version : jamais l'identifiant technique (gdcou_…, gdver_…) à l'écran.
// Un nom ou un libellé absent, vide ou égal à l'identifiant est dit indisponible ; pendant la lecture, la lecture est dite.

export const NOM_INDISPONIBLE = "Nom indisponible";
export const LIBELLE_VERSION_INDISPONIBLE = "Libellé de version indisponible";
export const COUCHE_EN_LECTURE = "Lecture de la couche";

const lisible = (texte: string | null | undefined, identifiant: string) => {
  const t = texte?.trim();
  return t && t !== identifiant ? t : null;
};

/** Nom d'une couche : son titre, « Lecture de la couche » tant qu'elle n'est pas lue, sinon « Nom indisponible ». */
export function nomCouche(titre: string | null | undefined, coucheId: string, lue: boolean): string {
  return lisible(titre, coucheId) ?? (lue ? NOM_INDISPONIBLE : COUCHE_EN_LECTURE);
}

/** Libellé d'une version : son libellé, sinon « Libellé de version indisponible ». */
export function libelleVersion(libelle: string | null | undefined, versionId: string): string {
  return lisible(libelle, versionId) ?? LIBELLE_VERSION_INDISPONIBLE;
}
