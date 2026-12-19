import type { Occurrence, ParamsNoyauAscenseur } from "../modele.js";
import { lireNoyauAscenseur } from "../noyaux-ascenseur.js";
import { effetsVides, ErreurCommande, lire, type Reducteur } from "./base.js";
import { supprimerIds } from "./objets.js";

type Brut = Record<string, unknown>;

/** Valide la forme lors de la lecture d'archive, sans effacer des liens devenus non évalués. */
export function lireParamsNoyauAscenseur(p: Brut): ParamsNoyauAscenseur {
  const gaineId = lire.chaine(p, "gaineId");
  const murs = p["murIds"], trous = p["tremies"];
  if (!Array.isArray(murs) || !murs.length || murs.length > 1000
    || !murs.every((id): id is string => typeof id === "string" && !!id.trim()) || new Set(murs).size !== murs.length) {
    throw new ErreurCommande("invalide", "murIds", "Choisir des murs existants distincts.");
  }
  if (!Array.isArray(trous) || !trous.length || trous.length > 1000) throw new ErreurCommande("invalide", "tremies", "Choisir les trémies existantes.");
  const tremies = trous.map((ref) => {
    if (!ref || typeof ref !== "object" || Array.isArray(ref)) throw new ErreurCommande("invalide", "tremies", "Référence de trémie invalide.");
    return { dalleId: lire.chaine(ref, "dalleId"), empreinteContour: lire.chaine(ref, "empreinteContour") };
  });
  if (new Set(tremies.map((t) => JSON.stringify([t.dalleId, t.empreinteContour]))).size !== tremies.length) {
    throw new ErreurCommande("invalide", "tremies", "Une trémie ne peut être choisie deux fois.");
  }
  return { nom: lire.chaineOuNull(p, "nom"), gaineId, murIds: [...murs], tremies };
}

const enregistrer: Reducteur = (etat, p, ctx) => {
  const params = lireParamsNoyauAscenseur(p);
  const id = lire.chaineOuNull(p, "id");
  const objet = id ? etat.objets[id] : undefined;
  const avant = objet?.classe === "noyau:ascenseur" ? objet : undefined;
  if (id && !avant) throw new ErreurCommande("precondition", "id", "Noyau d’ascenseur inconnu.");
  const gaine = etat.objets[params.gaineId];
  if (gaine?.classe !== "espace") throw new ErreurCommande("precondition", "gaineId", "Gaine existante requise.");
  const occurrence: Occurrence<"noyau:ascenseur"> = {
    id: id ?? ctx.ids.nouveau("noyau-ascenseur"), classe: "noyau:ascenseur",
    definitionId: null, groupeId: null, phase: gaine.phase, proprietes: {},
    ...avant, niveauId: gaine.niveauId, calqueId: gaine.calqueId, params,
  };
  if (!avant && Object.hasOwn(etat.objets, occurrence.id)) throw new ErreurCommande("precondition", "id", "Un objet possède déjà cet identifiant.");
  if (!lireNoyauAscenseur(etat, occurrence).evalue) throw new ErreurCommande("precondition", "tremies", "Gaine, murs et trémies attestés et non ambigus requis sur les niveaux traversés.");
  const effets = effetsVides();
  (avant ? effets.modifies : effets.crees).push(occurrence.id);
  for (const niveauId of new Set([avant?.niveauId, occurrence.niveauId])) if (niveauId) effets.niveauxTouches.push(niveauId);
  return { etat: { ...etat, objets: { ...etat.objets, [occurrence.id]: occurrence } }, effets };
};

const retirer: Reducteur = (etat, p, ctx) => {
  const id = lire.chaine(p, "id");
  const occurrence = etat.objets[id];
  if (occurrence?.classe !== "noyau:ascenseur") throw new ErreurCommande("precondition", "id", "Noyau d’ascenseur inconnu.");
  return supprimerIds(etat, [id], ctx);
};

export const reducteursNoyauAscenseur = { "noyau.ascenseur.enregistrer": enregistrer, "noyau.ascenseur.retirer": retirer };
