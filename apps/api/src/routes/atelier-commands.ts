/**
 * Service de commandes de l'Atelier (cahier des charges §5.4 ; Architecture V4 §6). Monté sous
 * `/projects/:projectId/atelier` :
 *
 * - `GET /model`, `GET /model/niveaux/:niveauId` : instantané du modèle typé ;
 * - `POST /commands` : lot de commandes (enveloppe `atelier-commands/1`) — droits relus, verrou de ligne,
 *   `baseRevision` = révision courante sinon 409 détaillé, mêmes réducteurs que le navigateur, transaction
 *   (différentiel + journal + boîte de sortie + `projects.model_revision + 1`), idempotence par `requestId` ;
 * - `POST /commands/essai` : exécution à blanc (validation sans transaction) ;
 * - `POST /commands/annuler`, `POST /commands/retablir` : inverse d'une entrée du journal, nouvelle microversion ;
 * - `GET /journal?apres=n` : entrées depuis une révision ; `GET /problemes` : références à réparer, problèmes,
 *   documents périmés, état du bilan ;
 * - `POST /import-ifc` (lot 6) : fichier IFC brut lu par web-ifc, produits importés en représentations (classe et
 *   GlobalId d'origine), en lots de 500 commandes dans une seule transaction (tout ou rien) ; réponse : rapport.
 */
import { Router, json, type Request, type RequestHandler, type Response } from "express";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import {
  etapesLot,
  collisions,
  etapesImportIfc,
  CONTRAT_COMMANDES, exporterIfc, planches as planchesDe, CONTRATS_ACCEPTES,
  ErreurCommande,
  modeleVide,
  referencesAReparer,
  type Commande,
  type Enveloppe,
  controleClassesIfc,
} from "@parcours/atelier-model";
import { db } from "../db/client.js";
import { atelierCommands, projects, users, type JournalKind } from "../db/schema.js";
import { requireAuth } from "../middleware/require-auth.js";
import { traiterEvenements } from "../lib/atelier-events.js";
import { chargerModele, creerModeleVide, tailleModeleMo } from "../lib/atelier-modele.js";
import { loadDesignContext } from "../lib/design-context.js";
import { documentCatalogue } from "../lib/documents.js";
import { loadProjectAccess, projectAccessRefusal, projectOr404, type AccessibleProject } from "../lib/owned-project.js";
import { parEtapes } from "../lib/rendre-la-main.js";
import { sousVerrouProjet } from "../lib/atelier-mesures.js";
import { EchecLot, RevisionDepassee, appliquerCommandesInternes, ecrireLotsPrets, preparerLots, validerDansTransaction, type ResultatValidation, type Tx } from "../lib/atelier-validation.js";
import { poidsLectureIfc, poidsLectureStep, refusEtudeLourde } from "../lib/lectures-poids.js";
import { LECTURES_OCCUPEES, lireAPart, type UniteADemander } from "../lib/atelier-lectures.js";
import { avecPlaceDeLecture, type TourDeLecture } from "../lib/lecture-a-part.js";
import { recevoirFichier, signalDepart } from "../lib/reception-fichier.js";
import { MAX_POINTS_ECHANTILLON, UNITES_IFC } from "@parcours/atelier-model";
import { moteurExact, retenirSolideCalcule, revaliderSolidesExacts, TYPE_CREER_EXACT } from "../lib/atelier-exact.js";
import { surveillanceStudio } from "../lib/studio-surveillance.js";
import { envoyerJson } from "../lib/envoyer-json.js";
import { deballerCommande } from "../lib/journal-lourd.js";
import { remonterJournal } from "../lib/atelier-versions.js";

export const atelierCommandsRouter = Router({ mergeParams: true });
atelierCommandsRouter.use(requireAuth);
// Analyse JSON limitée à ce routeur et à ses routes d'écriture (le magasin du moteur extrait, monté au même préfixe, a sa propre limite).
const corps = json({ limit: "1mb" });

const commandeSchema = z.object({
  type: z.string().min(1).max(80),
  params: z.record(z.string(), z.unknown()).default({}),
  cibles: z.array(z.string().max(200)).max(5000).optional(),
});

const enveloppeSchema = z.object({
  requestId: z.string().min(1).max(64),
  baseRevision: z.number().int().min(0),
  contract: z.enum(CONTRATS_ACCEPTES),
  label: z.string().max(200).default(""),
  commands: z.array(commandeSchema).min(1).max(500),
});

const inverseSchema = z.object({
  requestId: z.string().min(1).max(64),
  baseRevision: z.number().int().min(0),
  journalId: z.string().max(64).optional(),
});

function invalide(res: Response, details: unknown, chemin = "body"): void {
  res.status(400).json({ erreur: "invalide", details: Array.isArray(details) ? details : [{ chemin, message: typeof details === "string" ? details : JSON.stringify(details) }] });
}

function erreurCommande(res: Response, err: ErreurCommande, revisionCourante: number): void {
  if (err.code === "precondition") {
    res.status(409).json({ erreur: "conflit", motif: "precondition", baseRevision: revisionCourante, revisionCourante, conflits: [{ chemin: err.chemin, motif: err.message }] });
    return;
  }
  res.status(400).json({ erreur: "invalide", details: [{ chemin: err.chemin, message: err.message }] });
}

async function validerLot(project: AccessibleProject, auteurId: string, enveloppe: Enveloppe, kind: JournalKind, inverseOf: string | null, label: string): Promise<ResultatValidation> {
  try {
    return await validerLotTx(project, auteurId, enveloppe, kind, inverseOf, label);
  } catch (err) {
    if (err instanceof EchecLot) return err.resultat; // transaction annulée : rien n'a été écrit
    throw err;
  }
}

async function validerLotTx(project: AccessibleProject, auteurId: string, enveloppe: Enveloppe, kind: JournalKind, inverseOf: string | null, label: string): Promise<ResultatValidation> {
  // BD-9 : même transaction sous le verrou du projet, durée d'attente et de tenue du verrou mesurées.
  return sousVerrouProjet(project.id, "commande", enveloppe.commands.length,
    (tx) => validerDansTransaction(tx, project.id, auteurId, enveloppe, kind, inverseOf, label), (e) => e instanceof EchecLot);
}

async function repondre(res: Response, projectId: string, r: ResultatValidation): Promise<void> {
  if (r.status === 200) void traiterEvenements(projectId).catch(() => undefined);
  res.status(r.status).json(r.reponse);
}

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

atelierCommandsRouter.get("/model", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  const charge = await chargerModele(db, project.id);
  if (!charge) {
    res.status(404).json({ erreur: "aucun-modele", revision: project.modelRevision, message: "Ce projet n'a pas encore de modèle typé." });
    return;
  }
  // `?revision=n` (lot 7) : l'état exact à une révision passée, reconstitué par les inverses du journal (lecture seule).
  const demandee = req.query["revision"];
  if (demandee !== undefined && Number(demandee) !== project.modelRevision) {
    const n = Number(demandee);
    if (!Number.isInteger(n) || n < 0) {
      invalide(res, "révision entière positive attendue", "revision");
      return;
    }
    try {
      const etat = await remonterJournal(db, project.id, charge.etat, project.modelRevision, n);
      await envoyerJson(res, { revision: n, revisionCourante: project.modelRevision, lectureSeule: true, nativeId: charge.nativeId, modele: etat });
    } catch (err) {
      if (err instanceof ErreurCommande) {
        res.status(404).json({ erreur: "revision-inaccessible", message: err.message, revisionCourante: project.modelRevision });
        return;
      }
      throw err;
    }
    return;
  }
  await envoyerJson(res, { revision: project.modelRevision, nativeId: charge.nativeId, modele: charge.etat });
});

/** IFC d'une seule Planche (cahier-planche lot 7) : le modèle réduit à cette Planche (niveaux et site gardés, objets omis). */
atelierCommandsRouter.get("/planches/:plancheId/export.ifc", async (req, res) => {
  const project = await projectOr404(req, res, "export");
  if (!project) return;
  const charge = await chargerModele(db, project.id);
  const plancheId = req.params["plancheId"] as string;
  const planche = charge ? planchesDe(charge.etat).find((d) => d.id === plancheId) : undefined;
  if (!charge || !planche) {
    res.status(404).json({ erreur: "planche-inconnue", message: `Planche inconnue : ${plancheId}` });
    return;
  }
  const seule = { ...charge.etat, objets: {}, relations: {}, groupes: {}, references: {}, problemes: {}, definitions: { [planche.id]: planche } };
  const { contenu } = exporterIfc(seule, { projet: { id: project.id, nom: project.name, code: project.code }, revision: project.modelRevision, horodatage: new Date(0).toISOString() });
  const nom = `${project.code}_${planche.params.nom}.ifc`.replace(/[\\/\u0000-\u001f"]/g, "_");
  res.setHeader("Content-Type", "application/x-step; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${nom.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(nom)}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(contenu);
});

atelierCommandsRouter.get("/model/niveaux/:niveauId", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  const charge = await chargerModele(db, project.id);
  const niveauId = req.params["niveauId"] as string;
  const niveau = charge?.etat.niveaux[niveauId];
  if (!charge || !niveau) {
    res.status(404).json({ erreur: "niveau-inconnu" });
    return;
  }
  const objets = Object.values(charge.etat.objets).filter((o) => o.niveauId === niveauId);
  const ids = new Set(objets.map((o) => o.id));
  const relations = Object.values(charge.etat.relations).filter((r) => ids.has(r.sourceId) || ids.has(r.targetId));
  const references = Object.values(charge.etat.references).filter((r) => ids.has(r.proprietaireId) || (r.objetId !== null && ids.has(r.objetId)));
  res.json({ revision: project.modelRevision, niveau, objets, relations, references });
});

/** Au journal lu par l'écran, une valeur de plus de 1 Mo ne part pas : il n'en lit que l'existence, le serveur annule seul. */
const allege = (colonne: typeof atelierCommands.commands | typeof atelierCommands.inverse, vide: string) => sql<unknown>`CASE WHEN pg_column_size(${colonne}) > 1000000 THEN ${vide}::jsonb ELSE ${colonne} END`;

atelierCommandsRouter.get("/journal", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  const apres = Number(req.query["apres"] ?? 0);
  const limite = Math.min(500, Math.max(1, Number(req.query["limite"] ?? 200)));
  const rows = await db
    .select({ id: atelierCommands.id, kind: atelierCommands.kind, requestId: atelierCommands.requestId, label: atelierCommands.label, baseRevision: atelierCommands.baseRevision, resultRevision: atelierCommands.resultRevision, commands: allege(atelierCommands.commands, "[]"), effets: atelierCommands.effets, inverse: allege(atelierCommands.inverse, '{"type":"interne.restaurer","params":{}}'), inverseOf: atelierCommands.inverseOf, authorId: atelierCommands.authorId, createdAt: atelierCommands.createdAt })
    .from(atelierCommands)
    .where(and(eq(atelierCommands.projectId, project.id), gt(atelierCommands.resultRevision, Number.isFinite(apres) ? apres : 0)))
    .orderBy(atelierCommands.resultRevision)
    .limit(limite);
  res.json({ revision: project.modelRevision, entrees: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) });
});

/**
 * Export de l'historique (D-045) : le journal complet en CSV (UTF-8 avec BOM, séparateur « ; ») — révision, date,
 * nature, libellé, auteur, nombre d'objets créés, modifiés, supprimés. Droit de lecture.
 */
atelierCommandsRouter.get("/journal.csv", async (req, res) => {
  const project = await projectOr404(req, res, "export");
  if (!project) return;
  const rows = await db
    .select({ kind: atelierCommands.kind, label: atelierCommands.label, resultRevision: atelierCommands.resultRevision, effets: atelierCommands.effets, createdAt: atelierCommands.createdAt, email: users.email })
    .from(atelierCommands)
    .leftJoin(users, eq(users.id, atelierCommands.authorId))
    .where(eq(atelierCommands.projectId, project.id))
    .orderBy(atelierCommands.resultRevision);
  const cel = (v: string | number) => {
    const t = String(v);
    return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const NATURE: Record<string, string> = { commande: "modification", annulation: "annulation", retablissement: "rétablissement" };
  const lignes = [["revision", "date", "nature", "libelle", "auteur", "crees", "modifies", "supprimes"].join(";")];
  for (const r of rows) {
    const e = (r.effets ?? {}) as { crees?: string[]; modifies?: string[]; supprimes?: string[] };
    lignes.push([r.resultRevision, r.createdAt.toISOString(), NATURE[r.kind] ?? r.kind, r.label, r.email ?? "", e.crees?.length ?? 0, e.modifies?.length ?? 0, e.supprimes?.length ?? 0].map(cel).join(";"));
  }
  const nom = `Historique_${(project.code ?? "projet").replace(/[^A-Za-z0-9._-]+/g, "_")}_r${project.modelRevision}.csv`;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${nom}"`);
  res.send("\uFEFF" + lignes.join("\r\n") + "\r\n");
});

atelierCommandsRouter.get("/problemes", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  const charge = await chargerModele(db, project.id);
  const now = new Date().toISOString();
  const dctx = await loadDesignContext(db, project, now);
  const documents = (await documentCatalogue(db, project, dctx)).filter((d) => d.freshness === "perime").map((d) => ({ kind: d.kind, label: d.label }));
  res.json({
    revision: project.modelRevision,
    references: charge ? referencesAReparer(charge.etat) : [],
    problemes: charge ? Object.values(charge.etat.problemes) : [],
    collisions: charge ? collisions(charge.etat) : [],
    // Contrôle croisé classe Fadi / classe IFC (D-111, annexe C) : signalé, jamais corrigé.
    classesIfc: charge ? controleClassesIfc(charge.etat) : [],
    documentsPerimes: documents,
    bilan: {
      reviewStale: dctx.harmony.designReviewV62 ? dctx.analysis.stale : false,
      reserves: dctx.analysis.issues.length,
      reservesPrioritaires: dctx.analysis.issues.filter((x) => x.priority === "prioritaire").length,
      ecartsAudit: dctx.audit.filter((a) => a.status === "Écart").length,
    },
  });
});

// ---------------------------------------------------------------------------
// Écriture
// ---------------------------------------------------------------------------

atelierCommandsRouter.post("/commands", corps, async (req, res) => {
  const project = await projectOr404(req, res, "modify");
  if (!project) return;
  const parsed = enveloppeSchema.safeParse(req.body);
  if (!parsed.success) {
    invalide(res, parsed.error.issues.map((i) => ({ chemin: i.path.join("."), message: i.message })));
    return;
  }
  const enveloppe = parsed.data as Enveloppe;
  await repondre(res, project.id, await validerLot(project, req.user!.id, enveloppe, "commande", null, enveloppe.label));
});

atelierCommandsRouter.post("/commands/essai", corps, async (req, res) => {
  const project = await projectOr404(req, res, "write");
  if (!project) return;
  const parsed = enveloppeSchema.safeParse(req.body);
  if (!parsed.success) {
    invalide(res, parsed.error.issues.map((i) => ({ chemin: i.path.join("."), message: i.message })));
    return;
  }
  const enveloppe = parsed.data as Enveloppe;
  const charge = await chargerModele(db, project.id);
  const etat = charge?.etat ?? (await db.transaction((tx) => creerModeleVide(tx, project.id, `fadi-${project.id}`))).etat;
  if (enveloppe.baseRevision !== project.modelRevision) {
    res.status(409).json({ erreur: "conflit", motif: "revision", baseRevision: enveloppe.baseRevision, revisionCourante: project.modelRevision, conflits: [] });
    return;
  }
  if (enveloppe.commands.some((c) => c.type === TYPE_CREER_EXACT)) {
    const refus = await revaliderSolidesExacts(enveloppe.commands);
    if (refus) {
      res.status(refus.status).json({ ...refus.reponse, baseRevision: enveloppe.baseRevision, revisionCourante: project.modelRevision });
      return;
    }
  }
  try {
    const r = await parEtapes(etapesLot(etat, enveloppe));
    res.json({ ok: true, revision: project.modelRevision, effets: r.effets, parCommande: r.parCommande, problemes: r.effets.problemes, referencesAReparer: r.effets.referencesAReparer });
  } catch (err) {
    if (err instanceof ErreurCommande) {
      erreurCommande(res, err, project.modelRevision);
      return;
    }
    throw err;
  }
});

// ---------------------------------------------------------------------------
// Échanges (lot 6)
// ---------------------------------------------------------------------------

const LIMITE_IFC = 64 * 1024 * 1024;
const LOTS_IMPORT_MAX = 60;
/** Calcul d'un import, à chaque essai. */
const CALCUL_IMPORT_MAX_MS = 60_000;
/** Essais calculés sans verrou ; s'ils sont tous dépassés par d'autres écritures, le suivant se calcule sous le verrou. */
const ESSAIS_SANS_VERROU = 2;
/** Le client est parti pendant le calcul : rien n'est posé, personne n'attend de réponse. */
class ClientParti extends Error {}
/** Au-delà (Mo, `lectures-poids.ts`), une lecture garde son tour jusqu'à la fin de sa pose : une seule de ce poids en mémoire. */
const LECTURE_LOURDE_MO = 40;
const LIMITE_STEP = 64 * 1024 * 1024;

/** Refuse un import que l'étude ne peut plus recevoir, avant de la charger. */
async function controlerEtude(projectId: string, importMo: number, q: typeof db | Tx = db): Promise<void> {
  const message = refusEtudeLourde(await tailleModeleMo(q, projectId), importMo);
  if (message) throw new EchecLot({ status: 413, revision: -1, reponse: { erreur: "etude-trop-lourde", message } });
}

/** Un import en cours : le projet admis, le fichier reçu, et la lecture à son tour. */
interface ImportRecu {
  readonly project: AccessibleProject;
  readonly octets: Buffer;
  readonly signal: AbortSignal;
  readonly tour: TourDeLecture;
}
/**
 * Import d'un fichier lu à part. Dans l'ordre : les droits, une place (une par compte, sinon 429 et la demande est à
 * refaire), la taille annoncée, le fichier, la lecture à son tour. Rien ne se pose si le client est parti ou si ses
 * droits ont changé pendant la lecture (`toujoursAdmis`).
 */
const importLu = (limite: number, traiter: (req: Request, res: Response, recu: ImportRecu) => Promise<void>): RequestHandler => async (req, res) => {
  const project = await projectOr404(req, res, "modify");
  if (!project) return;
  const signal = signalDepart(res);
  const fait = await avecPlaceDeLecture(req.user!.id, async (tour, compter) => {
    const octets = await recevoirFichier(req, res, limite, { compter });
    if (octets && !signal.aborted) await traiter(req, res, { project, octets, signal, tour });
    return true;
  });
  if (fait) return;
  req.resume();
  res.setHeader("Retry-After", "5");
  res.status(429).json({ erreur: "lecture-occupee", message: LECTURES_OCCUPEES });
};
/** Avant la pose, après une lecture qui a pu durer : le client attend encore et garde ses droits. */
const toujoursAdmis = async (req: Request, res: Response, { signal }: ImportRecu): Promise<boolean> => !signal.aborted && (await projectOr404(req, res, "modify")) !== null && !signal.aborted;
/** Refus d'une lecture, avec sa phrase. */
const lectureRefusee = (res: Response, r: { readonly statut: number; readonly message: string; readonly unite?: UniteADemander }) => {
  if (res.headersSent || res.destroyed) return; // le client est parti
  if (r.statut === 400) invalide(res, r.message, "fichier");
  else if (r.unite) res.status(r.statut).json({ erreur: "unite-a-choisir", message: r.message, unite: r.unite });
  else res.status(r.statut).json({ erreur: r.statut === 413 ? "fichier-trop-lourd" : "lecture-indisponible", message: r.message });
};

/**
 * Nuage de points (P2-7, DA-22-08, 09) : fichier LAS / XYZ / PTS brut lu par le serveur (`lireNuage`, décimé à
 * 20 000 points), posé dans le repère local du niveau par la translation d'origine **déclarée** (en-tête
 * `X-Nuage-Origine`, JSON { x, y, z } en mètres ; jamais devinée), puis `nuageDePoints.creer` journalisé. E57 et LAZ :
 * refus nommés. En-têtes : `X-File-Name`, `X-Nuage-Niveau` (identifiant du niveau), `X-Nuage-Nom`, `X-Nuage-Coupe` (z de
 * la tranche, facultatif), `X-Nuage-Points` (plafond de l'échantillon, facultatif).
 */
atelierCommandsRouter.post("/nuages", importLu(LIMITE_IFC, async (req, res, recu) => {
  const { project, octets, signal, tour } = recu;
  let source = "releve.las";
  try { source = decodeURIComponent(req.get("X-File-Name") ?? "releve.las").replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 120) || "releve.las"; } catch { source = "releve.las"; }
  if (!octets.length) { invalide(res, "Fichier de nuage vide.", "fichier"); return; }
  let origine: { x: number; y: number; z: number };
  try {
    const o = JSON.parse(decodeURIComponent(req.get("X-Nuage-Origine") ?? "")) as { x?: unknown; y?: unknown; z?: unknown };
    if (![o.x, o.y, o.z].every((v) => typeof v === "number" && Number.isFinite(v))) throw new Error("origine");
    origine = { x: o.x as number, y: o.y as number, z: o.z as number };
  } catch {
    invalide(res, "Origine { x, y, z } (m) requise dans l'en-tête X-Nuage-Origine : translation explicite du repère du relevé vers le repère local — jamais devinée.", "origine");
    return;
  }
  const niveauId = (req.get("X-Nuage-Niveau") ?? "").slice(0, 80);
  if (!niveauId) { invalide(res, "Niveau requis (en-tête X-Nuage-Niveau).", "niveauId"); return; }
  const plafond = Math.max(100, Math.min(MAX_POINTS_ECHANTILLON, Number(req.get("X-Nuage-Points") ?? MAX_POINTS_ECHANTILLON) || MAX_POINTS_ECHANTILLON));
  const lu = await tour(() => lireAPart<"nuage">(octets, { genre: "nuage", nom: source, plafond }, { signal }));
  if (lu.statut !== 200) return lectureRefusee(res, lu);
  if (!(await toujoursAdmis(req, res, recu))) return;
  const lecture = lu.lecture;
  const coupeBrut = req.get("X-Nuage-Coupe");
  const coupeZ = coupeBrut !== undefined && coupeBrut !== "" && Number.isFinite(Number(coupeBrut)) ? Number(coupeBrut) : null;
  let nom = source.replace(/\.[^.]+$/, "");
  try { nom = decodeURIComponent(req.get("X-Nuage-Nom") ?? "").slice(0, 80) || nom; } catch { /* nom par défaut */ }
  const points = lecture.points.map((q) => ({ x: Math.round((q.x - origine.x) * 1000) / 1000, y: Math.round((q.y - origine.y) * 1000) / 1000, z: Math.round((q.z - origine.z) * 1000) / 1000 }));
  try {
    const sortie = await sousVerrouProjet(project.id, "import-nuage", 1, async (tx) => {
      if (!(await chargerModele(tx, project.id))) await creerModeleVide(tx, project.id, `fadi-${project.id}`);
      const r = await appliquerCommandesInternes(tx, project.id, req.user!.id, [{ type: "nuageDePoints.creer", params: { niveauId, nom, source, format: lecture.format, nombrePoints: lecture.nombrePoints, pas: lecture.pas, points, origine, coupeZ } }], `Nuage de points ${nom}`);
      return r;
    }, (e) => e instanceof EchecLot);
    void traiterEvenements(project.id).catch(() => undefined);
    res.json({ source, revision: sortie.revision, lecture: { format: lecture.format, version: lecture.version, nombrePoints: lecture.nombrePoints, retenus: points.length, pas: lecture.pas, bornes: lecture.bornes, avertissements: lecture.avertissements } });
  } catch (err) {
    if (err instanceof EchecLot) { res.status(err.resultat.status).json(err.resultat.reponse); return; }
    throw err;
  }
}));

atelierCommandsRouter.post("/import-ifc", importLu(LIMITE_IFC, async (req, res, recu) => {
  const { project, octets, signal, tour } = recu;
  const brut = req.get("X-File-Name") ?? "import.ifc";
  let source = "import.ifc";
  try {
    source = decodeURIComponent(brut).replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 120) || "import.ifc";
  } catch {
    source = "import.ifc";
  }
  if (!octets.length || !octets.subarray(0, 64).toString("latin1").startsWith("ISO-10303-21")) {
    invalide(res, "Fichier IFC attendu (STEP ISO-10303-21, texte).", "fichier");
    return;
  }
  // Unité choisie à l'écran (mètres par unité), pour un fichier qui ne donne pas la sienne ; elle ne remplace jamais une unité lue.
  const choix = req.get("X-Ifc-Unite"), metres = choix === undefined ? undefined : UNITES_IFC.find((u) => u.metres === Number(choix))?.metres;
  if (choix !== undefined && metres === undefined) return void invalide(res, "Unité de longueur inconnue.", "unite");
  const lu = await tour(() => lireAPart<"ifc">(octets, { genre: "ifc", ...(metres === undefined ? {} : { metres }) }, { signal }), (r) => r.statut === 200 && poidsLectureIfc(r.lecture) > LECTURE_LOURDE_MO);
  if (lu.statut !== 200) return lectureRefusee(res, lu);
  if (!(await toujoursAdmis(req, res, recu))) return;
  const lecture = lu.lecture;
  try {
    // Le calcul se fait sans verrou, sur la révision lue ; le verrou n'est pris que pour écrire. Une écriture survenue
    // entre les deux fait recalculer sur la nouvelle révision. Après deux essais perdus, le calcul se fait sous le verrou :
    // les autres écritures attendent, et l'import aboutit quel que soit leur rythme.
    let limite = 0;
    const verifier = () => {
      if (signal.aborted) throw new ClientParti();
      if (Date.now() > limite) throw new EchecLot({ status: 413, revision: project.modelRevision, reponse: { erreur: "trop-volumineux", message: "Cet import demande trop de calcul dans ce projet. Rien n'a été posé : importez le fichier en plusieurs parties." } });
    };
    const preparer = async (q: typeof db | Tx) => {
      limite = Date.now() + CALCUL_IMPORT_MAX_MS;
      const revision = (await q.select({ r: projects.modelRevision }).from(projects).where(eq(projects.id, project.id)).limit(1))[0]?.r ?? project.modelRevision;
      await controlerEtude(project.id, poidsLectureIfc(lecture), q);
      const etat = (await chargerModele(q, project.id))?.etat ?? modeleVide();
      const { lots, rapport } = await parEtapes(etapesImportIfc(etat, lecture, { source }), undefined, verifier);
      if (lots.length > LOTS_IMPORT_MAX) throw new EchecLot({ status: 413, revision, reponse: { erreur: "trop-volumineux", message: `Import trop volumineux (${lots.length} lots de 500 commandes ; ${LOTS_IMPORT_MAX} au plus).` } });
      return { revision, rapport, prets: await preparerLots(etat, revision, lots, verifier) };
    };
    type Prepare = Awaited<ReturnType<typeof preparer>>;
    const ecrire = async (tx: Tx, p: Prepare) => {
      const derniere = await ecrireLotsPrets(tx, project.id, req.user!.id, p.prets);
      return { rapport: p.rapport, lots: p.prets.length, revision: derniere?.revision ?? p.revision };
    };
    const sousVerrou = (f: (tx: Tx) => ReturnType<typeof ecrire>) => sousVerrouProjet(project.id, "import-ifc", 0, f, (e) => e instanceof EchecLot);
    const poser = async (): Promise<Awaited<ReturnType<typeof ecrire>> | null> => {
      for (let essai = 1; essai <= ESSAIS_SANS_VERROU; essai++) {
        const p = await preparer(db);
        if (!(await toujoursAdmis(req, res, recu))) return null;
        try {
          return await sousVerrou((tx) => ecrire(tx, p));
        } catch (err) {
          if (!(err instanceof RevisionDepassee)) throw err;
        }
      }
      return sousVerrou(async (tx) => {
        // Les droits se relisent par la même connexion : celles qui restent peuvent toutes attendre ce verrou.
        const refus = projectAccessRefusal(await loadProjectAccess(project.id, req.user!.id, tx), req.user!.id, "modify");
        if (refus) throw new EchecLot({ status: refus.status, revision: -1, reponse: refus.body });
        if (signal.aborted) throw new ClientParti();
        return ecrire(tx, await preparer(tx));
      });
    };
    const sortie = await poser();
    if (!sortie) return;
    if (sortie.lots) void traiterEvenements(project.id).catch(() => undefined);
    res.json({ source, revision: sortie.revision, lots: sortie.lots, rapport: sortie.rapport });
  } catch (err) {
    if (err instanceof ClientParti) return;
    if (err instanceof EchecLot) {
      res.status(err.resultat.status).json(err.resultat.reponse);
      return;
    }
    throw err;
  }
}));

// ---------------------------------------------------------------------------
// Solides exacts (P2-1, D-177) : STEP AP242 par le noyau exact du serveur
// ---------------------------------------------------------------------------

/** STEP d'un solide exact, posé (position, angle) comme dans le modèle. */
atelierCommandsRouter.get("/solides-exacts/:objetId/export.step", async (req, res) => {
  const project = await projectOr404(req, res, "export");
  if (!project) return;
  const charge = await chargerModele(db, project.id);
  const objetId = req.params["objetId"] as string;
  const o = charge?.etat.objets[objetId];
  if (!charge || !o || o.classe !== "solide-exact") {
    res.status(404).json({ erreur: "solide-exact-inconnu", message: `Solide exact inconnu : ${objetId}` });
    return;
  }
  const M = await moteurExact();
  const step = surveillanceStudio.mesurer("exact", "export-step", () => M.exporterStep(o.params.brep, { x: o.params.position.x, y: o.params.position.y, angleDeg: o.params.angle.value }));
  const nom = `${project.code}_${o.params.nom ?? o.id}.step`.replace(/[\\/\u0000-\u001f"]/g, "_");
  res.setHeader("Content-Type", "application/step; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${nom.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(nom)}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(step);
});

/** Import d'un fichier STEP : un solide exact (opération `import-step`) sur le niveau demandé, calculé par le serveur. */
atelierCommandsRouter.post("/import-step", importLu(LIMITE_STEP, async (req, res, recu) => {
  const { project, octets, signal, tour } = recu;
  const niveauId = typeof req.query["niveauId"] === "string" ? (req.query["niveauId"] as string) : null;
  let source = "import.step";
  try {
    source = decodeURIComponent(req.get("X-File-Name") ?? "import.step").replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 120) || "import.step";
  } catch {
    source = "import.step";
  }
  if (!niveauId) {
    invalide(res, "« niveauId » requis (niveau qui reçoit le solide).", "niveauId");
    return;
  }
  if (!octets.length || !octets.subarray(0, 64).toString("latin1").startsWith("ISO-10303-21")) {
    invalide(res, "Fichier STEP attendu (ISO-10303-21, texte).", "fichier");
    return;
  }
  const step = octets.toString("utf8");
  try {
    // Un `solide-exact` par solide du fichier (assemblage ou corps disjoints) : chaque commande désigne son rang ; un
    // fichier sans solide est refusé nommément.
    // Lecture par le noyau exact, dans un processus à part : mesurée ici, avec les autres appels du noyau.
    const lire = () => surveillanceStudio.mesurerAsync("exact", "import-step", () => lireAPart<"step">(octets, { genre: "step" }, { signal }), (r) => (r.statut === 200 ? null : r.message));
    const lu = await tour(lire, (r) => r.statut === 200 && poidsLectureStep(r.lecture, octets.length) > LECTURE_LOURDE_MO);
    if (lu.statut !== 200) return lectureRefusee(res, lu);
    if (!(await toujoursAdmis(req, res, recu))) return;
    const nombre = lu.lecture.length;
    const nom = source.replace(/\.(step|stp)$/i, "");
    await controlerEtude(project.id, poidsLectureStep(lu.lecture, octets.length));
    const sortie = await sousVerrouProjet(project.id, "import-step", nombre, async (tx) => {
      // Les solides sont déjà calculés : la commande reprend ceux du serveur, sans relire le fichier.
      const retenu = (i: number) => { const e = { type: "import-step", step, solide: i }; retenirSolideCalcule(e, lu.lecture[i]!); return e; };
      const commandes = Array.from({ length: nombre }, (_, i) => ({ type: TYPE_CREER_EXACT, params: { niveauId, nom: nombre === 1 ? nom : `${nom} (${i + 1}/${nombre})`, operation: { type: "import-step", sources: [], libelle: `Import STEP ${source}${nombre === 1 ? "" : ` — solide ${i + 1}/${nombre}`}`, entrees: retenu(i) } } }));
      const r = await appliquerCommandesInternes(tx, project.id, req.user!.id, commandes, `Import STEP ${source}`);
      return { revision: r.revision, reponse: r.reponse };
    }, (e) => e instanceof EchecLot);
    void traiterEvenements(project.id).catch(() => undefined);
    res.json({ source, solides: nombre, revision: sortie.revision, effets: (sortie.reponse as { effets?: unknown }).effets ?? null });
  } catch (err) {
    if (err instanceof EchecLot) {
      res.status(err.resultat.status).json(err.resultat.reponse);
      return;
    }
    throw err;
  }
}));

/** Les 200 dernières entrées du journal, sans leur contenu : il peut peser plus de cent Mo. */
const dernieresEntrees = (projectId: string) => db.select({ id: atelierCommands.id, kind: atelierCommands.kind, label: atelierCommands.label, inverseOf: atelierCommands.inverseOf, resultRevision: atelierCommands.resultRevision }).from(atelierCommands).where(eq(atelierCommands.projectId, projectId)).orderBy(desc(atelierCommands.resultRevision)).limit(200);

/** Dernière entrée annulable : la plus récente parmi les commandes et rétablissements non encore annulés. */
async function cibleAnnulation(projectId: string, journalId?: string) {
  const entrees = await dernieresEntrees(projectId);
  const annulees = new Set(entrees.filter((e) => e.kind === "annulation").map((e) => e.inverseOf));
  if (journalId) return entrees.find((e) => e.id === journalId && e.kind !== "annulation" && !annulees.has(e.id)) ?? null;
  return entrees.find((e) => e.kind !== "annulation" && !annulees.has(e.id)) ?? null;
}

/** Dernière annulation rétablissable : postérieure à la dernière commande, et pas encore rétablie. */
async function cibleRetablissement(projectId: string, journalId?: string) {
  const entrees = await dernieresEntrees(projectId);
  const retablies = new Set(entrees.filter((e) => e.kind === "retablissement").map((e) => e.inverseOf));
  const derniereCommande = entrees.find((e) => e.kind === "commande");
  const candidates = entrees.filter((e) => e.kind === "annulation" && !retablies.has(e.id) && (!derniereCommande || e.resultRevision > derniereCommande.resultRevision));
  if (journalId) return candidates.find((e) => e.id === journalId) ?? null;
  return candidates[0] ?? null;
}

async function inverser(req: Request, res: Response, mode: "annuler" | "retablir"): Promise<void> {
  const project = await projectOr404(req, res, "modify");
  if (!project) return;
  const parsed = inverseSchema.safeParse(req.body);
  if (!parsed.success) {
    invalide(res, parsed.error.issues.map((i) => ({ chemin: i.path.join("."), message: i.message })));
    return;
  }
  const cible = mode === "annuler" ? await cibleAnnulation(project.id, parsed.data.journalId) : await cibleRetablissement(project.id, parsed.data.journalId);
  if (!cible) {
    res.status(409).json({ erreur: "conflit", motif: mode === "annuler" ? "rien-a-annuler" : "rien-a-retablir", baseRevision: parsed.data.baseRevision, revisionCourante: project.modelRevision, conflits: [] });
    return;
  }
  const [entree] = await db.select({ inverse: atelierCommands.inverse }).from(atelierCommands).where(eq(atelierCommands.id, cible.id)).limit(1);
  const inverse = await deballerCommande(entree!.inverse as unknown as Commande);
  const enveloppe: Enveloppe = { requestId: parsed.data.requestId, baseRevision: parsed.data.baseRevision, contract: CONTRAT_COMMANDES, label: `${mode === "annuler" ? "Annuler" : "Rétablir"} : ${cible.label}`, commands: [inverse] };
  await repondre(res, project.id, await validerLot(project, req.user!.id, enveloppe, mode === "annuler" ? "annulation" : "retablissement", cible.id, enveloppe.label));
}

atelierCommandsRouter.post("/commands/annuler", corps, (req, res) => inverser(req, res, "annuler"));
atelierCommandsRouter.post("/commands/retablir", corps, (req, res) => inverser(req, res, "retablir"));


