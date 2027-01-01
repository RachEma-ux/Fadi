/** Lecteur à part des dessins lourds de la Planche (`dessin-a-part.ts`). */
import { repondreAPart } from "./lecteur-a-part.js";
import { lireDessinRecu, type DemandeDessin } from "./dessin-lecture.js";

await repondreAPart((octets, demande: DemandeDessin) => {
  let recu: unknown;
  try {
    recu = JSON.parse(octets.toString("utf8"));
  } catch {
    return null;
  }
  return typeof recu === "object" && recu !== null ? lireDessinRecu(demande, recu) : null;
});
