/**
 * Processus du métré classé (F11.4) : relit le modèle de la Planche et en tire les lignes chiffrables, avec le même code
 * pur et la même garde que l'écran. `null` : modèle illisible ou trop grand. Aucun accès à la base ni au réseau.
 */
import { BUDGET_METRE_CLASSE, classementMetre, lignesChiffrables, lireModelePlanche } from "@parcours/sandbox-planche-model";
import { repondreAPart } from "./lecteur-a-part.js";

await repondreAPart((octets) => {
  const modele = lireModelePlanche(JSON.parse(octets.toString("utf8")));
  return { lignes: modele ? lignesChiffrables(modele, "metre-classe", BUDGET_METRE_CLASSE) : null, seuilBaies: modele ? classementMetre(modele).seuilBaies ?? null : null };
});
