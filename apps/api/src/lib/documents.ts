/**
 * Module Documents — catalogue des documents que le projet produit depuis
 * sa révision courante (rapports Harmonie, bilan du bâtiment, plans de
 * lecture, tableaux, fiches, archive), enregistrement de chaque production
 * (révision du modèle + empreinte des entrées) et calcul de l'actualité
 * « à jour / périmé » (docs/architecture.md, « Document produit »). Les
 * fichiers sont régénérés à la demande par leurs routes ; seule la trace
 * de production est conservée (`produced_documents`). Groupe « Studio —
 * paquets diffusés » (`studioPackageDocuments`) : paquets figés des
 * publications Studio, en lecture seule, diffusés ou retirés.
 */
import { desc, eq, sql } from "drizzle-orm";
import { PARCOURS_STEPS } from "../data/parcours.js";
import { archiveFileName, documentFreshness, EXAMPLE_REPORT_FILE_NAME, fnv1a, harmonieReportFileName, resolvedSpacesFileName, type DocumentFreshness, type DocumentProduction } from "@parcours/domain-model";
import type { db } from "../db/client.js";
import { drawingExports, producedDocuments, projects } from "../db/schema.js";
import { chargerModeleEtRevision } from "./atelier-modele.js";
import { atelierDocumentDescriptors } from "./atelier-documents.js";
import { loadDesignContext, type DesignContext } from "./design-context.js";
import type { OwnedProject } from "./owned-project.js";
import { ownsExampleDossier } from "./example-report.js";
import { contentOf, type StepContext } from "./step-context.js";
import type { Querier } from "./step-rows.js";
import { listProjectStudioPackages } from "./studio-publications.js";
import { listProjectStudioDossiers } from "./studio-dossiers.js";

export type DocumentGroup = "harmonie" | "bilan" | "atelier" | "dessins" | "tableaux" | "exemple" | "archive" | "studio";

export interface DocumentDescriptor {
  kind: string;
  group: DocumentGroup;
  label: string;
  fileName: string;
  /** Chemin de téléchargement, relatif à l'API. */
  href: string;
  stepNumber: number | null;
  /** Révision et empreinte dont le document serait produit maintenant. */
  current: { modelRevision: number; inputHash: string };
  produced: DocumentProduction | null;
  freshness: DocumentFreshness | null;
}

// --- Empreintes des entrées de chaque document ------------------------------

/** « Rapport de cette étape » : empreinte de péremption de l'étape et état Harmonie (propositions, arbitrages). */
export function stepReportHash(ctx: StepContext, n: number): string {
  return fnv1a({ f: ctx.dependencies.get(n)?.fingerprint ?? null, h: contentOf(ctx.rows, n).harmonie });
}

/** « Synthèse des choix Harmonie » : les 21 étapes. */
export function synthesisHash(ctx: StepContext): string {
  return fnv1a(PARCOURS_STEPS.map((d) => stepReportHash(ctx, d.number)));
}

/** « Bilan du bâtiment conçu » : entrées de l'analyse et revue archivée. */
export function designReportHash(dctx: DesignContext): string {
  return fnv1a({ i: dctx.analysis.inputHash, r: dctx.harmony.designReviewV62?.at ?? null });
}

/** Archive du projet : révision du modèle, programme, état et réponses des 21 étapes. */
export function archiveHash(project: OwnedProject, ctx: StepContext): string {
  return fnv1a({
    m: project.modelRevision,
    p: ctx.programmeCase?.revision ?? null,
    s: PARCOURS_STEPS.map((d) => {
      const c = contentOf(ctx.rows, d.number);
      return [d.number, ctx.rows.get(d.number)?.status ?? "a-faire", c.harmonie.revision, fnv1a(c.fields)];
    }),
    site: project.siteObservations ?? null,
    harmony: project.harmony ? fnv1a(project.harmony) : null,
  });
}

// --- Catalogue --------------------------------------------------------------

function base(projectId: string): string {
  return `/projects/${projectId}`;
}

/** Les documents productibles du projet, avec leur empreinte courante (sans les productions). */
export function documentDescriptors(project: OwnedProject, dctx: DesignContext): Omit<DocumentDescriptor, "produced" | "freshness">[] {
  const ctx = dctx.steps;
  const rev = project.modelRevision;
  const b = base(project.id);
  const out: Omit<DocumentDescriptor, "produced" | "freshness">[] = [];
  out.push({
    kind: "harmonie-synthese",
    group: "harmonie",
    label: "Synthèse des choix Harmonie (21 étapes)",
    fileName: harmonieReportFileName(null),
    href: `${b}/steps/harmonie/rapport`,
    stepNumber: null,
    current: { modelRevision: rev, inputHash: synthesisHash(ctx) },
  });
  for (const d of PARCOURS_STEPS) {
    out.push({
      kind: `harmonie-etape-${String(d.number).padStart(2, "0")}`,
      group: "harmonie",
      label: `Rapport Harmonie de l'étape ${String(d.number).padStart(2, "0")} · ${d.title}`,
      fileName: harmonieReportFileName(d.number),
      href: `${b}/steps/${d.number}/harmonie/rapport`,
      stepNumber: d.number,
      current: { modelRevision: rev, inputHash: stepReportHash(ctx, d.number) },
    });
  }
  out.push({
    kind: "bilan-batiment",
    group: "bilan",
    label: "Bilan Harmonie du bâtiment conçu (HTML)",
    fileName: "Bilan_Harmonie_Batiment_V7.html",
    href: `${b}/design-review/rapport`,
    stepNumber: 10,
    current: { modelRevision: rev, inputHash: designReportHash(dctx) },
  });
  for (const f of dctx.analysis.floors) {
    out.push({
      kind: `plan-lecture-${f.id}`,
      group: "bilan",
      label: `Plan de lecture · ${f.name} (SVG)`,
      fileName: `Plan_lecture_${f.id}_V7.svg`,
      href: `${b}/documents/plan/${encodeURIComponent(f.id)}`,
      stepNumber: 10,
      current: { modelRevision: rev, inputHash: fnv1a({ n: dctx.analysis.nativeHash, g: dctx.analysis.geo?.projectNorth ?? null, e: dctx.analysis.entry?.id ?? null }) },
    });
  }
  if (dctx.analysis.floors.length) {
    out.push({
      kind: "tableau-surfaces",
      group: "tableaux",
      label: "Tableau des surfaces par niveau et par zone (CSV)",
      fileName: "Tableau_surfaces_V7.csv",
      href: `${b}/documents/surfaces`,
      stepNumber: 10,
      current: { modelRevision: rev, inputHash: fnv1a({ n: dctx.analysis.nativeHash, t: dctx.analysis.rooms.map((x) => [x.id, x.target]) }) },
    });
  }
  const a = ctx.programmeCase;
  if (a) {
    out.push({
      kind: "programme-csv",
      group: "tableaux",
      label: `Programme du projet · ${a.title} (CSV)`,
      fileName: `Programme_projet_${a.caseId}.csv`,
      href: `${b}/documents/programme`,
      stepNumber: 7,
      current: { modelRevision: rev, inputHash: fnv1a({ r: a.revision, s: a.spaces }) },
    });
    if (project.exampleMode === "reference") {
      out.push({
        kind: "fiches-espaces-csv",
        group: "tableaux",
        label: "Fiches d'espaces de l'exemple résolu (CSV)",
        fileName: resolvedSpacesFileName(a.caseId),
        href: `${b}/documents/fiches`,
        stepNumber: 7,
        current: { modelRevision: rev, inputHash: fnv1a({ r: a.revision, s: a.spaces }) },
      });
    }
  }
  // « Dossier complet de l’exemple » (`fullReport` de p118-resolved-app) : projets issus de l'exemple P.118, référence ou copie ; mêmes entrées que l'archive.
  if (ownsExampleDossier(project)) {
    out.push({
      kind: "dossier-exemple",
      group: "exemple",
      label: "Dossier complet de l’exemple résolu (HTML)",
      fileName: EXAMPLE_REPORT_FILE_NAME,
      href: `${b}/documents/dossier-exemple`,
      stepNumber: null,
      current: { modelRevision: rev, inputHash: archiveHash(project, ctx) },
    });
  }
  out.push({
    kind: "archive-projet",
    group: "archive",
    label: "Sauvegarde du projet (JSON)",
    fileName: archiveFileName(project.name),
    href: `${b}/archive`,
    stepNumber: null,
    current: { modelRevision: rev, inputHash: archiveHash(project, ctx) },
  });
  return out;
}

export async function loadProductions(q: Querier, projectId: string): Promise<Map<string, DocumentProduction>> {
  const rows = await q.select().from(producedDocuments).where(eq(producedDocuments.projectId, projectId));
  return new Map(rows.map((r) => [r.kind, { producedAt: r.producedAt.toISOString(), modelRevision: r.modelRevision, inputHash: r.inputHash, count: r.count }]));
}

const DRAWING_KIND_LABEL: Record<string, string> = { dxf: "Dessin technique DXF", svg: "Plan SVG", png: "Image PNG", csv: "Métrés CSV", json: "Modèle JSON", bcf: "Revue BCF (vues 3D)" };

/** Libellé de la vue du moteur au moment de l'export (`captureView` : `tech` = plan / coupe / façade…, `mode` = volume / filaire…). */
function drawingViewLabel(view: Record<string, unknown>): string {
  const tech = typeof view["tech"] === "string" && view["tech"] ? String(view["tech"]) : null;
  const mode = typeof view["mode"] === "string" ? String(view["mode"]) : null;
  const scope = typeof view["levelScope"] === "string" ? String(view["levelScope"]) : null;
  const parts = [tech ? `dessin ${tech}` : mode ? `vue ${mode}` : null, scope === "building" ? "bâtiment" : scope === "roof" ? "toiture" : null].filter(Boolean);
  return parts.join(" · ");
}

/**
 * Les dessins techniques et exports de l'Atelier enregistrés (`drawing_exports`) : un document chacun, produit une fois à sa
 * révision — à jour tant que la révision et l'empreinte du modèle n'ont pas bougé, périmé ensuite (le fichier reste
 * téléchargeable tel quel).
 */
export async function drawingExportDescriptors(q: Querier, project: OwnedProject, dctx: DesignContext): Promise<DocumentDescriptor[]> {
  const rows = await q
    .select({ id: drawingExports.id, kind: drawingExports.kind, fileName: drawingExports.fileName, levelId: drawingExports.levelId, levelName: drawingExports.levelName, view: drawingExports.view, modelRevision: drawingExports.modelRevision, nativeHash: drawingExports.nativeHash, createdAt: drawingExports.createdAt, size: drawingExports.size })
    .from(drawingExports)
    .where(eq(drawingExports.projectId, project.id))
    .orderBy(desc(drawingExports.createdAt));
  const current = { modelRevision: project.modelRevision, inputHash: dctx.analysis.nativeHash };
  return rows.map((r) => {
    const produced: DocumentProduction = { producedAt: r.createdAt.toISOString(), modelRevision: r.modelRevision, inputHash: r.nativeHash, count: 1 };
    const where = [r.levelName ?? r.levelId ?? null, drawingViewLabel(r.view)].filter(Boolean).join(" · ");
    return {
      kind: `dessin:${r.id}`,
      group: "dessins",
      label: `${DRAWING_KIND_LABEL[r.kind] ?? r.kind.toUpperCase()}${where ? ` · ${where}` : ""} · révision ${r.modelRevision}`,
      fileName: r.fileName,
      href: `/projects/${project.id}/documents/dessins/${r.id}`,
      stepNumber: 10,
      current,
      produced,
      freshness: documentFreshness(current, produced),
    };
  });
}

// --- Groupe « Studio — paquets diffusés » (E.3-06) ---------------------------------------------------------------

/**
 * Paquet Studio diffusé (ou retiré : jamais masqué) : lecture seule, produit par le flux de publication — aucune action
 * de production ici. Les liens pointent vers les fichiers figés du paquet (droit `read`, contenu vérifié par empreinte).
 */
export interface StudioPackageDocument {
  kind: string;
  group: "studio";
  publicationId: string;
  title: string;
  studyId: string;
  studyName: string;
  variantId: string;
  variantName: string;
  revisionId: string;
  /** Huit derniers caractères de la révision (comme dans les noms de fichiers du paquet). */
  revisionShort: string;
  status: "diffuse" | "retire";
  /** Contenu (E.3-07) : dossier complet, ou dessin 2D indépendant (sans IFC). */
  contenu: "complet" | "dessin-2d" | "dossier-conception";
  /** Diffusion (lot E.4) : un seul paquet `diffuse` en vigueur par variante ; les précédents sont `remplace` ou `retire`. */
  diffusionStatus: "diffuse" | "remplace" | "retire";
  diffusedAt: string | null;
  diffusedBy: string | null;
  /** Date du retrait (dernière transition d'un paquet retiré), sinon null. */
  withdrawnAt: string | null;
  documentHash: string;
  packageHash: string;
  /** Actualité Studio : la tête de la variante est-elle encore la révision diffusée ? */
  freshness: "a-jour" | "perimee";
  replacedBy: string | null;
  files: { format: string; fileName: string; mime: string; size: number; sha256: string; href: string }[];
}

/** Paquets diffusés et retirés du projet, pour un compte qui a le droit de lecture (vérifié par `listProjectStudioPackages`). */
export async function studioPackageDocuments(projectId: string, actorId: string): Promise<StudioPackageDocument[]> {
  const { packages } = await listProjectStudioPackages(projectId, actorId);
  return packages.flatMap((p) => {
    if (!p.diffusion || (p.status !== "diffuse" && p.status !== "retire")) return [];
    const base = `/projects/${projectId}/studio/studies/${encodeURIComponent(p.studyId)}/publications/${encodeURIComponent(p.id)}/files`;
    return [{
      kind: `studio:${p.id}`,
      group: "studio" as const,
      publicationId: p.id,
      title: p.title,
      studyId: p.studyId,
      studyName: p.studyName,
      variantId: p.variantId,
      variantName: p.variantName,
      revisionId: p.revisionId,
      revisionShort: p.revisionId.slice(-8),
      status: p.status,
      contenu: p.contenu,
      diffusionStatus: p.diffusionStatus === "non-diffuse" ? "diffuse" as const : p.diffusionStatus,
      diffusedAt: p.diffusion.at,
      diffusedBy: p.diffusion.by?.email ?? null,
      withdrawnAt: p.status === "retire" ? p.updatedAt : null,
      documentHash: p.documentHash,
      packageHash: p.diffusion.packageHash,
      freshness: p.freshness,
      replacedBy: p.replacedBy,
      files: p.diffusion.files.map((f) => ({ format: f.format, fileName: f.fileName, mime: f.mime, size: f.size, sha256: f.sha256, href: `${base}/${f.format}` })),
    }];
  });
}

// --- Groupe « Studio — dossiers de conception » (E.3-03, E.3-06) ------------------------------------------------

/**
 * Dossier de conception Studio rattaché au catalogue : livrable recalculé à la demande depuis des révisions immuables
 * (feuilles ordonnées, métré, fidélité), identifié par son empreinte SHA-256 ; liens vers le PDF et le JSON (droit `read`).
 */
export interface StudioDossierDocument {
  kind: string;
  group: "studio-dossier";
  dossierId: string;
  title: string;
  studyId: string;
  studyName: string;
  sheetCount: number;
  /** Empreinte du dossier assemblé ; null si une feuille ne peut plus être produite (`error`). */
  hash: string | null;
  /** Code d'erreur (`codeErreurDossier`), jamais un texte : le client le traduit (M-7). */
  error: string | null;
  sources: { variantId: string; variantName: string | null; revisionId: string; revisionShort: string }[];
  updatedAt: string;
  files: { format: "pdf" | "json"; href: string }[];
}

export async function studioDossierDocuments(projectId: string, actorId: string): Promise<StudioDossierDocument[]> {
  const { dossiers } = await listProjectStudioDossiers(projectId, actorId);
  return dossiers.map((d) => ({
    kind: `studio-dossier:${d.id}`, group: "studio-dossier" as const, dossierId: d.id, title: d.title, studyId: d.studyId, studyName: d.studyName,
    sheetCount: d.sheetCount, hash: d.empreinte, error: d.error,
    sources: d.sources.map((s) => ({ variantId: s.variantId, variantName: s.variantName ?? null, revisionId: s.revisionId, revisionShort: s.revisionId.slice(-8) })),
    updatedAt: d.updatedAt, files: [{ format: "pdf" as const, href: d.files.pdf }, { format: "json" as const, href: d.files.json }],
  }));
}

export async function documentCatalogue(q: Querier, project: OwnedProject, dctx: DesignContext, instantane?: Awaited<ReturnType<typeof chargerModeleEtRevision>>): Promise<{ revision: number; documents: DocumentDescriptor[] }> {
  const productions = await loadProductions(q, project.id);
  const { charge, revision } = instantane ?? await chargerModeleEtRevision(q, project.id);
  const projetRelu = { ...project, modelRevision: revision };
  const generated = [...documentDescriptors(projetRelu, dctx), ...atelierDocumentDescriptors(projetRelu, charge?.etat ?? null)].map((d) => {
    const produced = productions.get(d.kind) ?? null;
    return { ...d, produced, freshness: documentFreshness(d.current, produced) };
  });
  return { revision, documents: [...generated, ...(await drawingExportDescriptors(q, projetRelu, dctx))] };
}

/** Ligne projet, contexte documentaire et modèle Atelier lus sous le même instantané. */
export function lireCatalogueProjet(q: typeof db, acces: OwnedProject, now: string) {
  return q.transaction(async (tx) => {
    const [courant] = await tx.select().from(projects).where(eq(projects.id, acces.id)).limit(1);
    if (!courant) return null;
    const projet = { ...acces, ...courant };
    const instantane = await chargerModeleEtRevision(tx, projet.id);
    const dctx = await loadDesignContext(tx, projet, now);
    const catalogue = await documentCatalogue(tx, projet, dctx, instantane);
    return { ...catalogue, charge: instantane.charge, dctx };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

/**
 * Enregistre une production : dernière date, révision et empreinte, compteur incrémenté. Une production livrée en
 * retard (calcul commencé à la révision n, terminé après n + 1) reste rattachée à n : elle ne remplace jamais une
 * production d'une révision plus récente (essai « calcul ancien terminé tardivement », Architecture V4 §12).
 */
export async function recordProducedDocument(
  q: Querier,
  projectId: string,
  doc: { kind: string; label: string; fileName: string; modelRevision: number; inputHash: string; stepNumber: number | null },
  now: Date,
): Promise<void> {
  await q
    .insert(producedDocuments)
    .values({ projectId, kind: doc.kind, label: doc.label, fileName: doc.fileName, modelRevision: doc.modelRevision, inputHash: doc.inputHash, stepNumber: doc.stepNumber, producedAt: now, count: 1 })
    .onConflictDoUpdate({
      target: [producedDocuments.projectId, producedDocuments.kind],
      set: {
        label: sql`CASE WHEN excluded.model_revision >= ${producedDocuments.modelRevision} THEN excluded.label ELSE ${producedDocuments.label} END`,
        fileName: sql`CASE WHEN excluded.model_revision >= ${producedDocuments.modelRevision} THEN excluded.file_name ELSE ${producedDocuments.fileName} END`,
        inputHash: sql`CASE WHEN excluded.model_revision >= ${producedDocuments.modelRevision} THEN excluded.input_hash ELSE ${producedDocuments.inputHash} END`,
        stepNumber: sql`CASE WHEN excluded.model_revision >= ${producedDocuments.modelRevision} THEN excluded.step_number ELSE ${producedDocuments.stepNumber} END`,
        producedAt: sql`CASE WHEN excluded.model_revision >= ${producedDocuments.modelRevision} THEN excluded.produced_at ELSE ${producedDocuments.producedAt} END`,
        modelRevision: sql`GREATEST(excluded.model_revision, ${producedDocuments.modelRevision})`,
        count: sql`${producedDocuments.count} + 1`,
      },
    });
}
