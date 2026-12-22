/** Groupes de la liste d'architecture : un par nature présente, dans l'ordre de lecture d'un plan. Module pur. */
import type { StudioArchitectureItem, StudioDocument } from "@parcours/atelier-model";
import { NOMBRES } from "../../../../lib/i18n";
import type { IconName } from "../../../../components/Icon";

type Nature = StudioArchitectureItem["type"];
export interface GroupeArchitecture { nature: Nature; titre: string; un: string; plusieurs: string; icone: IconName; objets: StudioArchitectureItem[] }

/** `ladder` est une échelle d'accès (montants et échelons), jamais un escalier : les escaliers sont des ouvrages. */
const NATURES: readonly Omit<GroupeArchitecture, "objets">[] = [
  { nature: "wall", titre: "Murs", un: "mur", plusieurs: "murs", icone: "studio-wall" },
  { nature: "opening", titre: "Ouvertures", un: "ouverture", plusieurs: "ouvertures", icone: "studio-opening" },
  { nature: "ladder", titre: "Échelles d’accès", un: "échelle d’accès", plusieurs: "échelles d’accès", icone: "studio-ladder" },
  { nature: "column", titre: "Poteaux", un: "poteau", plusieurs: "poteaux", icone: "studio-structure" },
  { nature: "beam", titre: "Poutres", un: "poutre", plusieurs: "poutres", icone: "studio-structure" },
  { nature: "slab", titre: "Dalles", un: "dalle", plusieurs: "dalles", icone: "studio-structure" },
];

export function groupesArchitecture(doc: Pick<StudioDocument, "architecture">): GroupeArchitecture[] {
  const tous = doc.architecture ?? [];
  return NATURES.flatMap((n) => { const objets = tous.filter((x) => x.type === n.nature); return objets.length ? [{ ...n, objets }] : []; });
}

/** « 320 murs » : le décompte d'un groupe, tel que le résumé de la section l'écrit. */
export const decompteGroupe = (g: GroupeArchitecture): string =>
  `${g.objets.length.toLocaleString(NOMBRES)} ${g.objets.length > 1 ? g.plusieurs : g.un}`;
