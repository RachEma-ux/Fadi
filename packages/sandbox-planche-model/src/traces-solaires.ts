/**
 * Ombres capturées et diagramme solaire d'un dessin : une seule règle, pour tous ceux qui les lisent. L'un de ces signes
 * suffit : la balise, le nom du groupe, sa description, ou la couleur de la balise avec la forme que Fadi pose, un groupe
 * simple tracé dans un seul plan (ombre) ou sans aucune face (diagramme).
 */
import { COULEUR_BALISE_ETUDE_SOLAIRE, NOM_BALISE_ETUDE_SOLAIRE, NOM_GROUPE_DIAGRAMME } from "./etude-solaire.js";
import type { Contexte, Definition, Modele, Occurrence } from "./geometrie-libre.js";
import { COULEUR_BALISE_OMBRES, NOM_BALISE_OMBRES } from "./ombres-capturees.js";
import { NOM_BALISE_SOLAIRE } from "./panneaux-solaires.js";

/** Ce qu'écrit `nomOmbre`, même entouré d'un autre texte. */
const NOM_OMBRE = /Ombre \d{2}\.\d{2} \d{2} h \d{2}/;
/** Début de `descriptionOmbre`. */
export const DESCRIPTION_OMBRE = /Ombre portée le \d{2}\.\d{2}\.\d{4}/;
const contient = (motif: RegExp, ...textes: readonly unknown[]): boolean => textes.some((t) => typeof t === "string" && motif.test(t));
const nomDiagramme = (...textes: readonly unknown[]): boolean => textes.some((t) => typeof t === "string" && t.includes(NOM_GROUPE_DIAGRAMME));

/** Nom donné par Fadi à une ombre capturée ou à un diagramme solaire. */
export const estNomTraceSolaire = (...textes: readonly unknown[]): boolean => contient(NOM_OMBRE, ...textes) || nomDiagramme(...textes);

/** Écart d'un sommet au plan de la première face, en mètres, au-delà duquel un groupe a du volume. */
const PLAT = 1e-3;
function dansUnPlan(c: Contexte): boolean {
  const [f] = Object.values(c.faces), origine = f && c.sommets[f.exterieur[0]!]?.position;
  if (!f || !origine) return false;
  const n = f.normale;
  return Object.values(c.sommets).every(({ position: p }) => Math.abs((p.x - origine.x) * n.x + (p.y - origine.y) * n.y + (p.z - origine.z) * n.z) <= PLAT);
}

export interface TracesSolaires { readonly ombre: (o: Occurrence) => boolean; readonly diagramme: (o: Occurrence) => boolean }
export function tracesSolairesDe(m: Modele): TracesSolaires {
  const balises = m.annotations?.balises ?? {};
  const nomBalise = (o: Occurrence) => (o.balise ? balises[o.balise]?.nom : undefined);
  /** Groupe simple sous une balise à la couleur de Fadi ; celle des panneaux solaires a la même et range des ouvrages. */
  const groupeColore = (o: Occurrence, couleur: string): Definition | null => {
    const d = m.definitions[o.definition];
    return d?.genre === "groupe" && nomBalise(o)?.trim().toLocaleLowerCase("fr") !== NOM_BALISE_SOLAIRE.toLocaleLowerCase("fr") && o.balise && balises[o.balise]?.couleur?.toLowerCase() === couleur && !Object.keys(d.contenu.occurrences).length ? d : null;
  };
  return {
    ombre: (o) => {
      const d = m.definitions[o.definition];
      if (nomBalise(o) === NOM_BALISE_OMBRES || contient(NOM_OMBRE, o.nom, d?.nom) || contient(DESCRIPTION_OMBRE, d?.description)) return true;
      const g = groupeColore(o, COULEUR_BALISE_OMBRES);
      return g !== null && dansUnPlan(g.contenu);
    },
    diagramme: (o) => {
      if (nomBalise(o) === NOM_BALISE_ETUDE_SOLAIRE || nomDiagramme(o.nom, m.definitions[o.definition]?.nom)) return true;
      const g = groupeColore(o, COULEUR_BALISE_ETUDE_SOLAIRE);
      return g !== null && !Object.keys(g.contenu.faces).length && Object.keys(g.contenu.aretes).length > 0;
    },
  };
}
