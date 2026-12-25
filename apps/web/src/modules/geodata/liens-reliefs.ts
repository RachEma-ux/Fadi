/** SRC-173 : phrases du lien entre une donnée publiée et son relief, communes à la publication et à l'onglet Source. */
import type { MotifLienFerme } from "@parcours/geodata-model";

export const PHRASES_LIEN_FERME: Readonly<Record<MotifLienFerme, string>> = {
  "lien-retire": "Le lien a été retiré.",
  "couche-retiree": "Lien fermé : cette donnée a été retirée.",
  "couche-droit": "Lien fermé : cette donnée n’est plus consultable.",
  "relief-retire": "Lien fermé : le relief a été retiré.",
  "relief-remplace": "Lien fermé : le relief a été remplacé par une version plus récente, qui n’est pas reliée.",
  "relief-indisponible": "Lien fermé : le relief n’est plus publié.",
  "relief-droit": "Lien fermé : les droits du relief n’autorisent plus sa consultation et son calcul.",
  "relief-fichier": "Lien fermé : le fichier d’altitude n’est plus celui qui a été relié.",
};
