import { copieDeConsultation, copieSansPosition, FORMAT_PUBLICATION, presentationSansPosition, type CopieDeConsultation } from "@parcours/sandbox-planche-model";
import type { ContenuALire, Demande, Reponse } from "./lecture-isolee.js";

const base64 = (o: Uint8Array) => Buffer.from(o.buffer, o.byteOffset, o.byteLength).toString("base64");

function lire(c: ContenuALire, avecCopie: boolean): Reponse {
  if (c.genre !== "presentation") {
    const copie: CopieDeConsultation = c.genre === "planche" ? copieSansPosition(JSON.parse(c.modele), c.nom, { connus: c.connus }) : copieDeConsultation(JSON.parse(c.modele), c.nom, c);
    return copie.ok ? { ok: true, copie: avecCopie ? JSON.stringify(copie.modele) : "", sonsRetires: [], facesRetirees: copie.facesRetirees, ...(copie.pointsRetenus ? { pointsRetenus: copie.pointsRetenus } : {}) } : copie;
  }
  const copie = presentationSansPosition(c.publication);
  if (!copie.ok) return copie;
  const { nom, scenes, ambiance, sons, sonsRetires, facesRetirees } = copie;
  const publication = { format: FORMAT_PUBLICATION, nom, scenes: { complete: base64(scenes.complete), allegee: base64(scenes.allegee) }, ambiance, sons, soleil: null };
  return { ok: true, copie: avecCopie ? JSON.stringify(publication) : "", sonsRetires, facesRetirees };
}

// L'API s'est arrêtée : plus personne n'attend de réponse.
process.once("disconnect", () => process.exit());
process.on("message", (demande) => {
  const { contenu, avecCopie } = demande as Demande;
  let r: Reponse;
  try {
    r = lire(contenu, avecCopie);
  } catch {
    r = { ok: false, motif: "illisible" };
  }
  process.send?.(r);
});
