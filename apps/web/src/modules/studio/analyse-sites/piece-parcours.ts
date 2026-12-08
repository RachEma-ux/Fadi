import { HandoffEtudeSchema } from "@parcours/domain-model";
import { api, apiRequest } from "../../../lib/api";

/** Une pièce appartient au projet entier. Seul un pointeur protégé sort de la boîte du destinataire. */
export async function joindreReceptionParcours(envoi: string, projet: string, etape: number) {
  if (!/^[\w-]+$/.test(projet) || !Number.isInteger(etape) || etape < 1 || etape > 21) throw Error("Cible Parcours invalide.");
  const chemin = "/studio05/api/transmissions/" + encodeURIComponent(envoi) + "/manifeste";
  const reponse = await apiRequest<{module:string;manifeste:unknown}>(chemin);
  const manifeste = HandoffEtudeSchema.parse(reponse.manifeste);
  if (reponse.module !== "Parcours" || manifeste.recu?.id !== envoi || manifeste.transfert.requeteId !== envoi) {
    throw Error("La réception Parcours doit être confirmée.");
  }
  const contenu = JSON.stringify({ format:"studio05.reference-parcours/1", manifeste:chemin });
  const nom = "studio05-reception-" + envoi + ".json";
  // Un nouvel essai après une réponse perdue relit le contenu pour distinguer une pièce homonyme.
  async function enregistrer() {
    for (const piece of await api.listStepFiles(projet,etape)) {
      if (piece.name !== nom || piece.size !== new Blob([contenu]).size) continue;
      const fichier = await fetch(api.stepFileUrl(projet,etape,piece.id),{credentials:"include",cache:"no-store"});
      if (!fichier.ok) throw Error("Pièce existante inaccessible.");
      if (await fichier.text() === contenu) return piece;
    }
    return api.uploadStepFile(projet,etape,new File([contenu],nom,{type:"application/json"}));
  }
  return globalThis.navigator?.locks
    ? navigator.locks.request("studio05-parcours/"+projet+"/"+etape+"/"+envoi,enregistrer)
    : enregistrer();
}
