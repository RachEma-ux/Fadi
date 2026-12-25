import type { Id, Modele } from "./geometrie-libre.js";

export type TypeObjet = "groupe" | "composant" | "face" | "arete" | "courbe" | "sommet" | "balise";
/** Ce qui permet de nommer un élément de la racine, ou une balise, sans montrer son identifiant. `rang` suit l'ordre de création. */
export interface DesignationObjet { readonly type: TypeObjet; readonly nom: string | null; readonly rang: number }

const ordre = (id: Id) => Number(id.replace(/^\D+/, "")) || 0;

/** Désignations des éléments de la racine de `m` ; un identifiant inconnu rend `null`. Les rangs sont calculés au besoin. */
export function designerObjets(m: Modele): (id: Id) => DesignationObjet | null {
  const rangs = new Map<string, ReadonlyMap<Id, number>>();
  const rang = (cle: string, table: Readonly<Record<Id, unknown>>, id: Id, garder: (id: Id) => boolean = () => true) => {
    let connus = rangs.get(cle);
    if (!connus) {
      const ids = Object.keys(table).filter(garder).sort((a, b) => ordre(a) - ordre(b) || (a < b ? -1 : 1));
      rangs.set(cle, (connus = new Map(ids.map((x, i) => [x, i + 1]))));
    }
    return connus.get(id) ?? 1;
  };
  const { occurrences, faces, aretes, courbes, sommets } = m.racine;
  const genre = (id: Id) => (m.definitions[occurrences[id]?.definition ?? ""]?.genre === "composant" ? "composant" : "groupe");
  return (id) => {
    if (Object.hasOwn(occurrences, id)) {
      const o = occurrences[id]!, type = genre(id);
      return { type, nom: o.nom?.trim() || m.definitions[o.definition]?.nom?.trim() || null, rang: rang(type, occurrences, id, (x) => genre(x) === type) };
    }
    if (Object.hasOwn(faces, id)) return { type: "face", nom: null, rang: rang("face", faces, id) };
    if (Object.hasOwn(aretes, id)) return { type: "arete", nom: null, rang: rang("arete", aretes, id) };
    if (Object.hasOwn(courbes, id)) return { type: "courbe", nom: null, rang: rang("courbe", courbes, id) };
    if (Object.hasOwn(sommets, id)) return { type: "sommet", nom: null, rang: rang("sommet", sommets, id) };
    const balises = m.annotations?.balises;
    if (balises && Object.hasOwn(balises, id)) return { type: "balise", nom: balises[id]!.nom.trim() || null, rang: rang("balise", balises, id) };
    return null;
  };
}
