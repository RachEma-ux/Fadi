/** Groupes de la liste d'architecture : un par nature présente, dans l'ordre de lecture d'un plan, puis les ouvrages. Module pur. */
import type { StudioArchitectureItem, StudioDocument } from "@parcours/atelier-model";
import { NOMBRES } from "../../../../lib/i18n";
import type { IconName } from "../../../../components/Icon";

type Nature = StudioArchitectureItem["type"] | "ouvrage";
export interface GroupeArchitecture { nature: Nature; titre: string; un: string; plusieurs: string; icone: IconName; objets: readonly { id: string; type: Nature }[] }

/** `ladder` est une échelle d'accès (montants et échelons), jamais un escalier : les escaliers sont des ouvrages. */
const NATURES: readonly Omit<GroupeArchitecture, "objets">[] = [
  { nature: "wall", titre: "Murs", un: "mur", plusieurs: "murs", icone: "studio-wall" },
  { nature: "opening", titre: "Ouvertures", un: "ouverture", plusieurs: "ouvertures", icone: "studio-opening" },
  { nature: "ladder", titre: "Échelles d’accès", un: "échelle d’accès", plusieurs: "échelles d’accès", icone: "studio-ladder" },
  { nature: "column", titre: "Poteaux", un: "poteau", plusieurs: "poteaux", icone: "studio-structure" },
  { nature: "beam", titre: "Poutres", un: "poutre", plusieurs: "poutres", icone: "studio-structure" },
  { nature: "slab", titre: "Dalles", un: "dalle", plusieurs: "dalles", icone: "studio-structure" },
  { nature: "ouvrage", titre: "Ouvrages", un: "ouvrage", plusieurs: "ouvrages", icone: "studio-view-3d" },
];

export function groupesArchitecture(doc: Pick<StudioDocument, "architecture" | "subdivisions">): GroupeArchitecture[] {
  const tous = [...(doc.architecture ?? []), ...(doc.subdivisions ?? []).filter((s) => s.ouvrage).map((s) => ({ id: s.id, type: "ouvrage" as const }))];
  return NATURES.flatMap((n) => { const objets = tous.filter((x) => x.type === n.nature); return objets.length ? [{ ...n, objets }] : []; });
}

/** « 320 murs » : le décompte d'un groupe, tel que le résumé de la section l'écrit. */
export const decompteGroupe = (g: GroupeArchitecture): string =>
  `${g.objets.length.toLocaleString(NOMBRES)} ${g.objets.length > 1 ? g.plusieurs : g.un}`;
