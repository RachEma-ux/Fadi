/** Les six sections du volet Études : pliées à l'ouverture, ouvertes par un lien (`?etudes=<section>`) ou par le travail en cours. */
export const SECTIONS_ETUDES = ["outil", "tampon", "coordonnees", "zones", "couche", "analyses"] as const;
export type SectionEtudes = (typeof SECTIONS_ETUDES)[number];

/** Section demandée par l'adresse de la page, sinon null. */
export function sectionDeAdresse(recherche: string): SectionEtudes | null {
  const v = new URLSearchParams(recherche).get("etudes");
  return SECTIONS_ETUDES.find((s) => s === v) ?? null;
}
