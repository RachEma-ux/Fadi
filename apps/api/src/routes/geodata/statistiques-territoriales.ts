/**
 * Statistiques d'un territoire pour sa fiche (B4) : densité, part du pays, évolution, contrôle des totaux du recensement.
 *   GET /couches/:id/objets/:code/statistiques
 * Lecture seule, dans un seul instantané. Mêmes droits que les lectures voisines : couche non consultable ou objet
 * absent → 404 ; calcul refusé par la source → 403 ; couche non qualifiée ou sans population légale → 422.
 */
import { Router } from "express";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { erreur, espacePersonnel, introuvable, requete, transaction } from "../../lib/geodata/acces.js";
import { statistiquesFiche } from "../../lib/geodata/statistiques-fiche.js";
import { coucheConsultable } from "./consultation.js";

export const statistiquesTerritorialesRouter = Router();

statistiquesTerritorialesRouter.get("/couches/:id/objets/:code/statistiques", async (req, res) => {
  const { id, code } = req.params;
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const r = await transaction(async (ex) => {
    await ex.query("SET LOCAL statement_timeout = '30s'");
    const couche = await coucheConsultable(espaceId, id, ex);
    if (!couche) return { statut: 404 as const };
    const [objet] = await requete("SELECT 1 AS ok FROM geodata_objets WHERE couche_id = $1 AND code = $2", [id, code], ex);
    if (!objet) return { statut: 404 as const };
    const calcul = verifierUsage(lireDroits(couche["droits"]), "calcul");
    if (!calcul.ok) return { statut: 403 as const, motif: calcul.motif };
    const statistiques = couche["qualification"] === "qualifiee" ? await statistiquesFiche(ex, espaceId, {
      id, versionId: String(couche["version_id"]), sourceId: String(couche["source_id"]), privee: couche["privee"] === true,
      attribution: String(couche["attribution"] ?? ""), licence: String(couche["licence"] ?? ""),
    }, code) : null;
    return statistiques ? { statut: 200 as const, statistiques } : { statut: 422 as const };
  }, "lecture-coherente");
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 403) return erreur(res, 403, "usage_refuse", r.motif);
  if (r.statut === 422) return erreur(res, 422, "source_incompatible", "Une couche qualifiée portant la population légale est requise.");
  res.json(r.statistiques);
});
