/**
 * ECO-L08b (Studio 06) : publications figées des études économiques du compte connecté (migration 0113).
 *
 *   POST /:id/publications             { requestId, revision, scenarios, comparaison, conclusion, limites }
 *                                      → 201 { id, revision, empreinte } (rejeu identique : 200, sinon 409)
 *   GET  /:id/publications             → { publications } : liste, de la plus récente à la plus ancienne ; `refus` dit
 *                                        pourquoi une publication à situation non évaluée ne s'ouvre pas
 *   GET  /:id/publications/:pid        → { id, publieLe, publication, situation, sources }
 *
 * Le serveur compose le rapport depuis la révision demandée (`composerRapport`), calcule l'empreinte SHA-256 de son
 * contenu canonique et le fige (`publierRapport`) : les refus sont ceux du modèle, avec son code. Les droits des
 * sources sont relus à la publication (calcul et stockage du résultat dérivé) et à chaque lecture (consultation).
 * Une étude autonome publie son rapport ; aucune transmission au Parcours n'est faite ici (K5 attend un rattachement
 * à un projet et une autorité de décision). Rien n'est présenté comme validé : examen et diffusion restent « non
 * examiné » et « non diffusé ». Chaque publication est tracée dans le journal d'audit, dans sa transaction.
 */
import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import {
  composerRapport, contenuCanonique, lireEtudeEconomique, publierRapport, situationAffichee, type SituationAffichee,
  canonique, ConventionsEconomiquesSchema, ScenarioEconomiqueSchema, type EtudeEconomique, type PublicationEconomique, type RapportEconomique,
} from "@parcours/domain-model";
import { sanitizeAuditMetadata } from "../lib/audit.js";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { lireSourcesEtude, type SourceEtudeLue } from "../lib/studio06-sources.js";
import { requireAuth } from "../middleware/require-auth.js";
import type { ProjectNeed } from "../lib/owned-project.js";
import { projetPermis } from "./analyse-economique-etudes.js";

export const studio06PublicationsRouter = Router();
studio06PublicationsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio06PublicationsRouter.use(requireAuth);

export const empreinteSha256 = (contenu: string): string => createHash("sha256").update(contenu, "utf8").digest("hex");

const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);
const texte = z.string().max(2000);
const demande = z.strictObject({
  requestId: z.uuid(),
  revision: z.int().positive().max(2147483647),
  scenarios: z.array(z.string().max(200)).min(1).max(50),
  comparaison: z.strictObject({ reference: z.string().max(200), compare: z.string().max(200) }).nullable(),
  conclusion: texte.nullable(),
  limites: z.array(texte).max(50),
});

/** Journal d'audit (`admin.audit_log`), dans la transaction de la publication : jamais de contenu du rapport. */
async function tracer(ex: Executeur, acteur: string, etude: string, metadata: Record<string, unknown>): Promise<void> {
  await ex.query(
    "INSERT INTO admin.audit_log (actor_id, action, target_type, target_id, metadata) VALUES ($1, 'studio06.publication.created', 'studio06_etude', $2, $3::jsonb)",
    [acteur, etude, JSON.stringify(sanitizeAuditMetadata(metadata))],
  );
}

type Resultat =
  | { statut: 201 | 200; id: string; revision: number; empreinte: string }
  | { statut: 404 }
  | { statut: 409 }
  | { statut: 422; code: string; message: string; detail?: Record<string, unknown> };

/**
 * Étude du compte, non archivée, dont le projet de rattachement (s'il y en a un) permet le besoin ; sinon `null`.
 * Une étude rattachée dont le projet n'est plus lisible est introuvable, comme une étude d'un autre compte.
 */
export async function etudeDuCompte(id: string, utilisateur: string, besoin: ProjectNeed): Promise<{ projet: string | null } | null> {
  const [e] = await requete<{ projet_id: string | null }>(
    "SELECT projet_id FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur]);
  return e && (await projetPermis(e.projet_id, utilisateur, besoin)) ? { projet: e.projet_id } : null;
}

const indisponibles = (lues: SourceEtudeLue[]) => lues.filter((s) => !s.disponible).map((s) => ({ id: s.id, motif: s.motif, usage: s.usage }));

studio06PublicationsRouter.post("/:id/publications", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = demande.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Demande de publication invalide.");
  const utilisateur = req.user!.id;
  const d = entree.data;
  if (!(await etudeDuCompte(id, utilisateur, "write"))) return introuvable(res);
  const resultat = await transaction(async (ex): Promise<Resultat> => {
    const [ligne] = await requete<{ document: unknown; projet_id: string | null }>(`
      SELECT v.document, e.projet_id FROM studio06_etudes e
        JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.revision = $3
       WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee
       FOR SHARE OF e`, [id, utilisateur, d.revision], ex);
    // Droit d'écriture sur le projet relu dans la transaction (ECO-L08b-4).
    if (!ligne || !(await projetPermis(ligne.projet_id, utilisateur, "write", ex))) return { statut: 404 };
    const lu = lireEtudeEconomique(ligne.document);
    if (!lu.ok) return { statut: 422, code: "invalid_stored_study", message: "Étude économique enregistrée invalide." };
    const etude: EtudeEconomique = lu.etude;
    const compose = composerRapport(etude, d.revision, d.scenarios, { conclusion: d.conclusion, limites: d.limites }, d.comparaison);
    if (!compose.ok) return { statut: 422, code: compose.refus, message: "Rapport refusé." };
    const empreinte = empreinteSha256(contenuCanonique(compose.rapport));
    const publie = publierRapport(etude, compose.rapport, id, empreinte, empreinteSha256);
    if (!publie.ok) return { statut: 422, code: publie.refus, message: "Publication refusée." };
    const { rapport, cles } = publie.publication;

    const rejouer = async (): Promise<Resultat | null> => {
      const [rejeu] = await requete<{ id: string; revision: number; empreinte: string }>(
        "SELECT id, revision, empreinte FROM studio06_publications WHERE etude_id = $1 AND requete_id = $2", [id, d.requestId], ex);
      if (!rejeu) return null;
      return rejeu.revision === d.revision && rejeu.empreinte === empreinte
        ? { statut: 200, id: String(rejeu.id), revision: rejeu.revision, empreinte } : { statut: 409 };
    };
    const rejeu = await rejouer();
    if (rejeu) return rejeu;

    // Résultats dérivés des sources : leur calcul et leur conservation doivent être permis à la publication.
    for (const usage of ["calcul", "stockage"] as const) {
      const refus = indisponibles(await lireSourcesEtude(ex, utilisateur, etude.sources, usage));
      if (refus.length) return {
        statut: 422, code: "source_reference_unavailable", message: "Une source de l’étude n’est pas disponible pour la publication.", detail: { sources: refus },
      };
    }
    const [nouvelle] = await requete<{ id: string }>(`
      INSERT INTO studio06_publications (etude_id, revision, requete_id, empreinte, scenarios, cles, rapport)
      VALUES ($1, $2, $3, $4, $5::text[], $6::jsonb, $7::jsonb)
      ON CONFLICT (etude_id, requete_id) DO NOTHING RETURNING id`,
    [id, d.revision, d.requestId, empreinte, d.scenarios, JSON.stringify(cles), JSON.stringify(rapport)], ex);
    // Même demande publiée entre-temps par une requête concurrente : traitée comme un rejeu (200 si identique, sinon 409).
    if (!nouvelle) return (await rejouer()) ?? { statut: 409 };
    await tracer(ex, utilisateur, id, { publication: String(nouvelle.id), revision: d.revision, empreinte, scenarios: d.scenarios });
    return { statut: 201, id: String(nouvelle.id), revision: d.revision, empreinte };
  });
  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === 409) return erreur(res, 409, "request_conflict", "Cette demande de publication a déjà été utilisée.");
  if (resultat.statut === 422) return erreur(res, 422, resultat.code, resultat.message, resultat.detail);
  res.status(resultat.statut).json({ id: resultat.id, revision: resultat.revision, empreinte: resultat.empreinte });
});

// 0113 garantit la cardinalité du tableau JSON, pas la forme des clés écrites par publierRapport.
const clesFigees = z.array(z.strictObject({ scenario: z.string(), cle: z.string() })).min(1);
const entreesCalcul = z.strictObject({
  conventions: ConventionsEconomiquesSchema,
  methode: z.strictObject({ id: z.string().min(1), version: z.string().min(1) }),
  scenario: ScenarioEconomiqueSchema,
});
type LigneFigee = {
  revision: number; tete: number; empreinte: string; rapport: RapportEconomique; publie_le: string; etude_publiee: unknown; etude_tete: unknown;
};

/** Publication relue avec l'étude publiée et l'étude actuelle ; absente si l'étude n'est plus celle du compte. */
async function lireLigneFigee(id: string, pid: string, utilisateur: string): Promise<LigneFigee | undefined> {
  const [ligne] = await requete<LigneFigee>(`
    SELECT p.revision, e.revision AS tete, p.empreinte, p.rapport, p.publie_le, vp.document AS etude_publiee, vt.document AS etude_tete
      FROM studio06_publications p
      JOIN studio06_etudes e ON e.id = p.etude_id
      JOIN studio06_etudes_versions vp ON vp.etude_id = p.etude_id AND vp.revision = p.revision
      JOIN studio06_etudes_versions vt ON vt.etude_id = e.id AND vt.revision = e.revision
     WHERE p.id = $1 AND p.etude_id = $2 AND e.utilisateur_id = $3 AND NOT e.archivee`, [pid, id, utilisateur]);
  return ligne;
}

type RefusOuverture = "etude-publiee-illisible" | "rapport-illisible";
/** Relecture de l'empreinte : un rapport stocké qui ne correspond plus à son empreinte n'est pas servi. */
function relireFigee(id: string, ligne: LigneFigee): { publication: PublicationEconomique } | { refus: RefusOuverture } {
  const publiee = lireEtudeEconomique(ligne.etude_publiee);
  if (!publiee.ok) return { refus: "etude-publiee-illisible" };
  const fige = publierRapport(publiee.etude, ligne.rapport, id, ligne.empreinte, empreinteSha256);
  return fige.ok ? { publication: fige.publication } : { refus: "rapport-illisible" };
}

studio06PublicationsRouter.get("/:id/publications", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const utilisateur = req.user!.id;
  if (!(await etudeDuCompte(id, utilisateur, "read"))) return introuvable(res);
  const publications = await requete<{ id: string; revision: number; empreinte: string; scenarios: string[]; publie_le: string; cles: unknown }>(
    "SELECT id, revision, empreinte, scenarios, publie_le, cles FROM studio06_publications WHERE etude_id = $1 ORDER BY id DESC", [id]);
  // L08c : situation de chaque publication face à la tête (ECO-A18), calculée sur ses clés figées, sans relire le rapport.
  const [tete] = await requete<{ revision: number; document: unknown }>(`
    SELECT e.revision, v.document FROM studio06_etudes e
      JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.revision = e.revision WHERE e.id = $1`, [id]);
  const lue = tete ? lireEtudeEconomique(tete.document) : null;
  const etudeTete = lue?.ok ? lue.etude : null;
  // STU-365 : chaque ligne se juge seule. Des clés illisibles ou qui ne sont pas celles de la sélection publiée laissent
  // la situation de cette ligne « non évaluée », jamais « modifiée » à tort, et jamais toute la liste en erreur.
  const situationDe = (p: (typeof publications)[number]): SituationAffichee => {
    const affichee = situationAffichee({ cles: p.cles, etudeRevision: p.revision }, etudeTete, tete?.revision ?? p.revision);
    if (affichee.etat === "non-evaluee") return affichee;
    const illisible = { etat: "non-evaluee", motif: "publication-illisible" } as const;
    try {
      const cles = clesFigees.parse(p.cles);
      // L'ordre est celui de la sélection publiée, même si des scénarios ont disparu de la tête.
      if (cles.length !== p.scenarios.length || new Set(p.scenarios).size !== cles.length
        || cles.some((c, i) => c.scenario !== p.scenarios[i])) return illisible;
      if (affichee.etat === "revision-posterieure") {
        // Les clés identiques à celles recalculées sont déjà canoniques. Une différence peut aussi
        // provenir d'une clé illisible, sans modification ni retrait réel du scénario.
        const differentes = new Set([...affichee.scenariosModifies, ...affichee.scenariosRetires]);
        for (const { scenario, cle } of cles) {
          if (!differentes.has(scenario)) continue;
          const entrees = entreesCalcul.parse(JSON.parse(cle));
          if (entrees.scenario.id !== scenario || canonique(entrees) !== cle) return illisible;
        }
      }
      return affichee;
    } catch {
      return illisible;
    }
  };
  const lignes = [];
  for (const p of publications) {
    const pid = String(p.id);
    // Seule une situation non évaluée fait relire le rapport, pour dire s'il s'ouvre.
    const situation = situationDe(p);
    const ligne = situation.etat === "non-evaluee" ? await lireLigneFigee(id, pid, utilisateur) : undefined;
    const relue = ligne && relireFigee(id, ligne);
    lignes.push({
      id: pid, revision: p.revision, empreinte: p.empreinte, scenarios: p.scenarios, publieLe: p.publie_le, situation,
      refus: relue && "refus" in relue ? relue.refus : null,
    });
  }
  res.json({ publications: lignes });
});

studio06PublicationsRouter.get("/:id/publications/:pid", async (req, res) => {
  const { id, pid } = req.params;
  if (!idValide(id) || !idValide(pid)) return introuvable(res);
  const utilisateur = req.user!.id;
  if (!(await etudeDuCompte(id, utilisateur, "read"))) return introuvable(res);
  const ligne = await lireLigneFigee(id, pid, utilisateur);
  if (!ligne) return introuvable(res);
  const relue = relireFigee(id, ligne);
  if ("refus" in relue) return relue.refus === "etude-publiee-illisible"
    ? erreur(res, 422, "invalid_stored_study", "Étude économique enregistrée invalide.")
    : erreur(res, 422, "invalid_stored_publication", "Publication enregistrée invalide.");
  // Une étude actuelle illisible n'empêche pas de relire une publication figée : sa situation est non évaluée.
  const tete = lireEtudeEconomique(ligne.etude_tete);
  // Droits relus à la lecture : une source devenue indisponible reste listée avec son motif.
  const sources = await transaction((ex) => lireSourcesEtude(ex, utilisateur, ligne.rapport.sources, "consultation"));
  // Revue D #881 (concept §9) : le rapport reste figé en base, mais sa lecture est requalifiée. Si une source n'est plus
  // disponible, seules les références de la publication sont servies (empreinte, clés, révision), avec le motif.
  const retirees = sources.filter((x) => !x.disponible).map((x) => x.id);
  // Projection explicite (2e lecture de D) : ni rapport ni clés de calcul (elles sérialisent scénarios et valeurs).
  const pub = relue.publication;
  const references = { format: pub.format, etude: pub.etude, etudeRevision: pub.etudeRevision, rattachement: pub.rattachement, empreinte: pub.empreinte };
  res.json({
    id: pid, publieLe: ligne.publie_le,
    publication: retirees.length ? references : pub,
    usage: retirees.length ? { etat: "suspendu", motif: "source_indisponible", sources: retirees } : { etat: "permis" },
    situation: situationAffichee({ cles: pub.cles, etudeRevision: pub.etudeRevision }, tete.ok ? tete.etude : null, ligne.tete), sources,
  });
});
