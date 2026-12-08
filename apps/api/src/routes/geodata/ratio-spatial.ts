import { Router } from "express";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { erreur, espacePersonnel, introuvable, requete, transaction, VERSION_CONSULTABLE } from "../../lib/geodata/acces.js";
import { definitionRatioSpatial, qualifierRatio, sqlRatioSpatial, type AiresRatio } from "../../lib/geodata/ratio-spatial.js";

export const ratioSpatialRouter = Router();

ratioSpatialRouter.post("/ratios-spatiaux", async (req, res) => {
  const { zoneId, revisionZone, coucheId, versionId } = req.body ?? {};
  if (![zoneId, coucheId, versionId].every(v => typeof v === "string" && v.length > 0 && v.length <= 200)
    || !Number.isSafeInteger(revisionZone) || revisionZone < 1)
    return erreur(res, 400, "invalid_input", "Périmètre, couche et révisions obligatoires.");
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const calcul = await transaction(async client => {
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    await client.query("SET LOCAL statement_timeout = '30s'");
    const [source] = await requete(
      `SELECT v.id, v.empreinte, v.droits, v.qualification, v.source_id, v.periode, c.type_geometrie
       FROM geodata_couches c JOIN geodata_versions v ON v.id=c.version_id
       WHERE c.id=$1 AND v.id=$2 AND ${VERSION_CONSULTABLE("v", "$3")}`, [coucheId, versionId, espaceId], client);
    if (!source) return { code: 404 } as const;
    const droit = verifierUsage(lireDroits(source.droits), "calcul");
    if (!droit.ok) return { code: 403, message: droit.motif } as const;
    if (source.qualification !== "qualifiee" || source.type_geometrie !== "polygone")
      return { code: 422, message: "Une couche polygonale qualifiée est requise." } as const;
    const [zone] = await requete("SELECT revision FROM geodata_zones WHERE id=$1 AND espace_id=$2 AND nature='zone' AND etat='active'", [zoneId, espaceId], client);
    if (!zone) return { code: 404 } as const;
    if (zone.revision !== revisionZone) return { code: 409 } as const;
    const [aires] = await requete<AiresRatio>(sqlRatioSpatial, [zoneId, espaceId, revisionZone, coucheId], client);
    if (!aires) return { code: 404 } as const;
    return { code: 200, valeur: { definition: definitionRatioSpatial, resultat: qualifierRatio(aires),
      provenance: { zoneId, revisionZone, coucheId, versionId, empreinte: source.empreinte, sourceId: source.source_id, periode: source.periode } } } as const;
  });
  if (calcul.code === 404) return introuvable(res);
  if (calcul.code === 403) return erreur(res, 403, "usage_refuse", calcul.message);
  if (calcul.code === 422) return erreur(res, 422, "source_incompatible", calcul.message);
  if (calcul.code === 409) return erreur(res, 409, "revision_conflict", "Le périmètre a changé depuis sa sélection.");
  res.json(calcul.valeur);
});
