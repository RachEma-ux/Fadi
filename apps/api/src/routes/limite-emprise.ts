/**
 * X-229 : limite d'emprise au sol retenue par un projet, pour ses membres. Monté sous `/projects/:projectId/limite-emprise`.
 *
 *   GET / → { etat, limite, precedente }
 *
 * `etat` : attestee | aucune | declaree | retiree | archivee | modifiee. La valeur, son document, l'étude et la publication
 * ne sont servis qu'une fois la limite attestée ; sinon l'état dit seulement pourquoi rien n'est retenu. `precedente` nomme
 * l'étude et la publication de la limite d'avant : elle ne redevient retenue que par une nouvelle approbation.
 */
import { Router } from "express";
import { projectOr404 } from "../lib/owned-project.js";
import { limiteRetenueProjet, limiteServie } from "../lib/studio05-limite-emprise.js";
import { requireAuth } from "../middleware/require-auth.js";
import { lirePublication05 } from "./analyse-sites-publications.js";

export const limiteEmpriseRouter = Router({ mergeParams: true });
limiteEmpriseRouter.use(requireAuth);

limiteEmpriseRouter.get("/", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  res.setHeader("Cache-Control", "private, no-store");
  const { etat, retenue, precedente, reprenable } = await limiteRetenueProjet(project.id);
  const nommee = retenue ?? precedente;
  const lu = nommee && await lirePublication05(nommee.publication);
  const origine = nommee && lu && { etudeNom: lu.publication.rapport.cadre.nom, publication: nommee.publication, publieLe: lu.ligne.publie_le };
  // Publication figée illisible : la limite n'est plus tenue pour attestée.
  if (etat !== "attestee" || !retenue || !origine) {
    return res.json({ etat: etat === "attestee" ? "modifiee" : etat, limite: null, precedente: precedente && origine ? { ...origine, reprenable } : null });
  }
  // Le document ne s'ouvre qu'avec le droit d'export : son nom aussi.
  const { valeurM2, document, reference, dateDocument } = (await limiteServie({ limiteEmprise: retenue.limite }, project.id, req.user!.id)).limiteEmprise;
  res.json({ etat, limite: { valeurM2, documentNom: document.nom, reference, dateDocument, ...origine }, precedente: null });
});
