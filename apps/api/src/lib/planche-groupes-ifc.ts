/**
 * Groupes d'import IFC de la Planche, lus objet par objet pour Studio. Un import complet range tout le fichier dans un
 * seul groupe (fichier, étage, classe) : Studio lit les objets qu'il contient, chacun avec son nom et sa classe, sans que
 * la personne ait à dégrouper et sans que la Planche change.
 *
 * Seul un groupe de **rangement** s'ouvre : visible, sans surface ni trait à lui, sans donnée IFC, et qui contient au
 * moins un objet venu d'un fichier IFC. Un groupe qui porte sa propre géométrie reste un seul objet (`sansSite` l'écarte).
 * L'objet garde sa place, et hérite de ce que ses groupes posent : matière, balise, niveau. Rien n'en est déduit : un nom
 * d'étage lu sans sa cote ne devient pas un niveau, il est compté. Pur.
 */
import { composer, donneesIfcDe, CLE_DONNEES_IFC, type Id, type Modele, type Occurrence } from "@parcours/sandbox-planche-model";

export interface PlancheDegroupee {
  modele: Modele;
  /** Objet d'origine de chaque objet sorti d'un groupe : sa preuve et sa fiche se lisent sous son identifiant. */
  origines: ReadonlyMap<Id, Occurrence>;
  /** Groupes de la racine ouverts. */
  groupes: number;
  /** Noms d'étages lus dans l'IFC pour des objets que la Planche ne rattache à aucun niveau. */
  etages: number;
}

/** Au-delà, un groupe reste fermé (garde de récursion, jamais atteinte par un import : fichier, étage, classe). */
const PROFONDEUR_MAX = 16;

export function degrouperImportsIfc(m: Modele): PlancheDegroupee {
  const trace = (o: Occurrence): boolean => !!o.ifc || !!o.donnees?.[CLE_DONNEES_IFC] || !!m.definitions[o.definition]?.donnees?.[CLE_DONNEES_IFC];
  const contient = new Map<Id, boolean>();
  const contientIfc = (definition: Id): boolean => {
    const deja = contient.get(definition);
    if (deja !== undefined) return deja;
    contient.set(definition, false);
    const r = Object.values(m.definitions[definition]?.contenu.occurrences ?? {}).some((o) => trace(o) || contientIfc(o.definition));
    contient.set(definition, r);
    return r;
  };
  const rangement = (o: Occurrence, profondeur: number): boolean => {
    const c = m.definitions[o.definition]?.contenu;
    return !!c && profondeur < PROFONDEUR_MAX && !o.masquee && !trace(o) && !Object.keys(c.faces).length && !Object.keys(c.aretes).length && contientIfc(o.definition);
  };
  const occurrences: Record<Id, Occurrence> = {}, origines = new Map<Id, Occurrence>(), etages = new Set<string>();
  // L'identifiant est le chemin de l'objet : deux poses du même groupe ne se confondent pas, et il est le même demain.
  const ouvrir = (groupe: Occurrence, profondeur: number): void => {
    for (const o of Object.values(m.definitions[groupe.definition]!.contenu.occurrences)) {
      const pose: Occurrence = {
        ...o, id: `${groupe.id}.${o.id}`, transformation: composer(groupe.transformation, o.transformation),
        ...(o.materiau ?? groupe.materiau ? { materiau: o.materiau ?? groupe.materiau } : {}),
        ...(o.balise ?? groupe.balise ? { balise: o.balise ?? groupe.balise } : {}),
        ...(o.niveau ?? groupe.niveau ? { niveau: o.niveau ?? groupe.niveau } : {}),
      } as Occurrence;
      if (rangement(pose, profondeur)) { ouvrir(pose, profondeur + 1); continue; }
      occurrences[pose.id] = pose;
      origines.set(pose.id, o);
      const etage = donneesIfcDe(m, o)?.etage;
      if (etage && !pose.niveau) etages.add(etage);
    }
  };
  let groupes = 0;
  for (const o of Object.values(m.racine.occurrences)) {
    if (rangement(o, 0)) { groupes++; ouvrir(o, 1); } else occurrences[o.id] = o;
  }
  return { modele: groupes ? { ...m, racine: { ...m.racine, occurrences } } : m, origines, groupes, etages: etages.size };
}
