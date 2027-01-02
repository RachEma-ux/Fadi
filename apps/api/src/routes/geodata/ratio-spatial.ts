import { Router } from "express";
import { z } from "zod";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { erreur, introuvable, requete, transaction, type Executeur } from "../../lib/geodata/acces.js";
import {
  definitionRatioSpatial, qualifierRatio, sqlRatioSpatial, type AiresRatio,
} from "../../lib/geodata/ratio-spatial.js";
import { coucheConsultable } from "./consultation.js";

const identifiant = z.string().min(1).max(200);
const demandeRatio = z.strictObject({
  zoneId: identifiant,
  revisionZone: z.int().positive().max(2147483647),
  coucheId: identifiant,
  versionId: identifiant,
  empreinte: z.string().min(1).max(256),
});

export type DemandeRatioSpatial = z.infer<typeof demandeRatio>;
export interface RatioSpatialRecu {
  definition: typeof definitionRatioSpatial;
  resultat: ReturnType<typeof qualifierRatio>;
  provenance: DemandeRatioSpatial & { sourceId: string; periode: string | null; attribution: string | null };
}

export type CalculRatio =
  | { statut: 200; valeur: RatioSpatialRecu }
  | { statut: 404 }
  | { statut: 403; motif: string }
  | { statut: 409; motif: string }
  | { statut: 422; motif: string };

export const ratioSpatialRouter = Router();

type EchecMesure = Exclude<CalculRatio, { statut: 200 }>;
export interface CoucheDemandee { id: string; versionId: string; empreinte: string }
export interface ZoneDemandee { id: string; revision: number }

/**
 * Entrées d'une mesure polygonale dans la transaction fournie : droits de la couche, qualification, puis révision exacte
 * de chaque zone du compte ; `zoneId` désigne la zone en cause. Commune aux mesures sur périmètre et sur variante.
 */
export async function ouvrirMesure(
  ex: Executeur, utilisateur: string, demandee: CoucheDemandee, zones: readonly (ZoneDemandee & { autreRevision?: boolean })[],
): Promise<{ statut: 200; espaceId: string; couche: Record<string, unknown> } | (EchecMesure & { zoneId?: string })> {
  await ex.query("SET LOCAL statement_timeout = '30s'");
  const [espace] = await requete<{ id: string }>(
    "SELECT id FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel' AND etat = 'actif'",
    [utilisateur], ex,
  );
  if (!espace) return { statut: 404 };

  const couche = await coucheConsultable(espace.id, demandee.id, ex);
  if (!couche || couche["version_id"] !== demandee.versionId) return { statut: 404 };
  const droits = lireDroits(couche["droits"]);
  if (!verifierUsage(droits, "consultation").ok) return { statut: 404 };
  if (couche["empreinte"] !== demandee.empreinte) {
    return { statut: 409, motif: "La version ne correspond plus à la référence sélectionnée." };
  }
  const calcul = verifierUsage(droits, "calcul");
  if (!calcul.ok) return { statut: 403, motif: calcul.motif };
  if (couche["qualification"] !== "qualifiee" || couche["type_geometrie"] !== "polygone") {
    return { statut: 422, motif: "Une couche polygonale qualifiée est requise." };
  }

  for (const demande of zones) {
    const [zone] = await requete<{ revision: number }>(
      "SELECT revision FROM geodata_zones WHERE id = $1 AND espace_id = $2 AND nature = 'zone' AND etat = 'active'",
      [demande.id, espace.id], ex,
    );
    if (!zone) return { statut: 404, zoneId: demande.id };
    if (!demande.autreRevision && zone.revision !== demande.revision) return { statut: 409, motif: "Le périmètre a changé depuis sa sélection.", zoneId: demande.id };
  }
  return { statut: 200, espaceId: espace.id, couche };
}

/**
 * Mesure L05 dans la transaction fournie : entrées vérifiées, puis SQL PostGIS.
 * Partagée par la route en mémoire et par l'enregistrement des résultats Studio 05 (ASP-L15b).
 */
export async function calculerRatioSpatial(
  ex: Executeur, utilisateur: string, demande: DemandeRatioSpatial,
): Promise<CalculRatio> {
  const { zoneId, revisionZone, coucheId, versionId, empreinte } = demande;
  const entrees = await ouvrirMesure(ex, utilisateur, { id: coucheId, versionId, empreinte }, [{ id: zoneId, revision: revisionZone }]);
  if (entrees.statut !== 200) return entrees;
  const { espaceId, couche } = entrees;
  const [aires] = await requete<AiresRatio>(sqlRatioSpatial, [zoneId, espaceId, revisionZone, coucheId], ex);
  if (!aires) return { statut: 404 };
  return {
    statut: 200,
    valeur: {
      definition: definitionRatioSpatial,
      resultat: qualifierRatio(aires),
      provenance: {
        ...demande,
        sourceId: couche["source_id"] as string,
        periode: typeof couche["periode"] === "string" ? couche["periode"] : null,
        attribution: typeof couche["attribution"] === "string" ? couche["attribution"] : null,
      },
    },
  };
}

ratioSpatialRouter.post("/ratios-spatiaux", async (req, res) => {
  const entree = demandeRatio.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Périmètre, couche et révisions obligatoires.");
  const resultat = await transaction(ex => calculerRatioSpatial(ex, req.user!.id, entree.data), "lecture-coherente");

  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === 403) return erreur(res, 403, "usage_refuse", resultat.motif);
  if (resultat.statut === 409) return erreur(res, 409, "revision_conflict", resultat.motif);
  if (resultat.statut === 422) return erreur(res, 422, "source_incompatible", resultat.motif);
  res.json(resultat.valeur);
});
