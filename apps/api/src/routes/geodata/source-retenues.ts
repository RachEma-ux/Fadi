/**
 * Données retenues de l'onglet Source (SRC-5b, concept Source V4.2 § 8.2) : lecture et remplacement de la sélection de
 * l'espace personnel de l'identité vérifiée, à révision attendue (409 si périmée). Chaque lecture réévalue les
 * références ; aucune publication ni acquisition n'est déclenchée.
 *
 *   GET /source/retenues               → { revision, retenues }
 *   PUT /source/retenues { revision, selection } → { revision, retenues } | 409 revision_conflict | 422 reference_refusee
 */
import { Router } from "express";
import { erreur } from "../../lib/geodata/acces.js";
import { ecrireRetenues, lireRetenues, lireSelection } from "../../lib/geodata/source-retenues.js";

export const sourceRetenuesRouter = Router();

sourceRetenuesRouter.get("/source/retenues", async (req, res) => {
  res.json(await lireRetenues(req.user!.id));
});

sourceRetenuesRouter.put("/source/retenues", async (req, res) => {
  const corps = (req.body ?? {}) as Record<string, unknown>;
  const revision = corps["revision"];
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) {
    return erreur(res, 400, "invalid_input", "Révision attendue manquante ou invalide.");
  }
  const selection = lireSelection(corps["selection"]);
  if (!selection.ok) return erreur(res, 400, "invalid_input", selection.motif);
  const r = await ecrireRetenues(req.user!.id, revision, selection.valeur);
  if (r.etat === "conflit") return erreur(res, 409, "revision_conflict", "La sélection a été modifiée ailleurs : relisez-la.", { revisionCourante: r.revision });
  if (r.etat === "refusee") return erreur(res, 422, "reference_refusee", "Cette donnée ne peut pas être retenue.", { cles: r.cles });
  res.json({ revision: r.revision, retenues: r.retenues });
});
