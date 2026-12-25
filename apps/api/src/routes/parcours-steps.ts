/**
 * Module Parcours — les 21 étapes d'un projet : lecture, formulaire métier,
 * statut (« Marquer terminée »), arbitrages Harmonie, actualisation des
 * propositions et rapports. Monté sous `/projects/:projectId/steps` ;
 * l'autorisation par projet est vérifiée ici à chaque appel (jamais
 * seulement « connecté »).
 *
 * Le serveur fait autorité : les clés de formulaire acceptées sont celles
 * du schéma de l'étape, les valeurs sont typées, et les règles Harmonie
 * (`decideHarmonieProposal`, péremption « À réexaminer ») s'exécutent ici,
 * pas seulement dans l'interface.
 */
import { Router, type Request, type Response } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  HarmonieError,
  siteElevationFromPoints,
  decideHarmonieProposal,
  harmonieReportFileName,
  isDecisionChoice,
  regenerateHarmonieStep,
  validateSiteObservations,
  type ChampSite,
  type HarmonieProposalStatus,
  type MotifUniteParcelle,
  type ParcoursFieldValue,
  type ParcoursStepContent,
  type ParcoursStepDefinition,
  type ParcoursStepStatus,
  type SiteObservations,
  cibleDocument,
  contenuDepuisEtape01,
  DEFAULT_SITE_OBSERVATIONS,
  validerContenuSite,
} from "@parcours/domain-model";
import { creerSite, lireSite, listerSites, sauvegarderSite, type SiteLu } from "../lib/sites/depot.js";
import { dansLeProjet, ouvertureRetirable, ouvrirSiteDansProjet, revenirAvantOuverture, type RefusOuverture } from "../lib/sites/ouvrir-dans-projet.js";
import { loadSiteParcelPourSiteProjet } from "../lib/site-context.js";
import { db } from "../db/client.js";
import { projectSteps, projects } from "../db/schema.js";
import { requireAuth } from "../middleware/require-auth.js";
import { EMPTY_STEP_CONTENT, PARCOURS_STEPS, parcoursStepDefinition } from "../data/parcours.js";
import { accessAllows, projectOr404 } from "../lib/owned-project.js";
import { POSITION_MASQUEE } from "../lib/position-projet.js";
import { recordProducedDocument, stepReportHash, synthesisHash } from "../lib/documents.js";
import { computationFor, harmonieReport, loadStepContext, stepView, withRows } from "../lib/step-context.js";
import { loadStepRows, upsertStep, lockProject, type Tx } from "../lib/step-rows.js";
import { stepFilesRouter } from "./step-files.js";

export const parcoursStepsRouter = Router({ mergeParams: true });
parcoursStepsRouter.use(requireAuth);
// Sources de l'étape (pièces jointes) : module Projets et sources, monté par étape.
parcoursStepsRouter.use("/:stepNumber/files", stepFilesRouter);

function stepOr404(raw: string, res: Response): ParcoursStepDefinition | null {
  const number = Number(raw);
  const def = Number.isInteger(number) ? parcoursStepDefinition(number) : null;
  if (!def) res.status(404).json({ error: "not_found" });
  return def;
}

parcoursStepsRouter.get("/", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  const ctx = await loadStepContext(db, project);
  res.json(PARCOURS_STEPS.map((def) => stepView(def, ctx)));
});

/**
 * « Exporter la synthèse des choix Harmonie » (`summary-export` du prototype,
 * outils du projet) : les étapes effectivement ouvertes, en un document HTML
 * téléchargeable — `Harmonie_Choix_Parcours_V7.html`.
 */
parcoursStepsRouter.get("/harmonie/rapport", async (req, res) => {
  const project = await projectOr404(req, res, "export", cibleDocument("harmonie-synthese") ?? undefined);
  if (!project) return;
  const now = new Date();
  const ctx = await loadStepContext(db, project);
  await recordProducedDocument(db, project.id, { kind: "harmonie-synthese", label: "Synthèse des choix Harmonie (21 étapes)", fileName: harmonieReportFileName(null), modelRevision: project.modelRevision, inputHash: synthesisHash(ctx), stepNumber: null }, now);
  sendReport(res, harmonieReport(ctx, null, now.toISOString()), null);
});

parcoursStepsRouter.get("/:stepNumber", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  const def = stepOr404(req.params["stepNumber"] as string, res);
  if (!def) return;
  res.json(stepView(def, await loadStepContext(db, project)));
});

/** « Rapport de cette étape » (`stage-report`) : `Harmonie_Etape_NN_V7.html`. */
parcoursStepsRouter.get("/:stepNumber/harmonie/rapport", async (req, res) => {
  const project = await projectOr404(req, res, "export", cibleDocument(`harmonie-etape-${String(req.params["stepNumber"] ?? "").padStart(2, "0")}`) ?? undefined);
  if (!project) return;
  const def = stepOr404(req.params["stepNumber"] as string, res);
  if (!def) return;
  const now = new Date();
  const ctx = await loadStepContext(db, project);
  await recordProducedDocument(db, project.id, { kind: `harmonie-etape-${String(def.number).padStart(2, "0")}`, label: `Rapport Harmonie de l'étape ${String(def.number).padStart(2, "0")} · ${def.title}`, fileName: harmonieReportFileName(def.number), modelRevision: project.modelRevision, inputHash: stepReportHash(ctx, def.number), stepNumber: def.number }, now);
  sendReport(res, harmonieReport(ctx, def.number, now.toISOString()), def.number);
});

function sendReport(res: Response, html: string, stepNumber: number | null) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${harmonieReportFileName(stepNumber)}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(html);
}

// --- Données du site (étape 01) --------------------------------------------

const siteSchema = z.object({
  frontageEdge: z.number().int().min(0).max(199).nullable(),
  approachStatus: z.enum(["hypothesis", "documented"]),
  priority: z.enum(["balanced", "retreat", "service"]),
  frontContext: z.enum(["unknown", "open", "exposed", "enclosed"]),
  backContext: z.enum(["unknown", "open", "built", "vegetation"]),
  source: z.string().max(1000),
  note: z.string().max(6000),
  geographic: z
    .object({ longitude: z.number().min(-180).max(180), latitude: z.number().min(-85).max(85), source: z.string().max(500) })
    .nullable()
    .optional(),
});

/** Écrit les données du site et régénère les propositions de l'étape 01 sous elles : l'empreinte de l'étape change avec. */
async function ecrireDonneesSite(tx: Tx, project: typeof projects.$inferSelect, siteObservations: Record<string, unknown> | null, now: string) {
  await tx.update(projects).set({ siteObservations, updatedAt: new Date() }).where(eq(projects.id, project.id));
  const rows = await loadStepRows(tx, project.id);
  const ctx = await loadStepContext(tx, { ...project, siteObservations }, rows);
  const current1 = rows.get(1) ?? { status: EMPTY_STEP_CONTENT.status, content: EMPTY_STEP_CONTENT };
  const harmonie = regenerateHarmonieStep(current1.content.harmonie, ctx.dependencies.get(1)?.fingerprint ?? null, now);
  const status: ParcoursStepStatus = current1.status === "a-faire" ? "en-cours" : current1.status;
  const content: ParcoursStepContent = { ...current1.content, status, harmonie };
  await upsertStep(tx, project.id, 1, status, content);
  rows.set(1, { status, content });
  return withRows(ctx, rows);
}

/**
 * `save-site` / `geographic` du prototype : enregistre les données du site
 * (côté d'approche, nature de l'approche, priorité, contextes, source,
 * note, repère géographique saisi) et recalcule les propositions de
 * l'étape 01 sous leurs hypothèses (`generate(1, p, true)`). Les arbitrages
 * déjà pris sont conservés — datés de l'empreinte précédente, donc « à
 * réexaminer » jusqu'à leur confirmation.
 */
parcoursStepsRouter.put("/:stepNumber/site", async (req, res) => {
  const project = await projectOr404(req, res, "write");
  if (!project) return;
  const def = stepOr404(req.params["stepNumber"] as string, res);
  if (!def) return;
  if (def.number !== 1) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  const parsed = siteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_input", details: parsed.error.flatten() });
    return;
  }
  const current = await loadStepContext(db, project);
  const now = new Date().toISOString();
  const next: SiteObservations = {
    ...current.site.observations,
    ...parsed.data,
    geographic: parsed.data.geographic === undefined ? current.site.observations.geographic : parsed.data.geographic,
    observedAt: now,
  };
  try {
    validateSiteObservations(next, current.site.parcel.vertices.length);
  } catch (err) {
    if (err instanceof HarmonieError) {
      res.status(422).json({ error: "harmonie_rule", message: err.message });
      return;
    }
    throw err;
  }
  const result = await db.transaction(async (tx) => {
    await lockProject(tx, project.id);
    const siteObservations = next as unknown as Record<string, unknown>;
    return stepView(def, await ecrireDonneesSite(tx, project, siteObservations, now));
  });
  res.json(result);
});

const elevationSchema = z.object({ points: z.array(z.tuple([z.number(), z.number(), z.number()])).min(1).max(50) });

/**
 * « Collecter centre + sommets » (`collectElevation` de h7-app) : les
 * altitudes reçues du service par le navigateur (clé de l'utilisateur, jamais
 * transmise ici) deviennent l'altimétrie du site — « Modèle de terrain · non
 * relevé topographique » —, l'empreinte de l'étape 01 change et ses
 * propositions sont régénérées (« Altimétrie de service : amplitude … »).
 * Le serveur contrôle la forme et la plage des valeurs, pas leur origine :
 * c'est une donnée déclarée par le client, datée et sourcée.
 */
parcoursStepsRouter.put("/:stepNumber/site/elevation", async (req, res) => {
  const project = await projectOr404(req, res, "write");
  if (!project) return;
  const def = stepOr404(req.params["stepNumber"] as string, res);
  if (!def) return;
  if (def.number !== 1) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  const parsed = elevationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_input", details: parsed.error.flatten() });
    return;
  }
  const now = new Date().toISOString();
  let elevation;
  try {
    elevation = siteElevationFromPoints(parsed.data.points, now);
  } catch (err) {
    if (err instanceof HarmonieError) {
      res.status(422).json({ error: "harmonie_rule", message: err.message });
      return;
    }
    throw err;
  }
  const result = await db.transaction(async (tx) => {
    await lockProject(tx, project.id);
    const current = await loadStepContext(tx, project);
    const siteObservations = { ...current.site.observations, elevation } as unknown as Record<string, unknown>;
    return stepView(def, await ecrireDonneesSite(tx, project, siteObservations, now));
  });
  res.json(result);
});

// --- Formulaire métier et statut ------------------------------------------

const fieldValueSchema = z.union([z.string().max(10000), z.number().finite(), z.null()]);

const patchSchema = z.object({
  status: z.enum(["a-faire", "en-cours", "termine"]).optional(),
  fields: z.record(z.string().max(32), fieldValueSchema).optional(),
  /**
   * Valeur que le client avait lue pour chaque champ qu'il modifie (contrôle de
   * concurrence par champ) : si le serveur porte autre chose, la saisie est
   * refusée (409) avec la valeur courante — une écriture fondée sur une
   * lecture périmée n'écrase jamais en silence une plus récente
   * (docs/architecture.md, « Sync and offline »). Sans `baseline`, dernier
   * écrit gagne, comme le prototype.
   */
  baseline: z.record(z.string().max(32), fieldValueSchema).optional(),
});

const sameValue = (a: ParcoursFieldValue | undefined, b: ParcoursFieldValue | undefined) => (a ?? null) === (b ?? null) || (typeof a === "number" && typeof b === "string" && a === Number(b)) || (typeof a === "string" && typeof b === "number" && Number(a) === b);

/**
 * Valide une réponse contre le champ du formulaire : nombre fini ou null
 * pour `number` (jamais une chaîne vide convertie en zéro), date ISO
 * (AAAA-MM-JJ) ou null pour `date`, texte sinon. `decision` (étape 19)
 * n'admet que les quatre issues du prototype.
 */
function validateField(def: ParcoursStepDefinition, key: string, value: ParcoursFieldValue): { ok: true; value: ParcoursFieldValue } | { ok: false; reason: string } {
  if (key === "decision" && def.number === 19) {
    if (value === null || value === "") return { ok: true, value: null };
    return isDecisionChoice(value) ? { ok: true, value } : { ok: false, reason: "Décision inconnue" };
  }
  const field = def.form?.fields.find((f) => f.key === key);
  if (!field) return { ok: false, reason: `Champ inconnu pour cette étape : ${key}` };
  if (value === null || value === "") return { ok: true, value: null };
  switch (field.type) {
    case "number": {
      const n = typeof value === "number" ? value : Number(String(value).trim().replace(",", "."));
      return Number.isFinite(n) ? { ok: true, value: n } : { ok: false, reason: `Nombre attendu pour ${field.label}` };
    }
    case "date":
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? { ok: true, value } : { ok: false, reason: `Date (AAAA-MM-JJ) attendue pour ${field.label}` };
    default:
      return typeof value === "string" ? { ok: true, value } : { ok: true, value: String(value) };
  }
}

parcoursStepsRouter.patch("/:stepNumber", async (req, res) => {
  const project = await projectOr404(req, res, "write");
  if (!project) return;
  const def = stepOr404(req.params["stepNumber"] as string, res);
  if (!def) return;
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_input", details: parsed.error.flatten() });
    return;
  }
  const updates: Record<string, ParcoursFieldValue> = {};
  for (const [key, value] of Object.entries(parsed.data.fields ?? {})) {
    const v = validateField(def, key, value);
    if (!v.ok) {
      res.status(400).json({ error: "invalid_input", details: { fields: { [key]: v.reason } } });
      return;
    }
    updates[key] = v.value;
  }

  const result = await db.transaction(async (tx) => {
    await lockProject(tx, project.id);
    const rows = await loadStepRows(tx, project.id);
    const current = rows.get(def.number) ?? { status: EMPTY_STEP_CONTENT.status, content: EMPTY_STEP_CONTENT };
    // Une lecture périmée n'est pas un conflit quand le serveur porte déjà la valeur envoyée : la même saisie rejouée
    // (file hors-ligne restaurée après un rechargement) est alors sans effet, pas refusée.
    const alreadyApplied = (k: string) => k in updates && sameValue(current.content.fields[k], updates[k]);
    const conflicts = Object.entries(parsed.data.baseline ?? {}).filter(([k, v]) => !sameValue(current.content.fields[k], v) && !alreadyApplied(k));
    if (conflicts.length) {
      const labelOf = (k: string) => def.form?.fields.find((f) => f.key === k)?.label ?? k;
      return { conflict: { fields: Object.fromEntries(conflicts.map(([k]) => [k, current.content.fields[k] ?? null])), message: `${conflicts.map(([k]) => `« ${labelOf(k)} »`).join(", ")} : modifié depuis votre lecture ; votre saisie n'a pas été appliquée.` } };
    }
    const fields = { ...current.content.fields };
    for (const [k, v] of Object.entries(updates)) {
      if (v === null) delete fields[k];
      else fields[k] = v;
    }
    // Le statut ne change que sur demande explicite (« Marquer terminée ») ;
    // une saisie fait seulement passer une étape « à faire » en cours — la
    // progression ne se déduit jamais de la seule présence d'un texte.
    let status = parsed.data.status ?? current.status;
    if (!parsed.data.status && status === "a-faire" && Object.keys(updates).length > 0) status = "en-cours";
    const content: ParcoursStepContent = { ...current.content, status, fields };
    await tx
      .insert(projectSteps)
      .values({ projectId: project.id, stepNumber: def.number, status, content: { ...content } })
      .onConflictDoUpdate({ target: [projectSteps.projectId, projectSteps.stepNumber], set: { status, content: { ...content } } });
    rows.set(def.number, { status, content });
    // Les empreintes des étapes qui lisent ce formulaire changent avec lui : péremption calculée à la lecture, rien n'est effacé.
    return { view: stepView(def, await loadStepContext(tx, project, rows)) };
  });
  if ("conflict" in result) {
    res.status(409).json({ error: "conflict", message: result.conflict.message, current: result.conflict.fields });
    return;
  }
  res.json(result.view);
});

// --- Arbitrages Harmonie ---------------------------------------------------

const decisionSchema = z.object({
  status: z.enum(["proposed", "retained", "adapted", "translated", "drawn", "verified", "dismissed"]),
  notes: z.string().max(6000).optional(),
  owner: z.string().max(250).optional(),
  proof: z.string().max(3000).optional(),
  link: z.string().max(500).optional(),
  /** Version d'arbitrage lue par le client : si elle a avancé entre-temps (autre appareil, rejeu hors-ligne), refus 409 avec l'état courant. */
  expectedVersion: z.number().int().min(0).optional(),
});

/**
 * « Actualiser les propositions » (`generate(id, p, true)`) : la révision
 * avance et l'empreinte de génération devient l'empreinte courante ; les
 * choix antérieurs sont conservés pour réexamen (leur `acceptedHash` ne
 * change pas), les vérifications redeviennent possibles.
 */
parcoursStepsRouter.post("/:stepNumber/harmonie/generate", async (req, res) => {
  const project = await projectOr404(req, res, "write");
  if (!project) return;
  const def = stepOr404(req.params["stepNumber"] as string, res);
  if (!def) return;
  const now = new Date().toISOString();
  const result = await db.transaction(async (tx) => {
    await lockProject(tx, project.id);
    const rows = await loadStepRows(tx, project.id);
    const ctx = await loadStepContext(tx, project, rows);
    const current = rows.get(def.number) ?? { status: EMPTY_STEP_CONTENT.status, content: EMPTY_STEP_CONTENT };
    const harmonie = regenerateHarmonieStep(current.content.harmonie, ctx.dependencies.get(def.number)?.fingerprint ?? null, now);
    const status: ParcoursStepStatus = current.status === "a-faire" ? "en-cours" : current.status;
    const content: ParcoursStepContent = { ...current.content, status, harmonie };
    await upsertStep(tx, project.id, def.number, status, content);
    rows.set(def.number, { status, content });
    return stepView(def, withRows(ctx, rows));
  });
  res.json(result);
});

parcoursStepsRouter.post("/:stepNumber/harmonie/:proposalId", async (req, res) => {
  const project = await projectOr404(req, res, "write");
  if (!project) return;
  const def = stepOr404(req.params["stepNumber"] as string, res);
  if (!def) return;
  const parsed = decisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_input", details: parsed.error.flatten() });
    return;
  }
  const proposalId = req.params["proposalId"] as string;
  const now = new Date().toISOString();

  try {
    const result = await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const rows = await loadStepRows(tx, project.id);
      const ctx = await loadStepContext(tx, project, rows);
      const current = rows.get(def.number) ?? { status: EMPTY_STEP_CONTENT.status, content: EMPTY_STEP_CONTENT };
      const dep = ctx.dependencies.get(def.number);
      if (parsed.data.expectedVersion !== undefined) {
        const existing = current.content.harmonie.proposals[proposalId];
        const currentVersion = existing?.decisionVersion ?? 0;
        if (currentVersion !== parsed.data.expectedVersion) {
          // Le même arbitrage, déjà appliqué juste après la version lue (rejeu d'une file restaurée) : sans effet, pas refusé.
          const same =
            existing &&
            currentVersion === parsed.data.expectedVersion + 1 &&
            existing.status === parsed.data.status &&
            (existing.notes ?? "") === (parsed.data.notes ?? "") &&
            (existing.owner ?? "") === (parsed.data.owner ?? "") &&
            (existing.proof ?? "") === (parsed.data.proof ?? "") &&
            (existing.link ?? "") === (parsed.data.link ?? "");
          if (same) return { view: stepView(def, ctx) };
          return { conflict: { message: `La proposition ${proposalId} a été arbitrée depuis votre lecture (version ${currentVersion}) ; votre arbitrage n'a pas été appliqué.`, currentVersion } };
        }
      }
      const decided = decideHarmonieProposal(
        ctx.harmonieProfils,
        def,
        current.content.harmonie,
        proposalId,
        parsed.data as { status: HarmonieProposalStatus; notes?: string; owner?: string; proof?: string; link?: string },
        { now, computed: computationFor(ctx, def.number), fingerprint: dep?.fingerprint ?? null, stale: dep?.stale ?? false },
      );
      // Première génération implicite (`generate(id)` à l'ouverture du
      // panneau, révision 1) : une étape arbitrée sans empreinte reçoit celle
      // de ses données courantes, pour que leurs changements la signalent.
      const harmonie = decided.state.generatedHash
        ? decided.state
        : { ...decided.state, revision: Math.max(decided.state.revision, 1), generatedHash: dep?.fingerprint ?? null, generatedAt: decided.state.generatedAt ?? now };
      const status: ParcoursStepStatus = current.status === "a-faire" ? "en-cours" : current.status;
      const content: ParcoursStepContent = { ...current.content, status, harmonie };
      await upsertStep(tx, project.id, def.number, status, content);
      rows.set(def.number, { status, content });

      if (decided.retained) {
        // Une intention retenue remet à faire les étapes cibles (prototype :
        // `p.done[target]=false`) …
        for (const target of decided.targets) {
          const t = rows.get(target);
          if (t && t.status === "termine") {
            const next: ParcoursStepContent = { ...t.content, status: "en-cours" };
            await upsertStep(tx, project.id, target, "en-cours", next);
            rows.set(target, { status: "en-cours", content: next });
          }
        }
        // … et, avant l'étape 19, rétrograde un GO déjà pris en « À reprendre ».
        if (def.number < 19) {
          const d19 = rows.get(19);
          const decision = d19?.content.fields["decision"];
          if (d19 && (decision === "GO" || decision === "GO sous conditions")) {
            const next: ParcoursStepContent = {
              ...d19.content,
              status: "en-cours",
              fields: { ...d19.content.fields, decision: "À reprendre", decisionHistory: `${d19.content.fields["decisionHistory"] ?? ""}${now} : ${decision} → À reprendre (intention modifiée : ${proposalId})\n` },
            };
            await upsertStep(tx, project.id, 19, "en-cours", next);
            rows.set(19, { status: "en-cours", content: next });
          }
        }
      }
      return { view: stepView(def, withRows(ctx, rows)) };
    });
    if ("conflict" in result) {
      res.status(409).json({ error: "conflict", message: result.conflict.message, currentVersion: result.conflict.currentVersion });
      return;
    }
    res.json(result.view);
  } catch (err) {
    if (err instanceof HarmonieError) {
      res.status(422).json({ error: "harmonie_rule", message: err.message });
      return;
    }
    throw err;
  }
});

// --- Site de projet (base dédiée `sites_*`, 27 novembre 2026) -------------------
//
// L'étape 01 sert la base des sites : « Enregistrer comme site de projet » range la parcelle, les données du site et
// l'altimétrie du projet dans un site du compte, rattaché au projet (un site par projet et par compte, mis à jour s'il
// existe : fiche, nord et altitude de référence déclarés ailleurs sont gardés). Les droits sont ceux du projet.

const resumeSite = (s: SiteLu) => ({ id: s.id, nom: s.fiche.nom, nature: s.fiche.nature, lieu: s.fiche.lieu, revision: s.revision, modifieLe: s.modifieLe });

/** Le site rattaché à ce projet pour le compte connecté, ou `null`. */
parcoursStepsRouter.get("/:stepNumber/site/site-projet", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  if (stepOr404(req.params["stepNumber"] as string, res)?.number !== 1) return void (res.headersSent || res.status(404).json({ error: "not_found" }));
  // Sans le droit de voir la position, plus aucune lecture par le projet ; la copie gardée par la personne lui reste.
  const [site] = res.locals["positionMasquee"] ? [] : await listerSites(req.user!.id, { genre: "projet", cible: project.id });
  res.json({ site: site ?? null, retour: res.locals["positionMasquee"] ? null : await ouvertureRetirable(req.user!.id, project.id) });
});

function refuserSiteProjet(res: Response, champ: ChampSite, motif?: MotifUniteParcelle): void {
  res.status(422).json({
    error: "invalid_site",
    message: motif ? "La parcelle doit déclarer son unité en mètres." : `Les données de l'étape 01 ne forment pas un site valide (${champ}).`,
    champs: [champ],
    ...(motif ? { motif } : {}),
  });
}

parcoursStepsRouter.post("/:stepNumber/site/site-projet", async (req, res) => {
  const project = await projectOr404(req, res, "write");
  if (!project) return;
  if (stepOr404(req.params["stepNumber"] as string, res)?.number !== 1) return void (res.headersSent || res.status(404).json({ error: "not_found" }));
  const proprietaire = req.user!.id;
  // Parcelle et données lues sous le verrou du projet : une ouverture ou un retour en cours ne laisse pas partir l'ancien
  // terrain. Deux enregistrements au même instant (double appui, deux onglets) se suivent : le second relit le site du premier.
  const resultat = await dansLeProjet(proprietaire, project.id, async (projet, tx) => {
    const parcelle = await loadSiteParcelPourSiteProjet(projet, project.id);
    const [ligne] = await projet.select({ siteObservations: projects.siteObservations }).from(projects).where(eq(projects.id, project.id));
    const observations = { ...DEFAULT_SITE_OBSERVATIONS, ...((ligne?.siteObservations ?? {}) as Partial<SiteObservations>) } as SiteObservations;
    const v = parcelle.ok
      ? validerContenuSite(contenuDepuisEtape01(project.name, parcelle.valeur, observations))
      : parcelle;
    if (!v.ok) return { champ: v.champ, motif: v.motif };
    const lien = { genre: "projet", cible: project.id } as const;
    const [existant] = await listerSites(proprietaire, lien, tx);
    if (!existant) return { id: await creerSite(proprietaire, v.valeur, [lien], tx), cree: true };
    const actuel = await lireSite(proprietaire, existant.id, tx);
    if (!actuel) return null;
    const contenu = { ...v.valeur, fiche: actuel.fiche, zone: actuel.zone, observations: { ...v.valeur.observations, nord: actuel.observations.nord, altitudeReference: actuel.observations.altitudeReference } };
    const r = await sauvegarderSite(proprietaire, actuel.id, actuel.revision, contenu, tx, contenu.parcelle !== null);
    if (r && typeof r === "object") return { champ: "parcelle" as const, motif: r.motif };
    return typeof r === "number" ? { id: actuel.id, cree: false } : null;
  });
  if (resultat && "refus" in resultat) return refuserOuverture(res, resultat.refus);
  if (!resultat) {
    res.status(409).json({ error: "revision_conflict", message: "Le site de projet a changé pendant l'enregistrement : recommencez." });
    return;
  }
  if ("champ" in resultat) return refuserSiteProjet(res, resultat.champ, resultat.motif);
  const site = await lireSite(proprietaire, resultat.id);
  res.status(resultat.cree ? 201 : 200).json({ site: site ? resumeSite(site) : null, cree: resultat.cree });
});

const ouvertureSchema = z.object({ siteId: z.string().min(1).max(120), revisionAttendue: z.number().int().min(1) });

const retourSchema = z.object({ etat: z.string().length(32), confirme: z.boolean() });

const REFUS_OUVERTURE: Record<Extract<RefusOuverture, string>, { statut: number; error: string; message: string }> = {
  rien: { statut: 409, error: "rien_a_reprendre", message: "Il n'y a plus d'état d'avant à remettre." },
  etat: { statut: 409, error: "etat_change", message: "L'étape 01 a changé entre-temps : relisez ce que le retour remplacerait." },
  confirmer: { statut: 409, error: "a_confirmer", message: "Ce retour remplace des saisies ou l'ouverture d'un autre compte : il se confirme d'abord." },
  modifie: { statut: 409, error: "modifie_depuis", message: "L'étape 01 a changé depuis l'ouverture : seul le compte qui a ouvert ce site peut revenir en arrière. Rien n'a été changé." },
  introuvable: { statut: 404, error: "not_found", message: "Site introuvable." },
  revision: { statut: 409, error: "revision_conflict", message: "Ce site a changé entre-temps : rouvrez la liste." },
  crs: { statut: 422, error: "crs_non_pris_en_charge", message: "Le système de coordonnées de ce site n'est pas pris en charge par l'étape 01. Rien n'a été changé." },
  batiment: { statut: 409, error: "batiment_dessine", message: "Un bâtiment est déjà dessiné sur d'autres bornes. Rien n'a été changé : ouvrez ce site dans un nouveau projet." },
  parcelle: { statut: 422, error: "invalid_site", message: "Le contour de ce site n'est pas un polygone valide. Rien n'a été changé." },
};

/** Droit commun aux deux gestes : ils écrivent le modèle typé et leur réponse parle de la parcelle du projet. */
async function projetPourOuverture(req: Request, res: Response) {
  const project = await projectOr404(req, res, "modify");
  if (!project) return null;
  if (stepOr404(req.params["stepNumber"] as string, res)?.number !== 1) {
    if (!res.headersSent) res.status(404).json({ error: "not_found" });
    return null;
  }
  if (accessAllows(project, "export")) return project;
  res.status(403).json({ error: "position_masquee", message: POSITION_MASQUEE });
  return null;
}

function refuserOuverture(res: Response, refus: RefusOuverture): void {
  if (typeof refus === "object") return refuserSiteProjet(res, "parcelle", refus.motif);
  const { statut, error, message } = REFUS_OUVERTURE[refus];
  res.status(statut).json({ error, message });
}

/** « Ouvrir un site… » : un site du compte remplit l'étape 01 (parcelle, données, altimétrie) et devient celui du projet. */
parcoursStepsRouter.post("/:stepNumber/site/site-projet/ouvrir", async (req, res) => {
  const project = await projetPourOuverture(req, res);
  if (!project) return;
  const demande = ouvertureSchema.safeParse(req.body);
  if (!demande.success) return void res.status(400).json({ error: "invalid_input", details: demande.error.flatten() });
  const r = await ouvrirSiteDansProjet(req.user!.id, project.id, demande.data, async (tx, donnees) => void await ecrireDonneesSite(tx, project, donnees, new Date().toISOString()));
  if ("refus" in r) return refuserOuverture(res, r.refus);
  res.json({ site: resumeSite(r.site), parcelle: r.parcelle, parcelId: r.parcelId });
});

/** « Revenir à l'état d'avant » : défait la dernière ouverture, même après un rechargement de la page. */
parcoursStepsRouter.post("/:stepNumber/site/site-projet/revenir", async (req, res) => {
  const project = await projetPourOuverture(req, res);
  if (!project) return;
  const demande = retourSchema.safeParse(req.body);
  if (!demande.success) return void res.status(400).json({ error: "invalid_input", details: demande.error.flatten() });
  const r = await revenirAvantOuverture(req.user!.id, project.id, demande.data, async (tx, donnees) => void await ecrireDonneesSite(tx, project, donnees, new Date().toISOString()));
  if ("refus" in r) return refuserOuverture(res, r.refus);
  const [site] = await listerSites(req.user!.id, { genre: "projet", cible: project.id });
  res.json({ site: site ?? null, parcelId: r.parcelId, parcelleChangee: r.parcelleChangee });
});
