/**
 * Objets les plus lourds (F06, lot 4, point 68) : classement des définitions (groupes et composants) par nombre de faces,
 * sans seuil. Une définition compte ses faces et celles des objets qu'elle contient ; ses occurrences se comptent dans
 * tout le dessin (une occurrence imbriquée compte autant de fois que son parent est posé). Rien n'est modifié.
 */
import type { GenreDefinition, Id, Modele } from "./geometrie-libre.js";

export interface ObjetLourd {
  readonly definition: Id;
  readonly nom: string;
  readonly genre: GenreDefinition;
  /** Faces d'une occurrence (objets imbriqués compris). */
  readonly faces: number;
  /** Occurrences posées dans tout le dessin. */
  readonly occurrences: number;
  /** faces × occurrences. */
  readonly total: number;
  /** Occurrences posées à la racine (celles qu'un toucher sélectionne). */
  readonly racine: readonly Id[];
}

export interface ClassementLourds {
  readonly objets: readonly ObjetLourd[];
  /** Nombre de définitions classées (posées au moins une fois). */
  readonly nombre: number;
  /** Faces dans tout le dessin, occurrences comprises. */
  readonly facesDessin: number;
}

export type OrdreLourds = "total" | "definition";

/** Classe les objets du dessin par faces (au total ou par définition) ; garde les `limite` premiers. */
export function objetsLourds(m: Modele, ordre: OrdreLourds = "total", limite = 10): ClassementLourds {
  const faces = new Map<Id, number>();
  const enCours = new Set<Id>();
  const facesDe = (def: Id): number => {
    const connu = faces.get(def);
    if (connu !== undefined) return connu;
    const d = m.definitions[def];
    if (!d || enCours.has(def)) return 0;
    enCours.add(def);
    let n = Object.keys(d.contenu.faces).length;
    for (const o of Object.values(d.contenu.occurrences)) n += facesDe(o.definition);
    enCours.delete(def);
    faces.set(def, n);
    return n;
  };
  const occurrences = new Map<Id, number>();
  const racine = new Map<Id, Id[]>();
  const poser = (def: Id, fois: number, profondeur: number) => {
    if (profondeur > 64) return;
    occurrences.set(def, (occurrences.get(def) ?? 0) + fois);
    const d = m.definitions[def];
    if (!d) return;
    for (const o of Object.values(d.contenu.occurrences)) poser(o.definition, fois, profondeur + 1);
  };
  for (const o of Object.values(m.racine.occurrences)) {
    poser(o.definition, 1, 0);
    racine.set(o.definition, [...(racine.get(o.definition) ?? []), o.id]);
  }
  const objets: ObjetLourd[] = [...occurrences].map(([def, n]) => {
    const d = m.definitions[def];
    const f = facesDe(def);
    return { definition: def, nom: d?.nom ?? def, genre: d?.genre ?? "groupe", faces: f, occurrences: n, total: f * n, racine: racine.get(def) ?? [] };
  });
  const cle = (o: ObjetLourd) => (ordre === "total" ? o.total : o.faces);
  objets.sort((a, b) => cle(b) - cle(a) || b.total - a.total || a.nom.localeCompare(b.nom) || a.definition.localeCompare(b.definition));
  let facesDessin = Object.keys(m.racine.faces).length;
  for (const o of Object.values(m.racine.occurrences)) facesDessin += facesDe(o.definition);
  return { objets: objets.filter((o) => o.faces > 0).slice(0, limite), nombre: objets.filter((o) => o.faces > 0).length, facesDessin };
}
