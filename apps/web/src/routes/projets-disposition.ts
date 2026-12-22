import type { Project } from "../lib/api";

type ProjetListe = Pick<Project, "code" | "name" | "role">;

/** Un projet sans rôle vient d'une liste restaurée d'avant le partage : il appartient au compte. */
const estPropre = (p: ProjetListe) => !p.role || p.role === "proprietaire";

/**
 * Disposition de la page Projets. Dès que le compte voit un projet, les projets passent en tête et « Nouveau projet » et
 * « Exemples » se replient dessous ; sans aucun projet, la page garde ses deux points de départ ouverts en tête. Un compte
 * qui n'a que des projets partagés ne voit pas une rubrique « Vos projets » vide, sauf s'il cherche : le titre porte alors
 * la recherche.
 */
export function dispositionProjets<P extends ProjetListe>(projets: readonly P[], recherche: string) {
  const q = recherche.trim().toLowerCase();
  const trouves = q ? projets.filter((p) => p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) : [...projets];
  return {
    projetsEnTete: projets.length > 0,
    montrerPropres: q !== "" || projets.length === 0 || projets.some(estPropre),
    trouves,
    propres: trouves.filter(estPropre),
    partages: trouves.filter((p) => !estPropre(p)),
  };
}

export type VoletProjets = "nouveau" | "exemples";

/** Volet visé par l'ancre d'un lien de l'application (`/projets#new-project-heading`, `/projets#exemples`). */
export function voletDeLAncre(ancre: string): VoletProjets | null {
  if (ancre === "#new-project-heading") return "nouveau";
  if (ancre === "#examples-heading" || ancre === "#exemples") return "exemples";
  return null;
}
