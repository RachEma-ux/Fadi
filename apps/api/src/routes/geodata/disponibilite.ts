/**
 * Matrice de disponibilité (programme « Source universelle », SU-4) : pour un territoire du découpage en base (pays, ou
 * unité et rang facultatif), état le plus fort prouvé de chaque sous-famille du registre, calculé côté serveur à partir de
 * la base (D-GD-29 : l'interface n'a aucune donnée). Aucun appel à un fournisseur, aucune écriture.
 *
 *   GET /disponibilite?pays=MA[&code=…][&rang=…]
 *
 * Réponses : 400 (paramètre invalide), 404 (territoire absent du découpage consultable), `{ matrice: null }` si le
 * registre universel n'est pas en base ; sinon la matrice, les correspondances chargées (ou null) et les emprises des
 * versions publiées rattachées (pour la carte).
 */
import { Router } from "express";
import { lireTerritoireDemande } from "@parcours/geodata-model";
import { pool } from "../../db/client.js";
import { erreur } from "../../lib/geodata/acces.js";
import { lireDisponibilite } from "../../lib/geodata/disponibilite.js";
import { sourcesProvisoiresAdmises } from "../../lib/geodata/provisoires.js";

export const disponibiliteRouter = Router();

disponibiliteRouter.get("/disponibilite", async (req, res) => {
  const t = lireTerritoireDemande(req.query as Record<string, unknown>);
  if (!t.ok) { erreur(res, 400, "parametre_invalide", "Territoire invalide.", { champs: [t.champ] }); return; }
  const r = await lireDisponibilite(pool, t, sourcesProvisoiresAdmises());
  if (r.etat === "territoire-absent") { erreur(res, 404, "not_found", "Territoire absent du découpage territorial en base."); return; }
  if (r.etat === "registre-absent") { res.json({ matrice: null }); return; }
  res.json({ matrice: r.matrice, correspondances: r.correspondances, emprises: r.emprises });
});
