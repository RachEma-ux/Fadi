import type { Project } from "../lib/api";

type ProjetListe = Pick<Project, "code" | "name" | "role">;

/** Un projet sans rôle vient d'une liste restaurée d'avant le partage : il appartient au compte. */
const estPropre = (p: ProjetListe) => !p.role || p.role === "proprietaire";

/**
 * Disposition de la page Projets. Dès que le compte voit un projet, les projets passent en tête et « Nouveau projet » et
 * « Exemples » se replient dessous ; sans aucun projet, la page garde ses deux points de départ ouverts en tête. Un compte
 * qui n'a que des projets partagés ne voit pas une rubrique « Vos projets » vide ; s'il cherche, les résultats partagés
 * portent eux-mêmes le titre de la recherche. Liste pas encore lue (`undefined` : chargement, hors ligne, échec) : rien ne
 * dit que le compte est sans projet, la rubrique des projets reste donc en tête, avec son état.
 */
export function dispositionProjets<P extends ProjetListe>(lus: readonly P[] | undefined, recherche: string) {
  const projets = lus ?? [];
  const q = recherche.trim().toLowerCase();
  const trouves = q ? projets.filter((p) => p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) : [...projets];
  const propres = trouves.filter(estPropre);
  const partages = trouves.filter((p) => !estPropre(p));
  return {
    projetsEnTete: lus === undefined || projets.length > 0,
    montrerPropres: q ? propres.length > 0 || partages.length === 0 : projets.length === 0 || projets.some(estPropre),
    trouves,
    propres,
    partages,
  };
}

export type VoletProjets = "nouveau" | "exemples";

/** Volet visé par l'ancre d'un lien de l'application (`/projets#new-project-heading`, `/projets#exemples`). */
export function voletDeLAncre(ancre: string): VoletProjets | null {
  if (ancre === "#new-project-heading") return "nouveau";
  if (ancre === "#examples-heading" || ancre === "#exemples") return "exemples";
  return null;
}
