import { Router } from "express";
import type { ReferenceObjetBloc, RevisionBloc } from "@parcours/geodata-model";
import { erreur, requete, SOURCE_PRIX_SERVIE } from "../../lib/geodata/acces.js";

export const blocsRouter = Router();

interface ReponseSQL {
  parent_present: boolean;
  parent_atteste: boolean;
  blocs: (RevisionBloc & { readonly emprise: readonly [number, number, number, number] })[];
  version_retiree: boolean;
}

function referenceValide(x: unknown): x is string {
  return typeof x === "string" && x.trim().length > 0 && !x.includes("\0");
}

/** D-GD-60. Lecture locale d'un quartier explicitement sélectionné, sans requête fournisseur ni calcul de surface. */
blocsRouter.get("/source/blocs", async (req, res) => {
  const { coucheId, code, versionId } = req.query;
  if (!referenceValide(coucheId) || !referenceValide(code) || !referenceValide(versionId)) {
    erreur(res, 400, "invalid_input", "Référence complète du quartier attendue.");
    return;
  }
  const quartier: ReferenceObjetBloc = { coucheId, code, versionId };
  const [r] = await requete<ReponseSQL>(
    // Même contrôle des droits communs et du registre Prix que VERSION_CONSULTABLE. D-GD-60 exclut aussi sources
    // privées et provisoires. Les versions retirées ne sont utilisées que pour le motif d'un résultat vide.
    `WITH versions_communes AS NOT MATERIALIZED (
       SELECT v.id, v.etat FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id
       WHERE v.espace_id IS NULL AND s.espace_id IS NULL AND v.qualification = 'qualifiee'
         AND v.etat IN ('publiee', 'retiree') AND v.droits->>'consultation' = 'autorise'
         AND NOT EXISTS (
           SELECT 1 FROM geodata_prix_sources p WHERE p.fiche_geodata = s.cle AND NOT ${SOURCE_PRIX_SERVIE("p")}
         )
     ), quartier AS (
       SELECT geodata_quartier_atteste(o.niveau, o.proprietes) AS atteste
       FROM geodata_objets o JOIN geodata_couches c ON c.id = o.couche_id
       JOIN versions_communes v ON v.id = c.version_id AND v.etat = 'publiee'
       WHERE o.couche_id = $1 AND o.code = $2 AND v.id = $3
     ), revisions AS (
       SELECT b.source_id, b.code, b.version_id, v.etat,
         CASE WHEN v.etat = 'publiee' THEN jsonb_build_object(
           'identite', jsonb_build_object('sourceId', b.source_id, 'code', b.code),
           'nom', b.nom,
           'type', b.type,
           'quartierParent', jsonb_build_object('coucheId', $1::text, 'code', $2::text, 'versionId', $3::text),
           'objet', jsonb_build_object('coucheId', b.objet_couche_id, 'code', b.objet_code, 'versionId', b.version_id),
           'provenance', b.provenance,
           'precision', b.precision,
           'statut', v.etat,
           'emprise', jsonb_build_array(ST_XMin(o.geom), ST_YMin(o.geom), ST_XMax(o.geom), ST_YMax(o.geom))
         ) END AS bloc
       FROM geodata_blocs_revisions b
       JOIN versions_communes v ON v.id = b.version_id
       JOIN geodata_objets o ON o.couche_id = b.objet_couche_id AND o.code = b.objet_code
       WHERE (b.quartier_couche_id, b.quartier_code, b.quartier_version_id) = ($1, $2, $3)
         AND EXISTS (SELECT 1 FROM quartier WHERE atteste)
     )
     SELECT EXISTS (SELECT 1 FROM quartier) AS parent_present,
       EXISTS (SELECT 1 FROM quartier WHERE atteste) AS parent_atteste,
       COALESCE(jsonb_agg(bloc ORDER BY source_id, code, version_id) FILTER (WHERE etat = 'publiee'), '[]'::jsonb) AS blocs,
       COALESCE(bool_or(etat = 'retiree'), false) AS version_retiree
     FROM revisions`,
    [coucheId, code, versionId],
  );
  if (!r?.parent_present) {
    res.json({ quartier: null, blocs: [], motif: "quartier_parent_absent" });
    return;
  }
  if (!r.parent_atteste) {
    res.json({ quartier, blocs: [], motif: "quartier_parent_non_qualifie" });
    return;
  }
  const motif = r.blocs.length ? null : r.version_retiree ? "source_retiree" : "blocs_non_definis";
  res.json({ quartier, blocs: r.blocs, motif });
});
