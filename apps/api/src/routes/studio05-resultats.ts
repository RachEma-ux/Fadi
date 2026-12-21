import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import {
  entreesCanoniques, EntreesRatioSchema, representationDuResultat, resultatDepuisRatio,
  type RepresentationEtude, type ResultatEtude,
} from "@parcours/domain-model";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { definitionRatioSpatial } from "../lib/geodata/ratio-spatial.js";
import { requireAuth } from "../middleware/require-auth.js";
import { calculerRatioSpatial } from "./geodata/ratio-spatial.js";

/**
 * ASP-L15b : résultats Studio 05 versionnés. Le client désigne des entrées (révision de zone, version
 * exacte de couche) ; le serveur recalcule la mesure L05 et écrit une ligne figée. Aucune valeur n'est
 * reçue du client. Une nouvelle mesure crée un nouveau résultat (révision « 1 »).
 */
export const studio05ResultatsRouter = Router();
studio05ResultatsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05ResultatsRouter.use(requireAuth);

const revisionPositive = z.int().positive().max(2147483647);
const revisionChemin = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(revisionPositive);
const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);
const texteAffichage = z.string().trim().min(1).max(80);
const demandeEnregistrement = z.strictObject({
  requeteId: z.uuid(),
  ...EntreesRatioSchema.shape,
  vue: texteAffichage,
  mode: texteAffichage.optional(),
});

/** Limites déclarées par la définition L05, recopiées sans ajout. */
const LIMITES_RATIO = [
  definitionRatioSpatial.usage, definitionRatioSpatial.exclusions,
  definitionRatioSpatial.territoire, definitionRatioSpatial.periode,
];

export const empreinteEntrees = (canonique: string) => createHash("sha256").update(canonique).digest("hex");

interface LigneResultat {
  id: string;
  revision: number;
  requete_id: string;
  empreinte_entrees: string;
  resultat: ResultatEtude;
  representation: RepresentationEtude | null;
}

const SELECT_RESULTAT = `
  SELECT r.id, r.revision, r.requete_id, r.empreinte_entrees, r.resultat,
    (SELECT p.representation FROM studio05_representations p WHERE p.resultat_id = r.id
      ORDER BY p.enregistre_le, p.id LIMIT 1) AS representation
    FROM studio05_resultats r`;

async function etudeDuCompte(ex: Executeur, id: string, utilisateur: string, revision: number): Promise<boolean> {
  const [ligne] = await requete(`
    SELECT 1 FROM studio05_etudes e
      JOIN studio05_etudes_versions v ON v.etude_id = e.id AND v.revision = $3
     WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee`, [id, utilisateur, revision], ex);
  return ligne !== undefined;
}

type Enregistrement =
  | { statut: 200 | 201; ligne: Pick<LigneResultat, "resultat" | "representation"> }
  | { statut: 404 }
  | { statut: 403 | 409 | 422; code: string; motif: string };

studio05ResultatsRouter.post("/:id/versions/:revision/resultats", async (req, res) => {
  const { id } = req.params;
  const revision = revisionChemin.safeParse(req.params.revision);
  if (!idValide(id) || !revision.success) return introuvable(res);
  const entree = demandeEnregistrement.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Périmètre, couche et révisions obligatoires.");
  const { requeteId, zone, couche, vue, mode } = entree.data;
  const utilisateur = req.user!.id;
  const empreinte = empreinteEntrees(entreesCanoniques({ zone, couche }));

  const sortie = await transaction<Enregistrement>(async ex => {
    await ex.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    if (!await etudeDuCompte(ex, id, utilisateur, revision.data)) return { statut: 404 };

    const [rejeu] = await requete<LigneResultat>(
      `${SELECT_RESULTAT} WHERE r.etude_id = $1 AND r.requete_id = $2`, [id, requeteId], ex);
    if (rejeu) {
      return rejeu.revision === revision.data && rejeu.empreinte_entrees === empreinte
        ? { statut: 200, ligne: rejeu }
        : { statut: 409, code: "request_conflict", motif: "Cette requête a déjà enregistré une autre mesure." };
    }

    const calcul = await calculerRatioSpatial(ex, utilisateur, {
      zoneId: zone.id, revisionZone: zone.revision, coucheId: couche.id, versionId: couche.version, empreinte: couche.empreinte,
    });
    if (calcul.statut === 404) return { statut: 404 };
    if (calcul.statut === 403) return { statut: 403, code: "usage_refuse", motif: calcul.motif };
    if (calcul.statut === 409) return { statut: 409, code: "revision_conflict", motif: calcul.motif };
    if (calcul.statut === 422) return { statut: 422, code: "source_incompatible", motif: calcul.motif };
    const mesure = calcul.valeur.resultat;
    if (mesure.etat !== "mesure") {
      return { statut: 409, code: "result_unavailable", motif: "La mesure n’est pas disponible pour ces entrées." };
    }

    const resultat = resultatDepuisRatio({
      resultatId: randomUUID(), etude: { id, revision: String(revision.data) }, executionId: requeteId,
      empreinteEntrees: empreinte, entrees: { zone, couche }, mesure, limites: LIMITES_RATIO,
    });
    const representation = representationDuResultat(resultat, randomUUID(), vue, mode);
    const [ecrit] = await requete<{ id: string }>(`
      INSERT INTO studio05_resultats (id, etude_id, revision, requete_id, methode, zone_id, zone_revision,
        couche_id, version_id, empreinte, empreinte_entrees, resultat)
      VALUES ($1, $2, $3, $4, 'emprise-couche-sur-perimetre/1', $5, $6, $7, $8, $9, $10, $11::jsonb)
      ON CONFLICT DO NOTHING RETURNING id`,
    [resultat.resultat.id, id, revision.data, requeteId, zone.id, zone.revision, couche.id, couche.version,
      couche.empreinte, empreinte, JSON.stringify(resultat)], ex);
    if (!ecrit) {
      // Mêmes entrées déjà mesurées dans cette révision d'étude : c'est le même résultat.
      const [existant] = await requete<LigneResultat>(
        `${SELECT_RESULTAT} WHERE r.etude_id = $1 AND r.revision = $2 AND r.empreinte_entrees = $3`,
        [id, revision.data, empreinte], ex);
      return existant
        ? { statut: 200, ligne: existant }
        : { statut: 409, code: "request_conflict", motif: "Cette requête a déjà enregistré une autre mesure." };
    }
    await ex.query(
      `INSERT INTO studio05_representations (id, resultat_id, representation) VALUES ($1, $2, $3::jsonb)`,
      [representation.representation.id, resultat.resultat.id, JSON.stringify(representation)]);
    return { statut: 201, ligne: { resultat, representation } };
  });

  if (sortie.statut === 404) return introuvable(res);
  if ("ligne" in sortie) {
    return void res.status(sortie.statut).json({ resultat: sortie.ligne.resultat, representation: sortie.ligne.representation });
  }
  erreur(res, sortie.statut, sortie.code, sortie.motif);
});

/** La ligne figée telle qu'enregistrée, pour l'audit et l'export ; la relecture est une route distincte. */
studio05ResultatsRouter.get("/:id/resultats/:resultatId", async (req, res) => {
  const { id, resultatId } = req.params;
  if (!idValide(id) || !z.uuid().safeParse(resultatId).success) return introuvable(res);
  const [ligne] = await requete<LigneResultat>(`${SELECT_RESULTAT}
      JOIN studio05_etudes e ON e.id = r.etude_id
     WHERE r.etude_id = $1 AND r.id = $2 AND e.utilisateur_id = $3 AND NOT e.archivee`,
  [id, resultatId, req.user!.id]);
  if (!ligne) return introuvable(res);
  res.json({ resultat: ligne.resultat, representation: ligne.representation, revisionEtude: ligne.revision });
});
