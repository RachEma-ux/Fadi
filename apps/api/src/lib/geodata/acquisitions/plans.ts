/**
 * Plans d'acquisition contrôlée (lot SU-5) : activation des sources, création, évaluation, autorisation, lancement,
 * reprise, annulation et lecture des plans, en base. La décision est toujours prise ici, côté serveur, par la porte du
 * modèle (`evaluerPlan`, qui reprend la porte de SU-1) évaluée sur les conditions **réelles** lues en base et sur la fiche
 * approuvée **relue** ; rien de ce que le client envoie ne tient lieu de condition.
 *
 * Aucun réseau : lancer un plan crée seulement une exécution « en attente », prise par le travailleur d'acquisition
 * (`execution.ts`), qui tourne dans le service autorisé à sortir (jamais dans l'API).
 * Ce module n'ouvre aucun pool : il travaille dans la transaction de l'appelant. Requêtes écrites en entier (BD-2.5).
 */
import {
  conditionsActivees, conditionsDeSource, droitsComplets, evaluerPlan, lireDroits, motifsActivation, transitionPlan,
  type ActionPlan, type ConditionsSource, type DemandePlan, type EtatPlan, type MotifPlan, type SaisieActivation, type TypeCible, type Usage, type VerdictPlan,
} from "@parcours/geodata-model";
import { preuvesPrix, qualifierPrix } from "../prix/qualification.js";
import { lireEligibiliteFournisseur, verifierCouvertureFournisseur } from "../fournisseurs.js";
import { newId } from "../../ids.js";
import type { Executeur } from "../archive-fichiers.js";
import type { Resolveur } from "./fiches.js";

/** Refus motivé d'une opération de plan (statut HTTP, code, message, détails). */
export class ErreurPlan extends Error {
  constructor(readonly statut: number, readonly code: string, message: string, readonly details: Record<string, unknown> = {}) { super(message); }
}

export interface LignePlan {
  id: string; source_id: string; activation_id: string | null; espace_id: string | null; espace_fournisseur_id?: string | null; pays_fournisseur?: string | null; unite_fournisseur?: string | null; rang_fournisseur?: number | null;
  cible_type: TypeCible; cible_fiche: string; version_visee: string | null;
  modalite: DemandePlan["modalite"]; a_la_demande: boolean; portee: DemandePlan["portee"]; usage: Usage;
  budget_octets: number; budget_requetes: number; duree_cache_s: number | null;
  etat: EtatPlan; motifs: string[]; evalue_le: string | null;
  cree_par: string | null; cree_le: string; autorise_par: string | null; autorise_le: string | null; annule_par: string | null; annule_le: string | null; maj_le: string;
}

function visibleDansEspace(plan: LignePlan, espaceId: string): boolean {
  return (plan.espace_id === null || plan.espace_id === espaceId)
    && (plan.espace_fournisseur_id == null || plan.espace_fournisseur_id === espaceId);
}

// Requêtes écrites en entier, sans fragment interpolé (garde BD-2.5).
export const SQL_PLAN = `SELECT id, source_id, activation_id, espace_id, espace_fournisseur_id, pays_fournisseur, unite_fournisseur, rang_fournisseur, cible_type, cible_fiche, version_visee, modalite, a_la_demande, portee, usage,
  budget_octets::float8 AS budget_octets, budget_requetes, duree_cache_s, etat, motifs, evalue_le, cree_par, cree_le, autorise_par, autorise_le,
  annule_par, annule_le, maj_le
  FROM geodata_acquisitions_plans WHERE id = $1`;
export const SQL_PLAN_VERROU = `SELECT id, source_id, activation_id, espace_id, espace_fournisseur_id, pays_fournisseur, unite_fournisseur, rang_fournisseur, cible_type, cible_fiche, version_visee, modalite, a_la_demande, portee, usage,
  budget_octets::float8 AS budget_octets, budget_requetes, duree_cache_s, etat, motifs, evalue_le, cree_par, cree_le, autorise_par, autorise_le,
  annule_par, annule_le, maj_le
  FROM geodata_acquisitions_plans WHERE id = $1 FOR UPDATE`;
/** La portée du stockage et celle des préférences fournisseur doivent toutes deux permettre la consultation. */
export const SQL_PLANS_SOURCE = `SELECT id, source_id, activation_id, espace_id, espace_fournisseur_id, pays_fournisseur, unite_fournisseur, rang_fournisseur, cible_type, cible_fiche, version_visee, modalite, a_la_demande, portee, usage,
  budget_octets::float8 AS budget_octets, budget_requetes, duree_cache_s, etat, motifs, evalue_le, cree_par, cree_le, autorise_par, autorise_le,
  annule_par, annule_le, maj_le
  FROM geodata_acquisitions_plans WHERE source_id = $1 AND (espace_id IS NULL OR espace_id = $2)
    AND (espace_fournisseur_id IS NULL OR espace_fournisseur_id = $2) ORDER BY cree_le DESC, id LIMIT 50`;

export const SQL_CONDITIONS = `SELECT s.id, s.autorisation_exploitation, s.verification_connecteur, s.couverture_effective, s.droits,
    a.id AS activation_id, a.version_ref, a.droits AS activation_droits, (a.qualite_preuve IS NOT NULL) AS qualite_evaluee,
    a.cible_type AS activation_cible_type, a.cible_fiche AS activation_cible_fiche, a.decide_le AS activation_decide_le
  FROM geodata_registre_sources s
  LEFT JOIN geodata_acquisitions_activations a ON a.source_id = s.id AND a.revoque_le IS NULL
  WHERE s.id = $1 AND s.retire_le IS NULL`;

interface LigneConditions {
  id: string; autorisation_exploitation: boolean; verification_connecteur: string; couverture_effective: string; droits: unknown;
  activation_id: string | null; version_ref: string | null; activation_droits: unknown; qualite_evaluee: boolean;
  activation_cible_type: TypeCible | null; activation_cible_fiche: string | null; activation_decide_le: string | null;
}

export interface ConditionsEnBase {
  readonly conditions: ConditionsSource;
  readonly activation: { readonly id: string; readonly cible: { type: TypeCible; fiche: string }; readonly versionRef: string; readonly decideLe: string } | null;
}

/** Conditions réelles d'une source : registre documentaire + activation courante (null si la source n'existe pas). */
export async function conditionsEnBase(ex: Executeur, sourceId: string): Promise<ConditionsEnBase | null> {
  const [l] = (await ex.query<LigneConditions>(SQL_CONDITIONS, [sourceId])).rows;
  if (!l) return null;
  const registre = conditionsDeSource({ autorisationExploitation: l.autorisation_exploitation, verificationConnecteur: l.verification_connecteur, couvertureEffective: l.couverture_effective, droits: lireDroits(l.droits) });
  const activation = l.activation_id ? { versionRef: l.version_ref!, droits: lireDroits(l.activation_droits), qualiteEvaluee: l.qualite_evaluee } : null;
  return {
    conditions: conditionsActivees(registre, activation),
    activation: l.activation_id ? { id: l.activation_id, cible: { type: l.activation_cible_type!, fiche: l.activation_cible_fiche! }, versionRef: l.version_ref!, decideLe: l.activation_decide_le! } : null,
  };
}

export const demandeDe = (p: LignePlan): DemandePlan => ({
  sourceId: p.source_id, ...(p.pays_fournisseur ? { pays: p.pays_fournisseur } : {}),
  ...(p.unite_fournisseur ? { unite: { code: p.unite_fournisseur, rang: p.rang_fournisseur ?? null } } : {}), cible: { type: p.cible_type, fiche: p.cible_fiche }, modalite: p.modalite, aLaDemande: p.a_la_demande, portee: p.portee, usage: p.usage,
  budget: { octets: Number(p.budget_octets), requetes: p.budget_requetes }, dureeCacheSecondes: p.duree_cache_s, versionVisee: p.version_visee,
});

const SOURCE_RETIREE: ConditionsSource = { sourceActive: false, versionId: null, connecteurVerifie: false, couvertureVerifiee: false, qualiteVerifiee: false, droits: {} };

/** Une fiche de prix sans rattachement unique reste fermée, même après activation. */
async function droitsDeLaFiche(ex: Executeur, nom: string, fiche: ReturnType<Resolveur>) {
  if (!fiche.prix) return fiche;
  const lignes = await preuvesPrix(ex, { fiche: nom });
  const p = lignes[0];
  const q = lignes.length === 1 && p && fiche.empreinteFiche
    ? qualifierPrix(p, "agregat-publie", fiche.empreinteFiche) : null;
  return { ...fiche, droits: q?.ok ? q.droits : lireDroits(null) };
}

/** Porte du plan sur les conditions réelles et la fiche relue maintenant. */
export async function evaluerEnBase(ex: Executeur, d: DemandePlan, resoudre: Resolveur,
  espaceFournisseur?: { id: string; exige: boolean },
): Promise<VerdictPlan & { activationId: string | null; espaceFournisseurId: string | null }> {
  const cb = await conditionsEnBase(ex, d.sourceId);
  const fiche = await droitsDeLaFiche(ex, d.cible.fiche, resoudre(d.cible));
  const verdict = evaluerPlan(cb?.conditions ?? SOURCE_RETIREE, d, fiche);
  const offre = espaceFournisseur ? await lireEligibiliteFournisseur(ex, d, espaceFournisseur.id) : null;
  const controle = !!(offre?.liee || espaceFournisseur?.exige);
  const motifs: MotifPlan[] = [...verdict.motifs];
  if (fiche.prix) {
    for (const u of verdict.droitsRequis) {
      const motif = `droit:${u}` as const;
      if (fiche.droits[u] !== "autorise" && !motifs.includes(motif)) motifs.push(motif);
    }
  }
  if (controle && !offre?.autorisee) motifs.push("preference-fournisseur");
  if (controle && !(await verifierCouvertureFournisseur(ex, d))) motifs.push("couverture-fournisseur");
  return {
    ...verdict, activationId: cb?.activation?.id ?? null, espaceFournisseurId: controle ? espaceFournisseur?.id ?? null : null,
    admissible: motifs.length === 0, motifs,
  };
}

/** Provenance (ajout seul) : qui, quoi, fiche, adresse construite depuis la fiche approuvée, empreinte. */
export async function provenance(
  ex: Executeur, planId: string, action: string, acteur: string | null,
  o: { readonly executionId?: string | null; readonly fiche?: string | null; readonly adresse?: string | null; readonly empreinte?: string | null; readonly details?: Record<string, unknown> } = {},
): Promise<void> {
  await ex.query(
    "INSERT INTO geodata_acquisitions_provenance (plan_id, execution_id, acteur_id, action, fiche, adresse, empreinte, details) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    [planId, o.executionId ?? null, acteur, action, o.fiche ?? null, o.adresse ?? null, o.empreinte ?? null, JSON.stringify(o.details ?? {})],
  );
}

/** Journal GeoData (sans coordonnée, secret ni contenu de fichier). */
export async function journaliser(ex: Executeur, acteur: string | null, action: string, ressource: string | null, resultat: "succes" | "refus" | "echec", details: Record<string, unknown>): Promise<void> {
  await ex.query("INSERT INTO geodata_journal (acteur_id, action, ressource, resultat, details) VALUES ($1, $2, $3, $4, $5)", [acteur, action, ressource, resultat, JSON.stringify(details)]);
}

// ——— Activation d'une source ———

export const SQL_SOURCE_EXISTE = "SELECT id FROM geodata_registre_sources WHERE id = $1 AND retire_le IS NULL";
export const SQL_ACTIVATION_COURANTE = `SELECT id, source_id, cible_type, cible_fiche, version_ref, droits, couverture_preuve, qualite_preuve, motif, decide_par, decide_le
  FROM geodata_acquisitions_activations WHERE source_id = $1 AND revoque_le IS NULL`;

/**
 * Active une source : décision d'un responsable de publication (contrôlé par la route), rattachée à une fiche approuvée
 * relue — droits relus dans la fiche, jamais saisis ; usage commercial et consultation autorisés par la fiche exigés.
 * Refus motivé et journalisé (renvoyé, non levé : le journal du refus est validé) ; une source déjà activée doit d'abord
 * être révoquée.
 */
export async function activerSource(ex: Executeur, sourceId: string, s: SaisieActivation, acteur: string, resoudre: Resolveur) {
  if (!(await ex.query(SQL_SOURCE_EXISTE, [sourceId])).rows.length) throw new ErreurPlan(404, "source_absente", "Source inconnue.");
  await ex.query("SELECT pg_advisory_xact_lock(hashtext('geodata_acquisition_activation:' || $1))", [sourceId]);
  if ((await ex.query(SQL_ACTIVATION_COURANTE, [sourceId])).rows.length) throw new ErreurPlan(409, "deja_activee", "Source déjà activée : révoquer l'activation courante avant d'en décider une autre.");
  const fiche = await droitsDeLaFiche(ex, s.cible.fiche, resoudre(s.cible));
  const motifs = motifsActivation(fiche);
  if (motifs.length) {
    // Refus consigné (la transaction de l'appelant est validée : le refus reste au journal).
    await journaliser(ex, acteur, "acquisition.source.activation", sourceId, "refus", { fiche: s.cible, motifs });
    return { ok: false as const, motifs };
  }
  const id = newId("gdact");
  const droits = droitsComplets(fiche.droits);
  await ex.query(
    `INSERT INTO geodata_acquisitions_activations (id, source_id, cible_type, cible_fiche, version_ref, empreinte_fiche, droits, couverture_preuve, qualite_preuve, motif, decide_par)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [id, sourceId, s.cible.type, s.cible.fiche, fiche.versionRef, fiche.empreinteFiche, JSON.stringify(droits), s.couverturePreuve.trim(), s.qualitePreuve?.trim() ?? null, s.motif.trim(), acteur],
  );
  await journaliser(ex, acteur, "acquisition.source.activation", sourceId, "succes", { activation: id, fiche: s.cible, versionRef: fiche.versionRef, qualiteEvaluee: s.qualitePreuve !== null, motif: s.motif.trim() });
  return { ok: true as const, activation: { id, sourceId, cible: s.cible, versionRef: fiche.versionRef, droits, qualiteEvaluee: s.qualitePreuve !== null } };
}

/** Révoque l'activation courante (rien n'est effacé) ; les plans se réévaluent et sont refusés à leur prochaine action. */
export async function revoquerActivation(ex: Executeur, sourceId: string, motif: string, acteur: string) {
  const r = await ex.query<{ id: string }>(
    "UPDATE geodata_acquisitions_activations SET revoque_par = $2, revoque_le = now(), motif_revocation = $3 WHERE source_id = $1 AND revoque_le IS NULL RETURNING id",
    [sourceId, acteur, motif.trim()],
  );
  const [a] = r.rows;
  if (!a) throw new ErreurPlan(404, "activation_absente", "Aucune activation courante pour cette source.");
  await journaliser(ex, acteur, "acquisition.source.revocation", sourceId, "succes", { activation: a.id, motif: motif.trim() });
  return { id: a.id };
}

// ——— Plans ———

/** Crée un plan en brouillon, puis l'évalue aussitôt (brouillon admissible ou refusé avec tous ses motifs). */
export async function creerPlan(ex: Executeur, d: DemandePlan, acteur: string, espaceId: string, resoudre: Resolveur): Promise<{ plan: LignePlan; verdict: VerdictPlan }> {
  if (!(await ex.query(SQL_SOURCE_EXISTE, [d.sourceId])).rows.length) throw new ErreurPlan(404, "source_absente", "Source inconnue.");
  const id = newId("gdacq");
  const verdict = await evaluerEnBase(ex, d, resoudre, { id: espaceId, exige: false });
  const etat = transitionPlan("brouillon", "evaluer", verdict.admissible);
  if (!etat.ok) throw new ErreurPlan(409, "transition_refusee", etat.motif);
  await ex.query(
    `INSERT INTO geodata_acquisitions_plans (id, source_id, activation_id, espace_id, cible_type, cible_fiche, version_visee, modalite, a_la_demande, portee, usage,
       budget_octets, budget_requetes, duree_cache_s, etat, motifs, evalue_le, cree_par, espace_fournisseur_id, pays_fournisseur, unite_fournisseur, rang_fournisseur)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, now(), $17, $18, $19, $20, $21)`,
    [id, d.sourceId, verdict.activationId, d.portee === "privee" ? espaceId : null, d.cible.type, d.cible.fiche, d.versionVisee, d.modalite, d.aLaDemande, d.portee, d.usage,
      d.budget.octets, d.budget.requetes, d.dureeCacheSecondes, etat.etat, verdict.motifs, acteur, verdict.espaceFournisseurId, verdict.espaceFournisseurId ? d.pays ?? null : null,
      verdict.espaceFournisseurId ? d.unite?.code ?? null : null, verdict.espaceFournisseurId ? d.unite?.rang ?? null : null],
  );
  await provenance(ex, id, "plan.cree", acteur, { fiche: d.cible.fiche, details: { modalite: d.modalite, aLaDemande: d.aLaDemande, portee: d.portee, usage: d.usage, budget: d.budget, dureeCacheSecondes: d.dureeCacheSecondes } });
  await provenance(ex, id, "plan.evalue", acteur, { details: { admissible: verdict.admissible, motifs: verdict.motifs } });
  await journaliser(ex, acteur, "acquisition.plan.creation", id, verdict.admissible ? "succes" : "refus", { source: d.sourceId, motifs: verdict.motifs });
  const [plan] = (await ex.query<LignePlan>(SQL_PLAN, [id])).rows;
  return { plan: plan!, verdict };
}

/** Actions demandées par l'API (terminer et échouer appartiennent au travailleur). */
export type ActionApi = Extract<ActionPlan, "evaluer" | "autoriser" | "lancer" | "reprendre" | "annuler">;

/**
 * Applique une action à un plan, sous verrou de ligne : la porte est **réévaluée** pour évaluer, autoriser, lancer et
 * reprendre (une condition qui ne tient plus mène à « refusé ») ; lancer ou reprendre crée l'exécution suivante (tentative
 * n + 1, une seule active par plan) ; annuler annule l'exécution en attente.
 */
export async function agirSurPlan(ex: Executeur, planId: string, action: ActionApi, acteur: string, espaceId: string, resoudre: Resolveur, motif: string | null = null): Promise<{ plan: LignePlan; verdict: VerdictPlan | null; executionId: string | null }> {
  const [p] = (await ex.query<LignePlan>(SQL_PLAN_VERROU, [planId])).rows;
  if (!p || !visibleDansEspace(p, espaceId)) throw new ErreurPlan(404, "not_found", "Plan introuvable.");
  const reevalue = action !== "annuler";
  const verdict = reevalue ? await evaluerEnBase(ex, demandeDe(p), resoudre, p.espace_fournisseur_id ? { id: p.espace_fournisseur_id, exige: true } : undefined) : null;
  const t = transitionPlan(p.etat, action, verdict?.admissible ?? true);
  if (!t.ok) throw new ErreurPlan(409, "transition_refusee", t.motif, { etat: p.etat });
  const motifs: readonly MotifPlan[] | null = verdict ? verdict.motifs : null;
  await ex.query(
    `UPDATE geodata_acquisitions_plans SET etat = $2,
       motifs = coalesce($3::text[], motifs), evalue_le = CASE WHEN $3::text[] IS NULL THEN evalue_le ELSE now() END,
       activation_id = CASE WHEN $4::boolean THEN $5 ELSE activation_id END,
       autorise_par = CASE WHEN $2 = 'autorise' THEN $6 ELSE autorise_par END, autorise_le = CASE WHEN $2 = 'autorise' THEN now() ELSE autorise_le END,
       annule_par = CASE WHEN $2 = 'annule' THEN $6 ELSE annule_par END, annule_le = CASE WHEN $2 = 'annule' THEN now() ELSE annule_le END,
       maj_le = now()
     WHERE id = $1`,
    [p.id, t.etat, motifs, verdict !== null, verdict?.activationId ?? null, acteur],
  );
  let executionId: string | null = null;
  if (t.etat === "en-cours") {
    executionId = newId("gdexe");
    await ex.query(
      `INSERT INTO geodata_acquisitions_executions (id, plan_id, tentative, lance_par)
       SELECT $1, $2, coalesce(max(tentative), 0) + 1, $3 FROM geodata_acquisitions_executions WHERE plan_id = $2`,
      [executionId, p.id, acteur],
    );
  }
  if (t.etat === "annule") {
    await ex.query("UPDATE geodata_acquisitions_executions SET etat = 'annulee', termine_le = now(), erreur = 'Plan annulé avant la prise par le travailleur.' WHERE plan_id = $1 AND etat = 'en-attente'", [p.id]);
  }
  await provenance(ex, p.id, `plan.${action}`, acteur, { executionId, details: { de: p.etat, vers: t.etat, ...(motifs ? { motifs } : {}), ...(motif ? { motif } : {}) } });
  await journaliser(ex, acteur, `acquisition.plan.${action}`, p.id, t.etat === "refuse" ? "refus" : "succes", { de: p.etat, vers: t.etat, ...(motifs ? { motifs } : {}) });
  const [plan] = (await ex.query<LignePlan>(SQL_PLAN, [p.id])).rows;
  return { plan: plan!, verdict, executionId };
}

export const SQL_EXECUTIONS_PLAN = `SELECT id, tentative, etat, cree_le, demarre_le, termine_le, stockage, octets::float8 AS octets, requetes, empreinte, ressource, resultat, erreur
  FROM geodata_acquisitions_executions WHERE plan_id = $1 ORDER BY tentative`;
export const SQL_PROVENANCE_PLAN = `SELECT id::text AS id, execution_id, acteur_id, action, quand, fiche, adresse, empreinte, details
  FROM geodata_acquisitions_provenance WHERE plan_id = $1 ORDER BY id`;

/** Plan visible du demandeur (commun, ou privé de son espace), avec ses exécutions et sa provenance ; sinon null. */
export async function lirePlan(ex: Executeur, planId: string, espaceId: string) {
  const [p] = (await ex.query<LignePlan>(SQL_PLAN, [planId])).rows;
  if (!p || !visibleDansEspace(p, espaceId)) return null;
  const executions = (await ex.query(SQL_EXECUTIONS_PLAN, [p.id])).rows;
  const journal = (await ex.query(SQL_PROVENANCE_PLAN, [p.id])).rows;
  return { plan: p, executions, provenance: journal };
}

/** Message de la dernière exécution échouée de chaque plan échoué : interne, à passer par `raisonEchecPlan` avant de sortir. */
export async function messagesEchec(ex: Executeur, plans: readonly LignePlan[]): Promise<Map<string, string | null>> {
  const ids = plans.filter((p) => p.etat === "echoue").map((p) => p.id);
  if (!ids.length) return new Map();
  const { rows } = await ex.query<{ plan_id: string; erreur: string | null }>(
    `SELECT DISTINCT ON (plan_id) plan_id, erreur FROM geodata_acquisitions_executions
      WHERE plan_id = ANY($1::text[]) AND etat = 'echouee' ORDER BY plan_id, tentative DESC`, [ids]);
  return new Map(rows.map((l) => [l.plan_id, l.erreur]));
}

export async function listerPlans(ex: Executeur, sourceId: string, espaceId: string): Promise<LignePlan[]> {
  return (await ex.query<LignePlan>(SQL_PLANS_SOURCE, [sourceId, espaceId])).rows;
}
