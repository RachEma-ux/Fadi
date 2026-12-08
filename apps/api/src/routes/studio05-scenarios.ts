import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { requete, transaction, introuvable } from "../lib/geodata/acces.js";
import { producteurScenario, segmentsScenario, type ProducteurScenario } from "../lib/studio05-scenarios.js";

export const scenariosStudio05 = Router();
const choix = z.strictObject({ revisionEtude: z.int().positive(), producteur: producteurScenario,
  sourceId: z.string().min(1).max(200), revisionSource: z.string().min(1).max(200), objetId: z.string().min(1).max(200) });
const idEtude = z.string().regex(/^[1-9]\d{0,17}$/);
const sources = {
  "00": "SELECT id,nom,version::text AS revision FROM sandbox_planches WHERE proprietaire_id=$1",
  "01": `SELECT v.id,v.name AS nom,v.head_revision_id AS revision FROM studio_variants v
    JOIN studio_studies s ON s.id=v.study_id JOIN project_effective_access a ON a.project_id=s.project_id WHERE a.user_id=$1 AND a.can_export`,
};
async function ouvrir(produit: ProducteurScenario, compte: string, id: string, tx?: PoolClient) {
  const sql = produit === "00"
    ? "SELECT version::text AS revision,proprietaire_id AS auteur,modele AS document FROM sandbox_planches WHERE proprietaire_id=$1 AND id=$2 FOR SHARE"
    : `SELECT r.id AS revision,r.author_id AS auteur,r.document FROM studio_variants v JOIN studio_revisions r ON r.id=v.head_revision_id AND r.variant_id=v.id
       JOIN studio_studies s ON s.id=v.study_id JOIN project_effective_access a ON a.project_id=s.project_id WHERE a.user_id=$1 AND a.can_export AND v.id=$2 FOR SHARE OF v,r,s`;
  return (await requete<{ revision: string; auteur: string; document: unknown }>(sql,[compte,id],tx))[0];
}
// Ce routeur hérite de requireAuth et du cache privé de studio05Router.
scenariosStudio05.get("/scenario-sources/:producteur", async (req,res) => {
  const p = producteurScenario.safeParse(req.params.producteur);
  if (!p.success) return introuvable(res);
  res.json({ sources: await requete(sources[p.data] + " ORDER BY nom,id", [req.user!.id]) });
});
scenariosStudio05.get("/scenario-sources/:producteur/:id", async (req,res) => {
  const p = producteurScenario.safeParse(req.params.producteur);
  if (!p.success) return introuvable(res);
  const source = await ouvrir(p.data,req.user!.id,req.params.id);
  if (!source) return introuvable(res);
  res.json({ revision: source.revision, objets: segmentsScenario(p.data,source.document).map(s => s.id) });
});
scenariosStudio05.post("/studies/:id/scenarios", async (req,res) => {
  const e = choix.safeParse(req.body);
  if (!e.success || !idEtude.safeParse(req.params.id).success) {res.status(400).json({ error:"invalid_input" }); return;}
  const { producteur, sourceId, revisionSource, revisionEtude, objetId } = e.data;
  const compte = req.user!.id;
  const r = await transaction(async tx => {
    const [etude] = await requete("SELECT revision FROM studio05_etudes WHERE id=$1 AND utilisateur_id=$2 AND NOT archivee FOR SHARE",[req.params.id,compte],tx);
    if (!etude) return { code:404, body:{error:"not_found"} };
    const s = await ouvrir(producteur,compte,sourceId,tx);
    if (!s) return { code:404, body:{error:"not_found"} };
    if (s.revision !== revisionSource || etude.revision !== revisionEtude) return {code:409,body:{error:"revision_conflict"}};
    const segment = segmentsScenario(producteur,s.document).find(objet => objet.id === objetId);
    if (!segment) return {code:422,body:{error:"unsupported_geometry"}};
    const cle = [req.params.id,revisionEtude,producteur,sourceId,revisionSource,objetId];
    const [recu] = await requete(`INSERT INTO studio05_scenarios(etude_id,revision_etude,producteur,source_id,revision_source,objet_id,segment,auteur_source)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id`,[...cle,segment,s.auteur],tx);
    const precedent = recu ?? (await requete("SELECT id FROM studio05_scenarios WHERE (etude_id,revision_etude,producteur,source_id,revision_source,objet_id)=($1,$2,$3,$4,$5,$6)",cle,tx))[0];
    return {code:recu ? 201 : 200,body:{id:precedent!.id,segment,revisionEtude,revisionSource}};
  });
  res.status(r.code).json(r.body);
});
scenariosStudio05.get("/studies/:id/scenarios", async (req,res) => {
  if (!idEtude.safeParse(req.params.id).success) return introuvable(res);
  const [etude] = await requete("SELECT id FROM studio05_etudes WHERE id=$1 AND utilisateur_id=$2 AND NOT archivee",[req.params.id,req.user!.id]);
  if (!etude) return introuvable(res);
  const scenarios = await requete(`SELECT l.id,l.revision_etude,l.producteur,l.source_id,l.revision_source,l.objet_id,l.segment,l.auteur_source
    FROM studio05_scenarios l JOIN studio05_etudes e ON e.id=l.etude_id AND e.utilisateur_id=$2 AND NOT e.archivee
    WHERE l.etude_id=$1 AND ((l.producteur='00' AND EXISTS (SELECT 1 FROM sandbox_planches b WHERE b.id=l.source_id AND b.proprietaire_id=$2))
    OR (l.producteur='01' AND EXISTS(SELECT 1 FROM studio_variants v JOIN studio_studies s ON s.id=v.study_id
    JOIN project_effective_access a ON a.project_id=s.project_id WHERE v.id=l.source_id AND a.user_id=$2 AND a.can_export))) ORDER BY l.id`,[req.params.id,req.user!.id]);
  res.json({scenarios});
});
