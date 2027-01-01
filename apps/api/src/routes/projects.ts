import { currentSigningKey } from "../lib/archive-signing-key.js";
import express, { Router, type ErrorRequestHandler, type Request, type Response } from "express";
import { supportGrantsRouter, supportReadOnlyGuard } from "./support-grants.js";
import { and, asc, eq, gt, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { ARCHIVE_IMPORT_LIMIT, ArchiveError, archiveFileName, normalizeImportedProjects } from "@parcours/domain-model";
import { db } from "../db/client.js";
import { projectEffectiveAccess, projects, projectSteps, projectSupportGrants, stepFiles, users } from "../db/schema.js";
import { requireAuth } from "../middleware/require-auth.js";
import { newId } from "../lib/ids.js";
import { ensureOwnerParticipation } from "../lib/project-access-db.js";
import { EMPTY_STEP_CONTENT, PARCOURS_STEPS, exampleBaseDocuments } from "../data/parcours.js";
import { activeLock, loadProjectAccess, projectAccessRefusal, projectOr404, type AccessibleProject } from "../lib/owned-project.js";
import { copierAuTour, uneCopieParCompte } from "../lib/copies-projet.js";
import { FORMES } from "../lib/position-formes.js";
import { positionReservee, sansPosition } from "../lib/position-projet.js";
import { APPLICATION_VERSION, ArchiveModeleError, SOURCE_VERSION, exportProjectArchive, importProjectArchive } from "../lib/project-archive.js";
import { StudioArchiveError } from "../lib/studio-archive.js";
import { seesTeam } from "../lib/audience.js";
import { parcoursStepsRouter } from "./parcours-steps.js";
import { projectPlanningRouter } from "./project-planning.js";
import { portfolioRouter } from "./portfolio.js";
import { programmeRouter } from "./programme.js";
import { atelierCommandsRouter } from "./atelier-commands.js";
import { atelierVersionsRouter } from "./atelier-versions.js";
import { atelierAutomatisationRouter } from "./atelier-automatisation.js";
import { parcelsRouter } from "./parcels.js";
import { projectFilesRouter } from "./step-files.js";
import { limiteEmpriseRouter } from "./limite-emprise.js";
import { etudesRecuesProjetRouter } from "./etudes-recues.js";
import { designReviewRouter } from "./design-review.js";
import { analysesRouter } from "./analyses.js";
import { documentsRouter } from "./documents.js";
import { collaborationRouter } from "./collaboration.js";
import { demandesRouter } from "./demandes.js";
import { comRouter } from "./com.js";
import { projetContenusRouter } from "./projet-contenus.js";
import { membersRouter, ownerEmailOf } from "./members.js";
import { participantsRouter } from "./participants.js";
import { reviewsTeamRouter } from "./reviews.js";
import { lockRouter } from "./lock.js";
import { projectJournalRouter } from "./project-journal.js";
import { archiveHash, recordProducedDocument } from "../lib/documents.js";
import { loadStepContext } from "../lib/step-context.js";
import { historyRouter } from "./history.js";
import { studioRouter } from "./studio.js";
import { tempsReelRouter } from "./temps-reel.js";
import { sessionsDessinRouter } from "./sessions-dessin.js";
import { sandboxChiffrageBordereauxRouter } from "./sandbox-chiffrage.js";
import { sandboxChiffrageEstimatifsRouter } from "./sandbox-chiffrage-estimatifs.js";
import { sandboxAssistantProjetRouter } from "./sandbox-assistant.js";
import { lockProjectPourSupprimer, type Tx } from "../lib/step-rows.js";
import { PUBLICATIONS_DIFFUSEES_MESSAGE, projectHasIssuedStudioPublications } from "../lib/studio-publications.js";
import { nettoyageVolumes } from "../lib/volumes-gc-app.js";
import { projectHasSharedReviewPackages, REVUES_PARTAGEES_MESSAGE } from "../lib/reviews-core.js";
import { owningOrganizationOf } from "../lib/project-organizations.js";
import { purgerEtudesStudio05 } from "../lib/studio05-purge.js";
import { purgerEtudesStudio06 } from "../lib/studio06-purge.js";

export const projectsRouter = Router();
projectsRouter.use(requireAuth);
// Accès support (D-2) : lecture seule, sans export, chaque lecture journalisée — avant tout sous-routeur.
projectsRouter.use(supportReadOnlyGuard);
// Position du terrain : retirée des réponses servies à un compte sans droit d'export, sur toutes les routes du projet.
projectsRouter.use("/:projectId", positionReservee);
// L'historique de la plateforme doit précéder la route dynamique /:projectId.
projectsRouter.use(historyRouter);

const codePattern = /^[A-Za-z0-9._-]{1,64}$/;

const createProjectSchema = z.object({
  code: z.string().regex(codePattern, "Code projet invalide"),
  name: z.string().trim().min(1).max(200),
});

/**
 * « Documents de base intégrés » (vue d'ensemble du projet d'exemple dans le prototype) : les fichiers de l'exemple
 * retrouvés parmi les sources des étapes du projet (nom, étape et taille identiques), avec leur téléchargement.
 */
async function baseDocumentsOf(project: { id: string; sourceExampleId: string | null }): Promise<{ caption: string; files: { id: string; stepNumber: number; name: string; type: string; size: number; note: string }[] } | null> {
  const base = exampleBaseDocuments(project.sourceExampleId);
  if (!base) return null;
  const rows = await db
    .select({ id: stepFiles.id, stepNumber: stepFiles.stepNumber, name: stepFiles.name, type: stepFiles.type, size: stepFiles.size })
    .from(stepFiles)
    .where(eq(stepFiles.projectId, project.id));
  const files = base.files.flatMap((doc) => {
    const row = rows.find((r) => r.stepNumber === doc.stepNumber && r.name === doc.name && r.size === doc.size);
    return row ? [{ ...row, note: doc.note }] : [];
  });
  return files.length ? { caption: base.caption, files } : null;
}

/** Projet sans la position de son terrain, pour un compte qui n'a pas le droit d'export. */
const sansProjet = (p: typeof projects.$inferSelect) => sansPosition(p, [], FORMES["projects.ts"]) as typeof p & { positionMasquee: true };

/** Vos projets, puis ceux qui vous sont partagés (avec votre rôle et l'adresse du propriétaire). */
projectsRouter.get("/", async (req, res) => {
  const owned = await db
    .select()
    .from(projects)
    .where(eq(projects.ownerId, req.user!.id))
    .orderBy(asc(projects.createdAt));
  const shared = await db
    // Phase 2 (Issue #262) : la seule source de l'accès (participation active portant un rôle de projet).
    .select({ project: projects, role: projectEffectiveAccess.role, canExport: projectEffectiveAccess.canExport, ownerEmail: users.email })
    .from(projectEffectiveAccess)
    .innerJoin(projects, eq(projects.id, projectEffectiveAccess.projectId))
    .innerJoin(users, eq(users.id, projects.ownerId))
    .where(and(eq(projectEffectiveAccess.userId, req.user!.id), ne(projectEffectiveAccess.role, "proprietaire")))
    .orderBy(asc(projects.createdAt));
  // Accès support actifs (D-2) : seulement pour un administrateur, en lecture, avec leur échéance.
  const support = req.user!.platformRole === "admin"
    ? await db
      .select({ project: projects, ownerEmail: users.email, supportExpiresAt: projectSupportGrants.expiresAt })
      .from(projectSupportGrants)
      .innerJoin(projects, eq(projects.id, projectSupportGrants.projectId))
      .innerJoin(users, eq(users.id, projects.ownerId))
      .where(and(eq(projectSupportGrants.adminId, req.user!.id), isNull(projectSupportGrants.revokedAt), gt(projectSupportGrants.expiresAt, new Date())))
    : [];
  const seen = new Set([...owned.map((p) => p.id), ...shared.map((r) => r.project.id)]);
  res.json([
    ...owned.map((p) => ({ ...p, editingLock: activeLock(p), role: "proprietaire" as const, ownerEmail: req.user!.email })),
    ...shared.map((r) => ({ ...(r.role === "editeur" || r.canExport ? r.project : sansProjet(r.project)), editingLock: activeLock(r.project), role: r.role, ownerEmail: r.ownerEmail })),
    ...support.filter((r) => !seen.has(r.project.id)).map((r) => ({ ...sansProjet(r.project), editingLock: activeLock(r.project), role: "support" as const, ownerEmail: r.ownerEmail, supportExpiresAt: r.supportExpiresAt.toISOString() })),
  ]);
});

projectsRouter.post("/", async (req, res) => {
  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_input", details: parsed.error.flatten() });
    return;
  }
  const id = newId("proj");
  const created = await db.transaction(async (tx) => {
    const [project] = await tx
      .insert(projects)
      .values({ id, ownerId: req.user!.id, code: parsed.data.code, name: parsed.data.name })
      .returning();
    if (!project) throw new Error("project insert returned nothing");
    // Participation du propriétaire (lot OP-PONT : écrite ici, autrefois par le déclencheur du miroir).
    await ensureOwnerParticipation(tx, id, req.user!.id);
    // Chaque projet, même vide, porte les 21 vraies étapes du Parcours dès
    // sa création — jamais un placeholder générique côté frontend
    // (AGENTS.md : « Preserve the authoritative Parcours workflow »).
    await tx.insert(projectSteps).values(
      PARCOURS_STEPS.map((def) => ({
        projectId: id,
        stepNumber: def.number,
        status: EMPTY_STEP_CONTENT.status,
        content: { ...EMPTY_STEP_CONTENT },
      })),
    );
    return project;
  });
  res.status(201).json(created);
});

// --- Archive de projet : « Importer projet JSON » / « Sauvegarder projet JSON »

const archiveBody = express.json({ limit: ARCHIVE_IMPORT_LIMIT, type: () => true });
const archiveBodyError: ErrorRequestHandler = (err, _req, res, next) => {
  const e = err as { type?: string; status?: number } | null;
  if (e?.type === "entity.too.large") {
    res.status(413).json({ error: "archive_rule", message: "Le fichier dépasse 32 Mo." });
    return;
  }
  if (e?.type === "entity.parse.failed" || e?.status === 400) {
    res.status(422).json({ error: "archive_rule", message: "Format attendu : export Parcours V6 / V7 ou base projets V5." });
    return;
  }
  next(err);
};

/**
 * `importBundle` : une archive Fadi, un export Parcours V6 / V7 (`workflow`,
 * `native`, `stageAttachments`) ou une base projets V5 → un ou plusieurs
 * NOUVEAUX projets de l'utilisateur ; les projets existants sont conservés.
 * Refus avec les messages du prototype (422), fichier > 32 Mo (413).
 */
projectsRouter.post("/import", uneCopieParCompte, archiveBody, archiveBodyError, async (req: Request, res: Response) => {
  const now = new Date().toISOString();
  try {
    const imports = normalizeImportedProjects(req.body, PARCOURS_STEPS, { now, applicationVersion: APPLICATION_VERSION, sourceVersion: SOURCE_VERSION });
    const faite = await copierAuTour(req, res, () => db.transaction(async (tx) => {
      const out = [];
      for (const { origin, archive } of imports) {
        const r = await importProjectArchive(tx, req.user!.id, archive, now);
        out.push({ id: r.project.id, code: r.project.code, name: r.project.name, origin, warnings: r.warnings, studio: r.studio });
      }
      return out;
    }));
    if (faite) res.status(201).json({ projects: faite.copie });
  } catch (err) {
    if (err instanceof ArchiveError) {
      res.status(422).json({ error: "archive_rule", message: err.message });
      return;
    }
    if (err instanceof ArchiveModeleError) {
      res.status(422).json({ error: "archive_model", message: err.message, details: err.erreurs.slice(0, 50) });
      return;
    }
    if (err instanceof StudioArchiveError) {
      res.status(422).json({ error: "archive_studio", message: err.message, details: err.erreurs.slice(0, 50) });
      return;
    }
    throw err;
  }
});

/** `backup()` : tout le projet en un JSON téléchargeable (`Parcours_V7_<nom>.json`). */
// La préparation de la signature ou l'attente du tour de copie peut séparer l'admission de la lecture.
// Le projet, le droit d'export et l'audience sont ceux du même instantané.
function lirePourExport<T>(projectId: string, userId: string, lire: (tx: Tx, access: AccessibleProject) => Promise<T>) {
  return db.transaction(async (tx) => {
    const access = await loadProjectAccess(projectId, userId, tx);
    const refus = projectAccessRefusal(access, userId, "export");
    if (refus) return { refus } as const;
    return { valeur: await lire(tx, access!) } as const;
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

projectsRouter.get("/:projectId/archive", async (req, res) => {
  const project = await projectOr404(req, res, "export");
  if (!project) return;
  const now = new Date();
  const signingKey = await currentSigningKey(db);
  const lecture = await lirePourExport(project.id, req.user!.id, async (tx, access) => {
    const archive = await exportProjectArchive(tx, access, now.toISOString(), { teamThreads: seesTeam(access.role), signingKey });
    const inputHash = archiveHash(access, await loadStepContext(tx, access));
    return { archive, inputHash, revision: access.modelRevision };
  });
  if (lecture.refus) {
    res.status(lecture.refus.status).json(lecture.refus.body);
    return;
  }
  const { archive, inputHash, revision } = lecture.valeur;
  await recordProducedDocument(db, project.id, { kind: "archive-projet", label: "Sauvegarde du projet (JSON)", fileName: archiveFileName(archive.project.name), modelRevision: revision, inputHash, stepNumber: null }, now);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${archiveFileName(archive.project.name)}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(JSON.stringify(archive, null, 2));
});

const copySchema = z.object({ name: z.string().trim().min(1).max(200).optional() });

/**
 * `copy()` de p118-resolved-app : « Essayer une autre répartition en copie »
 * — un NOUVEAU projet modifiable, copie intégrale du dossier (étapes et
 * choix Harmonie, programme et son historique, parcelles, modèle natif,
 * pièces jointes, dossier Harmony), empreintes de péremption reposées. La
 * référence reste intacte ; la provenance (`sourceExampleId`) est conservée.
 */
projectsRouter.post("/:projectId/copies", uneCopieParCompte, async (req, res) => {
  // Capacité « export » : la copie sort le contenu vers un nouveau projet de l'utilisateur (comme exporter puis importer l'archive) ;
  // l'original n'est pas touché. Propriétaire et éditeur la gardent, un lecteur si l'export lui est accordé (E2) ; l'accès support ne l'a pas.
  const project = await projectOr404(req, res, "export");
  if (!project) return;
  const parsed = copySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_input", details: parsed.error.flatten() });
    return;
  }
  const now = new Date().toISOString();
  const faite = await copierAuTour(req, res, async () => {
    // La copie reprend le dossier, sans le Studio ni les droits de l'original.
    const lecture = await lirePourExport(project.id, req.user!.id, (tx, access) =>
      exportProjectArchive(tx, access, now, { includeStudio: false }));
    if (lecture.refus) return { refus: lecture.refus } as const;
    const archive = lecture.valeur;
    // Le code du projet est déjà affiché à côté de son nom.
    const name = parsed.data.name ?? (archive.project.exampleMode === "reference" ? "ma variante de l’exemple résolu" : `${archive.project.name} — copie`);
    const created = await db.transaction(tx => importProjectArchive(tx, req.user!.id, {
      ...archive, project: { ...archive.project, name, exampleMode: archive.project.exampleMode ? "editable" : null },
    }, now));
    return { created } as const;
  });
  if (!faite) return;
  if (faite.copie.refus) {
    res.status(faite.copie.refus.status).json(faite.copie.refus.body);
    return;
  }
  const { created } = faite.copie;
  res.status(201).json({ id: created.project.id, code: created.project.code, name: created.project.name, warnings: created.warnings });
});

// --- Étapes du Parcours (module Parcours) et répartition (module Programmation)
projectsRouter.use("/:projectId/steps", parcoursStepsRouter);
projectsRouter.use("/:projectId/portfolio", portfolioRouter);
projectsRouter.use("/:projectId/planning", projectPlanningRouter);
projectsRouter.use("/:projectId/programme", programmeRouter);
projectsRouter.use("/:projectId/studio", studioRouter);
projectsRouter.use("/:projectId/sandbox/assistant", sandboxAssistantProjetRouter);
projectsRouter.use("/:projectId/sandbox/chiffrage/bordereaux", sandboxChiffrageBordereauxRouter);
projectsRouter.use("/:projectId/sandbox/chiffrage/estimatifs", sandboxChiffrageEstimatifsRouter);
// Temps réel (Issue #283) : sessions en direct sur le Studio ; 404 sans le drapeau FADI_TEMPS_REEL.
projectsRouter.use("/:projectId/temps-reel", tempsReelRouter);
projectsRouter.use("/:projectId/sessions-dessin", sessionsDessinRouter);
projectsRouter.use("/:projectId/atelier", atelierCommandsRouter);
projectsRouter.use("/:projectId/atelier", atelierVersionsRouter);
projectsRouter.use("/:projectId/atelier", atelierAutomatisationRouter);
projectsRouter.use("/:projectId/parcels", parcelsRouter);
projectsRouter.use("/:projectId/files", projectFilesRouter);
projectsRouter.use("/:projectId/limite-emprise", limiteEmpriseRouter);
projectsRouter.use("/:projectId/etudes-recues", etudesRecuesProjetRouter);
projectsRouter.use("/:projectId/design-review", designReviewRouter);
projectsRouter.use("/:projectId/analyses", analysesRouter);
projectsRouter.use("/:projectId/documents", documentsRouter);
projectsRouter.use("/:projectId/collaboration/demandes", demandesRouter);
projectsRouter.use("/:projectId/collaboration", collaborationRouter);
projectsRouter.use("/:projectId/com", comRouter);
projectsRouter.use("/:projectId/members", membersRouter);
projectsRouter.use("/:projectId/contenus", projetContenusRouter);
projectsRouter.use("/:projectId/participants", participantsRouter);
// Revue externe (phase 4) : préparation, partage et suivi par l'équipe ; le destinataire passe par `/reviews`.
projectsRouter.use("/:projectId/reviews", reviewsTeamRouter);
projectsRouter.use("/:projectId/lock", lockRouter);
projectsRouter.use("/:projectId/support-grants", supportGrantsRouter);
// Historique de la participation (phase 3 bis) : responsables du projet seulement.
projectsRouter.use("/:projectId/journal", projectJournalRouter);

projectsRouter.get("/:projectId", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  // Le verrou n'est renvoyé que s'il est encore valable ; `editingLock` brut n'est jamais exposé.
  res.json({
    ...project,
    editingLock: activeLock(project),
    ownerEmail: project.ownerId === req.user!.id ? req.user!.email : await ownerEmailOf(project.ownerId),
    baseDocuments: await baseDocumentsOf(project),
    // Partie propriétaire déclarée (OP-D1 a) : identité seule ({ id, name, kind, status }), aucun droit, jamais masquée.
    owningOrganization: await owningOrganizationOf(project.organizationId, req.user!.id),
  });
});

projectsRouter.delete("/:projectId", async (req, res) => {
  const project = await projectOr404(req, res, "owner");
  if (!project) return;
  // Publications Studio diffusées ou retirées : jamais supprimées (E.4-06) ; vérifié sous le verrou du projet.
  const refused = await db.transaction(async (tx) => {
    await lockProjectPourSupprimer(tx, project.id);
    if (await projectHasIssuedStudioPublications(tx, project.id)) return "publications_diffusees" as const;
    // Revue externe (phase 4) : un paquet partagé (clos ou remplacé compris) est une trace de revue conservée.
    if (await projectHasSharedReviewPackages(tx, project.id)) return "revues_partagees" as const;
    await tx.delete(projects).where(eq(projects.id, project.id));
    // ASP-L14a : les études de site rattachées au projet partent avec lui (migration 0116).
    await purgerEtudesStudio05(tx, [project.id]);
    // ECO-L08b-4 : les études économiques rattachées au projet partent avec lui (migration 0115).
    await purgerEtudesStudio06(tx, [project.id]);
    return null;
  });
  if (refused === "publications_diffusees") { res.status(409).json({ error: "publications_diffusees", message: PUBLICATIONS_DIFFUSEES_MESSAGE }); return; }
  if (refused) { res.status(409).json({ error: "revues_partagees", message: REVUES_PARTAGEES_MESSAGE }); return; }
  // Volumes des publications parties avec le projet : nettoyés peu après, hors de la requête (BD-1.3), dans leur propre
  // transaction. Un échec ne supprime rien et n'annule pas la suppression ; la boucle horaire et `npm run db:volumes-gc` reprennent.
  nettoyageVolumes.demander();
  res.status(204).end();
});
