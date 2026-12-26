/**
 * Acquisition contrôlée (programme « Source universelle », lot SU-5) : activation des sources et plans d'acquisition.
 * Compte connecté (comme tout GeoData) ; chaque décision est prise ici, côté serveur, sur les conditions réelles en base
 * et la fiche approuvée relue — jamais sur ce que le client affirme.
 *
 *   POST   /registre-sources/:id/activation       { cible, couverturePreuve, qualitePreuve, motif }   autoriser-acquisition
 *   DELETE /registre-sources/:id/activation       { motif }                                           autoriser-acquisition
 *   GET    /admin/sources                         (activation, licence, budgets, fiches activables)     autoriser-acquisition
 *   GET    /registre-sources/:id/activation                                                          compte connecté
 *   GET    /acquisitions?source=<id>                                                                 compte connecté
 *   GET    /acquisitions/:id                      (plan, exécutions, provenance)                     compte connecté
 *   POST   /acquisitions                          { source, cible, modalite, aLaDemande, portee, usage, budget, dureeCacheSecondes, versionVisee }
 *                                                                                                    preparer-acquisition
 *   POST   /acquisitions/:id/evaluer                                                                 préparer ou autoriser
 *   POST   /acquisitions/:id/autoriser                                                               autoriser-acquisition
 *   POST   /acquisitions/:id/lancer | /reprendre                                                     preparer-acquisition
 *   POST   /acquisitions/:id/annuler              { motif? }                                         préparer ou autoriser
 *
 * Aucune route n'exécute l'acquisition ni ne sort vers un fournisseur : lancer crée une exécution « en attente », prise par
 * le travailleur d'acquisition du service autorisé à sortir (`geodata-terrain --acquisitions`).
 * Un plan privé n'est visible que de l'espace qui l'a créé (404 pour les autres, GEO 08).
 */
import { Router, type Request, type Response } from "express";
import type { PoolClient } from "pg";
import { LIBELLES_MOTIFS_ACTIVATION, LIBELLES_USAGES, libelleMotifPlan, lireDemandePlan, lireSaisieActivation, motifEcrit, raisonEchecPlan, type Capacite, type MotifPlan } from "@parcours/geodata-model";
import { capacites, erreur, espacePersonnel, porteEncore, requete, transaction } from "../../lib/geodata/acces.js";
import { sourcesAdministrees } from "../../lib/geodata/acquisitions/administration-sources.js";
import { resoudreFiche } from "../../lib/geodata/acquisitions/fiches.js";
import {
  ErreurPlan, SQL_ACTIVATION_COURANTE, activerSource, agirSurPlan, creerPlan, lirePlan, listerPlans, messagesEchec, revoquerActivation, type ActionApi, type LignePlan,
} from "../../lib/geodata/acquisitions/plans.js";

export const acquisitionsRouter = Router();

const ID_SOURCE = /^[A-Za-z0-9._-]{1,120}$/;
const ID_PLAN = /^gdacq_[A-Za-z0-9_-]{1,80}$/;

async function exiger(req: Request, res: Response, ...une: Capacite[]): Promise<boolean> {
  const c = await capacites(req.user!.id);
  if (une.some((x) => c.has(x))) return true;
  erreur(res, 403, "forbidden", une.includes("autoriser-acquisition") && !une.includes("preparer-acquisition")
    ? "Réservé au rôle GeoData « responsable de publication »."
    : une.includes("preparer-acquisition") && !une.includes("autoriser-acquisition") ? "Réservé au rôle GeoData « gestionnaire de données »." : "Réservé aux rôles GeoData de gestion des données ou de publication.");
  return false;
}

/** Rôle relu sous verrou dans la transaction du geste : retiré entre-temps, rien n'est écrit. */
async function porteur(c: PoolClient, req: Request, ...une: Capacite[]): Promise<PoolClient> {
  if (await porteEncore(c, req.user!.id, ...une)) return c;
  throw new ErreurPlan(403, "forbidden", "Rôle GeoData requis pour cette action.");
}

/** Réponse d'un plan : motifs en code et en clair (libellés du modèle). */
const vuePlan = (p: LignePlan, messageEchec?: string | null) => ({
  id: p.id, source: p.source_id, titre: resoudreFiche({ type: p.cible_type, fiche: p.cible_fiche }).titre ?? null, cible: { type: p.cible_type, fiche: p.cible_fiche }, versionVisee: p.version_visee, activation: p.activation_id,
  modalite: p.modalite, aLaDemande: p.a_la_demande, portee: p.portee, usage: p.usage,
  budget: { octets: Number(p.budget_octets), requetes: p.budget_requetes }, dureeCacheSecondes: p.duree_cache_s,
  etat: p.etat, raisonEchec: p.etat === "echoue" ? raisonEchecPlan(messageEchec) : null, motifs: p.motifs, libelles: p.motifs.map((m) => libelleMotifPlan(m as MotifPlan, LIBELLES_USAGES)),
  evalueLe: p.evalue_le, creePar: p.cree_par, creeLe: p.cree_le, autorisePar: p.autorise_par, autoriseLe: p.autorise_le, annulePar: p.annule_par, annuleLe: p.annule_le,
});

function echec(res: Response, e: unknown): void {
  if (e instanceof ErreurPlan) { erreur(res, e.statut, e.code, e.message, e.details); return; }
  throw e;
}

const motifDe = (corps: unknown): string | null => motifEcrit((corps as Record<string, unknown> | undefined)?.["motif"], 3, 2000);

// ——— Activation d'une source ———

acquisitionsRouter.get("/admin/sources", async (req, res) => {
  if (!(await exiger(req, res, "autoriser-acquisition"))) return;
  res.setHeader("Cache-Control", "private, no-store");
  res.json(await transaction((c) => sourcesAdministrees(c), "lecture-coherente"));
});

acquisitionsRouter.get("/registre-sources/:id/activation", async (req, res) => {
  if (!ID_SOURCE.test(req.params.id)) { erreur(res, 404, "source_absente", "Source inconnue."); return; }
  const [a] = await requete<Record<string, unknown>>(SQL_ACTIVATION_COURANTE, [req.params.id]);
  res.json({ activation: a ?? null });
});

acquisitionsRouter.post("/registre-sources/:id/activation", async (req, res) => {
  if (!ID_SOURCE.test(req.params.id)) { erreur(res, 404, "source_absente", "Source inconnue."); return; }
  if (!(await exiger(req, res, "autoriser-acquisition"))) return;
  const s = lireSaisieActivation(req.body);
  if (!s.ok) { erreur(res, 400, "invalid_input", s.motif, { champs: [s.champ] }); return; }
  try {
    const r = await transaction(async (c) => activerSource(await porteur(c, req, "autoriser-acquisition"), req.params.id, s.saisie, req.user!.id, resoudreFiche));
    if (!r.ok) {
      erreur(res, 422, "activation_refusee", "Activation refusée : conditions non vérifiées.", { motifs: r.motifs, libelles: r.motifs.map((m) => LIBELLES_MOTIFS_ACTIVATION[m]) });
      return;
    }
    res.status(201).json({ activation: r.activation });
  } catch (e) { echec(res, e); }
});

acquisitionsRouter.delete("/registre-sources/:id/activation", async (req, res) => {
  if (!ID_SOURCE.test(req.params.id)) { erreur(res, 404, "source_absente", "Source inconnue."); return; }
  if (!(await exiger(req, res, "autoriser-acquisition"))) return;
  const motif = motifDe(req.body);
  if (!motif) { erreur(res, 400, "invalid_input", "Motif de la révocation requis.", { champs: ["motif"] }); return; }
  try {
    res.json({ revocation: await transaction(async (c) => revoquerActivation(await porteur(c, req, "autoriser-acquisition"), req.params.id, motif, req.user!.id)) });
  } catch (e) { echec(res, e); }
});

// ——— Plans ———

acquisitionsRouter.get("/acquisitions", async (req, res) => {
  const source = req.query["source"];
  if (typeof source !== "string" || !ID_SOURCE.test(source)) { erreur(res, 400, "invalid_input", "Paramètre « source » requis.", { champs: ["source"] }); return; }
  const espace = await espacePersonnel(req.user!.id);
  const c = await capacites(req.user!.id);
  const { plans, messages } = await transaction(async (x) => {
    const lus = await listerPlans(x, source, espace.id);
    return { plans: lus, messages: await messagesEchec(x, lus) };
  });
  res.json({
    plans: plans.map((p) => vuePlan(p, messages.get(p.id))),
    // Ce que ce compte peut faire (l'interface s'en sert pour ses boutons ; le serveur contrôle chaque action).
    capacites: { preparer: c.has("preparer-acquisition"), autoriser: c.has("autoriser-acquisition") },
  });
});

acquisitionsRouter.get("/acquisitions/:id", async (req, res) => {
  if (!ID_PLAN.test(req.params.id)) { erreur(res, 404, "not_found", "Plan introuvable."); return; }
  const espace = await espacePersonnel(req.user!.id);
  const r = await transaction((c) => lirePlan(c, req.params.id, espace.id));
  if (!r) { erreur(res, 404, "not_found", "Plan introuvable."); return; }
  // Le message brut d'une exécution peut porter une adresse ou un chemin interne : seule sa raison sort.
  const executions = r.executions.map(({ erreur: message, ...e }) => ({ ...e, raisonEchec: e.etat === "echouee" ? raisonEchecPlan(message) : null }));
  res.json({ plan: vuePlan(r.plan, r.executions.filter((e) => e.etat === "echouee").at(-1)?.erreur), executions, provenance: r.provenance.map(({ details: { erreur: _message, ...details }, ...l }) => ({ ...l, details })) });
});

acquisitionsRouter.post("/acquisitions", async (req, res) => {
  if (!(await exiger(req, res, "preparer-acquisition"))) return;
  const d = lireDemandePlan(req.body);
  if (!d.ok) { erreur(res, 400, "invalid_input", d.motif, { champs: [d.champ] }); return; }
  const espace = await espacePersonnel(req.user!.id);
  try {
    const r = await transaction((c) => creerPlan(c, d.demande, req.user!.id, espace.id, resoudreFiche));
    res.status(201).json({ plan: vuePlan(r.plan), stockage: r.verdict.stockage, droitsRequis: r.verdict.droitsRequis });
  } catch (e) { echec(res, e); }
});

const CAPACITES_ACTION: Readonly<Record<ActionApi, readonly Capacite[]>> = {
  evaluer: ["preparer-acquisition", "autoriser-acquisition"],
  autoriser: ["autoriser-acquisition"],
  lancer: ["preparer-acquisition"],
  reprendre: ["preparer-acquisition"],
  annuler: ["preparer-acquisition", "autoriser-acquisition"],
};

acquisitionsRouter.post("/acquisitions/:id/:action", async (req, res) => {
  const action = req.params.action as ActionApi;
  if (!ID_PLAN.test(req.params.id) || !Object.hasOwn(CAPACITES_ACTION, action)) { erreur(res, 404, "not_found", "Plan ou action introuvable."); return; }
  if (!(await exiger(req, res, ...CAPACITES_ACTION[action]))) return;
  const espace = await espacePersonnel(req.user!.id);
  try {
    const r = await transaction(async (c) => agirSurPlan(await porteur(c, req, ...CAPACITES_ACTION[action]), req.params.id, action, req.user!.id, espace.id, resoudreFiche, motifDe(req.body)));
    res.json({ plan: vuePlan(r.plan), execution: r.executionId, ...(r.verdict ? { stockage: r.verdict.stockage, droitsRequis: r.verdict.droitsRequis } : {}) });
  } catch (e) { echec(res, e); }
});
