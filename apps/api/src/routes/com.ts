/**
 * Communication (COM, Issue #280, docs/workstreams/communication/PLAN.md) — monté sous `/projects/:projectId/com` :
 *
 *   GET    /conversations[?contexte=type:ref]       → conversations lisibles (audience recalculée), non lues, contexte résolu
 *   POST   /conversations                           → { mode, title?, audience?, participantIds?, context? } : 201
 *   GET    /conversations/:id                       → fil : messages lisibles (depuis l'historique reçu), participants,
 *                                                     destinataires réels, journal, droits
 *   POST   /conversations/:id/lu                    → lecture enregistrée (et ouverture des messages des autres)
 *   PATCH  /conversations/:id/audience              → { audience } : action distincte et journalisée (COM-R1)
 *   POST   /conversations/:id/participants          → { userId, historique: tout | depuis-ajout } (COM-D4)
 *   DELETE /conversations/:id/participants/:userId  → retrait (gestionnaire, ou soi-même)
 *   PUT    /conversations/:id/animateur             → { userId } : transfert de l'animation (journalisé)
 *   POST   /conversations/:id/messages              → { body, replyToId?, refs?, mentions?, ackRequired?, urgent?,
 *                                                     clientRequestId?, capturedAt? } : 201 ; rejeu 200 (COM-6)
 *   PATCH  /messages/:id                            → { body } : modification par l'auteur, version conservée (COM-D6)
 *   DELETE /messages/:id                            → retrait par l'auteur, version conservée
 *   GET    /messages/:id/versions                   → textes remplacés
 *   POST   /messages/:id/accuse                     → accusé de réception (COM-R6)
 *   POST   /conversations/:id/partages/apercu       → { messageIds, cibleId, note? } : destinataires, contenu, empreinte
 *   POST   /conversations/:id/partages              → idem + { empreinte } : 201 ; 409 si l'audience a changé (COM-R4)
 *   POST   /messages/:id/actions/apercu             → action liée : demande | observation-studio (COM-R7)
 *   POST   /messages/:id/actions                    → idem + { empreinte } : 201
 *   GET    /responsabilites                          → propriétaire : responsabilités ouvertes par personne (COM-7)
 *   GET    /activite[?filtre=&auteur=&depuis=&etape=] → activité du projet autorisée (concept « Project activity ») :
 *                                                     messages, demandes, observations, tâches, décisions, revues et
 *                                                     diffusions Studio, chacun avec son libellé et sa source
 *   POST   /conversations/:id/pieces               → photo brute (JPEG ou PNG, 2 Mo et 2 560 px au plus, en-tête facultatif
 *                                                     X-Client-Request-Id) : métadonnées retirées, 201 ; rejeu 200 (COM-13)
 *   GET    /pieces/:id                             → la photo, à qui lit son message (l'auteur seul tant qu'elle n'est pas jointe)
 *   GET    /plan?studyId&variantId[&revisionId]    → plan SVG d'une révision exacte d'une variante Studio (épingles)
 *   GET    /revues                                  → revues Studio liées (« Requests and reviews ») : état relu à la source
 *
 * Toute route relit l'accès courant (`loadProjectAccess`) : une conversation illisible est introuvable (404).
 */
import { Router, raw, type NextFunction, type Request, type Response } from "express";
import { exportStudioSvg, accord } from "@parcours/atelier-model";
import { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  collabDemandeEvents, studioComments, studioObservationDecisions, studioObservationEvents, studioObservationTaskEvents, studioObservationTasks, studioObservations,
  studioPublicationEvents, studioPublications, studioStudies, studioVariants,
  comPieces, collabDemandes, comConversations, comEvents, comLinks, comMessageVersions, comMessages, comParticipants, comReads, comReceipts, users,
  type ComAudience, type ComEpingle, type ComLocalisation, type ComRef,
} from "../db/schema.js";
import { audienceSchema, audienceVisible, seesTeam } from "../lib/audience.js";
import {
  chargerConversation, COM_REF_TYPES, ComError, comptesDuProjet, destinataires, emails, introuvable, lecteur, participationsDe, resoudreRefs, validerContexte,
  type ConversationChargee,
} from "../lib/com.js";
import {
  audiencePermise, COM_AUDIENCES, debutHistorique, empreinteApercu, empreinteEnvoi, extrait, libelleAudience, peutEcrire, peutGerer, peutLire, refusChangementAudience,
  trierMentions, type Lecteur,
} from "../lib/com-audience.js";
import { creerDemande, demandesDeBoite } from "../lib/demandes.js";
import { aujourdHui, enRetard } from "../lib/demandes-regles.js";
import { newId } from "../lib/ids.js";
import { loadProjectAccessMany, projectOr404, type AccessibleProject } from "../lib/owned-project.js";
import { readStudioContext, StudioRequestError } from "../lib/studio-commands.js";
import { nettoyerPhoto, PhotoRefusee, positionValide } from "../lib/com-images.js";
import { openStudioObservation } from "../lib/studio-observations-suivi.js";
import { envoyerFichier, rangerFichier } from "../lib/stockage-objet/index.js";
import { requireAuth } from "../middleware/require-auth.js";

export const comRouter = Router({ mergeParams: true });
comRouter.use(requireAuth);

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Nombre de messages renvoyés par la lecture d'un fil : les plus récents (`anterieurs` compte les autres). */
export const FENETRE_MESSAGES = 500;

const endpoint = (f: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response, next: NextFunction) => {
  try { await f(req, res); }
  catch (e) {
    if (e instanceof ComError || e instanceof StudioRequestError) res.status(e.status).json(e.body);
    else if (e instanceof PhotoRefusee) res.status(e.status).json({ error: e.code, message: e.message });
    else next(e);
  }
};
const pid = (req: Request) => String((req.params as Record<string, string>)["projectId"] ?? "");
const param = (req: Request, k: string) => String((req.params as Record<string, string>)[k] ?? "");
function corps<S extends z.ZodTypeAny>(schema: S, req: Request): z.infer<S> {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw new ComError(400, { error: "invalid_input", details: parsed.error.flatten() });
  return parsed.data as z.infer<S>;
}

const refSchema = z.object({ type: z.enum(COM_REF_TYPES), id: z.string().trim().min(1).max(256) }).strict();
const idSchema = z.string().min(1).max(256);

// ---------------------------------------------------------------------------------------------------------------------
// Vues

async function vueConversation(c: ConversationChargee, projectCode: string, comptes: Awaited<ReturnType<typeof comptesDuProjet>>, nonLus: number) {
  const { conv, participations, moi } = c;
  const dest = destinataires(conv.audience, comptes, participations);
  const actifs = [...participations.entries()].filter(([, p]) => p.removedAt === null).map(([id]) => id);
  const mails = await emails([...actifs, conv.stewardId]);
  const contexte = conv.contextType && conv.contextType !== "projet" && conv.contextRef
    ? (await resoudreRefs(conv.projectId, [{ type: conv.contextType as ComRef["type"], id: conv.contextRef }], moi.userId, moi.role!))[0] ?? null
    : null;
  return {
    id: conv.id, mode: conv.mode, title: conv.title, audience: conv.audience,
    audienceLabel: libelleAudience(conv.audience, { code: projectCode }, conv.audience === "participants" ? actifs.map((id) => mails.get(id) ?? "?").sort() : []),
    context: conv.contextType ? { type: conv.contextType, ref: conv.contextRef, revision: conv.contextRevision, label: contexte?.label ?? (conv.contextType === "projet" ? "Projet" : null), accessible: contexte?.accessible ?? conv.contextType === "projet", lien: contexte?.lien } : null,
    steward: { id: conv.stewardId, email: mails.get(conv.stewardId) ?? "?" },
    destinataires: dest.length,
    lastMessageAt: conv.lastMessageAt.toISOString(), createdAt: conv.createdAt.toISOString(),
    nonLus,
    peut: { ecrire: peutEcrire(conv.audience, moi), gerer: peutGerer(conv.audience, moi, conv.stewardId) },
  };
}

/** Non lus : messages des autres postérieurs à la dernière lecture (et à l'historique reçu). */
async function nonLusDe(conversationId: string, userId: string, depuis: Date | null): Promise<number> {
  const [r] = await db.select({ at: comReads.lastReadAt }).from(comReads).where(and(eq(comReads.conversationId, conversationId), eq(comReads.userId, userId)));
  const borne = [r?.at, depuis].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(comMessages)
    .where(and(eq(comMessages.conversationId, conversationId), ne(comMessages.authorId, userId), isNull(comMessages.withdrawnAt), ...(borne ? [gt(comMessages.createdAt, borne)] : [])));
  return n?.n ?? 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// Conversations

comRouter.get("/conversations", endpoint(async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const userId = req.user!.id;
  const conds = [eq(comConversations.projectId, access.id)];
  const ctx = typeof req.query["contexte"] === "string" ? req.query["contexte"] : null;
  if (ctx) {
    const i = ctx.indexOf(":");
    conds.push(eq(comConversations.contextType, (i < 0 ? ctx : ctx.slice(0, i)) as never));
    if (i >= 0) conds.push(eq(comConversations.contextRef, ctx.slice(i + 1)));
  }
  const rows = await db.select().from(comConversations).where(and(...conds)).orderBy(desc(comConversations.lastMessageAt)).limit(300);
  const comptes = await comptesDuProjet(access.id);
  const out = [];
  for (const conv of rows) {
    const participations = await participationsDe(conv.id);
    const moi = lecteur(userId, access.role, participations);
    if (!peutLire(conv.audience, moi)) continue;
    out.push(await vueConversation({ access, conv, participations, moi }, access.code, comptes, await nonLusDe(conv.id, userId, debutHistorique(conv.audience, moi))));
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ conversations: out, membres: [...comptes.entries()].map(([id, c]) => ({ id, email: c.email, role: c.role })).sort((a, b) => a.email.localeCompare(b.email)) });
}));

const creationSchema = z.object({
  mode: z.enum(["contexte", "groupe", "direct"]),
  title: z.string().trim().max(200).optional(),
  audience: z.enum(COM_AUDIENCES).optional(),
  participantIds: z.array(idSchema).max(100).optional(),
  context: z.object({ type: z.enum(["projet", "etape", "document", "fichier", "studio-variante", "revision-atelier"]), ref: z.string().trim().max(256).nullable().optional(), revision: z.string().trim().max(128).nullable().optional() }).strict().optional(),
}).strict();

comRouter.post("/conversations", endpoint(async (req, res) => {
  const access = await projectOr404(req, res, "comment");
  if (!access) return;
  const input = corps(creationSchema, req);
  const userId = req.user!.id;
  const audience: ComAudience = input.mode === "contexte" ? input.audience ?? "equipe" : "participants";
  if (!audiencePermise(input.mode, audience)) throw new ComError(422, { error: "audience_fixe", message: "Une conversation directe ou de groupe est limitée à ses participants." });
  if (audience === "equipe" && !seesTeam(access.role)) throw new ComError(422, { error: "audience_interdite", message: "Un lecteur n'écrit pas dans une audience réservée à l'équipe qu'il ne lit pas." });
  const comptes = await comptesDuProjet(access.id);
  const autres = [...new Set((input.participantIds ?? []).filter((id) => id !== userId))];
  if (audience === "participants") {
    if (input.mode === "direct" && autres.length !== 1) throw new ComError(422, { error: "participants_invalides", message: "Une conversation directe réunit exactement deux personnes." });
    if (!autres.length) throw new ComError(422, { error: "participants_invalides", message: "Nommez au moins un autre participant." });
    const hors = autres.filter((id) => !comptes.has(id));
    if (hors.length) throw new ComError(422, { error: "participants_hors_projet", message: "Chaque participant doit être membre du projet.", participants: hors });
  } else if (autres.length) throw new ComError(422, { error: "participants_inutiles", message: "Une audience « équipe » ou « projet » suit les rôles du projet : aucun participant à nommer." });
  if (input.mode === "contexte" && !input.context) throw new ComError(422, { error: "contexte_requis", message: "Un fil contextuel déclare son contexte (projet, étape, document, fichier, variante, révision)." });
  if (input.mode !== "contexte" && input.context) throw new ComError(422, { error: "contexte_inutile", message: "Une conversation directe ou de groupe n'a pas de contexte : mentionnez l'élément dans un message." });
  if (input.context) await validerContexte(access.id, input.context.type, input.context.ref, userId, access.role);
  const mails = await emails([userId, ...autres]);
  const title = input.title?.trim() || (input.mode === "direct" ? `${mails.get(userId)} ↔ ${mails.get(autres[0]!)}` : "");
  if (!title) throw new ComError(422, { error: "titre_requis", message: "Donnez un titre à la conversation." });
  const id = newId("com_conversation");
  await db.transaction(async (tx) => {
    await tx.insert(comConversations).values({
      id, projectId: access.id, mode: input.mode, title, audience,
      contextType: input.context?.type ?? null, contextRef: input.context?.ref ?? null, contextRevision: input.context?.revision ?? null,
      stewardId: userId, createdBy: userId,
    });
    if (audience === "participants") for (const u of [userId, ...autres]) await tx.insert(comParticipants).values({ conversationId: id, userId: u, addedBy: userId });
    await tx.insert(comEvents).values({ conversationId: id, actorId: userId, action: "creer", detail: { mode: input.mode, audience, participants: audience === "participants" ? [userId, ...autres] : [] } });
  });
  const c = await chargerConversation(access.id, id, userId);
  res.status(201).json(await vueConversation(c, access.code, comptes, 0));
}));

comRouter.get("/conversations/:conversationId", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const c = await chargerConversation(pid(req), param(req, "conversationId"), userId);
  const { access, conv, participations, moi } = c;
  const comptes = await comptesDuProjet(access.id);
  const debut = debutHistorique(conv.audience, moi);
  // Fenêtre des FENETRE_MESSAGES derniers messages (les plus récents, jamais les seuls plus anciens) ; `anterieurs` dit
  // combien de messages plus anciens ne sont pas renvoyés.
  const filtreFil = and(eq(comMessages.conversationId, conv.id), ...(debut ? [gt(comMessages.createdAt, new Date(debut.getTime() - 1))] : []));
  const rows = (await db.select().from(comMessages).where(filtreFil).orderBy(desc(comMessages.createdAt), desc(comMessages.id)).limit(FENETRE_MESSAGES)).reverse();
  const [{ total } = { total: 0 }] = await db.select({ total: sql<number>`count(*)::int` }).from(comMessages).where(filtreFil);
  const anterieurs = Math.max(0, total - rows.length);
  const ids = rows.map((m) => m.id);
  const receipts = ids.length ? await db.select().from(comReceipts).where(inArray(comReceipts.messageId, ids)) : [];
  const versions = ids.length ? await db.select({ messageId: comMessageVersions.messageId, n: sql<number>`count(*)::int` }).from(comMessageVersions).where(inArray(comMessageVersions.messageId, ids)).groupBy(comMessageVersions.messageId) : [];
  const links = ids.length ? await db.select().from(comLinks).where(inArray(comLinks.messageId, ids)) : [];
  const pieces = ids.length ? await db.select({ id: comPieces.id, messageId: comPieces.messageId, mime: comPieces.mime, width: comPieces.width, height: comPieces.height, size: comPieces.size }).from(comPieces).where(inArray(comPieces.messageId, ids)).orderBy(asc(comPieces.createdAt)) : [];
  const variantes = new Map<string, string | null>();
  for (const m of rows) if (m.epingle && !variantes.has(m.epingle.variantId)) variantes.set(m.epingle.variantId, (await resoudreRefs(access.id, [{ type: "studio-variante", id: m.epingle.variantId }], userId, access.role))[0]?.label ?? null);
  const dest = destinataires(conv.audience, comptes, participations);
  const mails = await emails([...rows.flatMap((m) => [m.authorId, ...m.mentions]), ...participations.keys(), conv.stewardId]);
  const gere = peutGerer(conv.audience, moi, conv.stewardId);
  const messages = [];
  for (const m of rows) {
    const mine = m.authorId === userId;
    const recus = receipts.filter((r) => r.messageId === m.id);
    const moiRecu = recus.find((r) => r.userId === userId);
    const attendus = dest.filter((d) => d.userId !== m.authorId);
    const lien = links.find((l) => l.messageId === m.id);
    const refs = m.withdrawnAt ? [] : await resoudreRefs(access.id, [...m.refs, ...(lien ? [{ type: lien.targetType, id: lien.targetId } as ComRef] : [])], userId, access.role);
    messages.push({
      id: m.id, author: { id: m.authorId, email: mails.get(m.authorId) ?? "?", aAcces: !!comptes.get(m.authorId) && peutLire(conv.audience, lecteur(m.authorId, comptes.get(m.authorId)!.role, participations)) },
      body: m.withdrawnAt ? null : m.body, nature: m.nature, replyToId: m.replyToId,
      refs, mentions: m.mentions.map((id) => ({ id, email: mails.get(id) ?? "?" })),
      ackRequired: m.ackRequired, urgent: m.urgent, capturedAt: m.capturedAt?.toISOString() ?? null, createdAt: m.createdAt.toISOString(),
      editedAt: m.editedAt?.toISOString() ?? null, withdrawn: !!m.withdrawnAt, versions: versions.find((v) => v.messageId === m.id)?.n ?? 0, mine,
      partage: m.nature === "partage" && m.sharedFrom ? { depuis: "une autre conversation" } : null,
      // Photos, épingle et position : jamais redonnées pour un message retiré ; l'accès support ne reçoit aucune photo.
      pieces: m.withdrawnAt || access.role === "support" ? [] : pieces.filter((x) => x.messageId === m.id).map(({ messageId: _m, ...x }) => x),
      epingle: m.withdrawnAt || !m.epingle ? null : { ...m.epingle, variante: variantes.get(m.epingle.variantId) ?? null },
      localisation: m.withdrawnAt ? null : m.localisation,
      moi: { openedAt: moiRecu?.openedAt?.toISOString() ?? null, acknowledgedAt: moiRecu?.acknowledgedAt?.toISOString() ?? null },
      // États de remise (COM-R6) : visibles de l'auteur et du gestionnaire seulement.
      remise: mine || gere ? {
        destinataires: attendus.length,
        ouverts: attendus.filter((d) => recus.some((r) => r.userId === d.userId && r.openedAt)).length,
        accuses: attendus.filter((d) => recus.some((r) => r.userId === d.userId && r.acknowledgedAt)).length,
        enAttente: m.ackRequired ? attendus.filter((d) => !recus.some((r) => r.userId === d.userId && r.acknowledgedAt)).map((d) => d.email) : [],
      } : null,
    });
  }
  const evts = await db.select({ e: comEvents, email: users.email }).from(comEvents).innerJoin(users, eq(users.id, comEvents.actorId)).where(eq(comEvents.conversationId, conv.id)).orderBy(asc(comEvents.id));
  const evMails = await emails(evts.flatMap(({ e }) => [e.detail["userId"], e.detail["de"], e.detail["vers"]].filter((x): x is string => typeof x === "string")));
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    ...(await vueConversation(c, access.code, comptes, 0)),
    messages,
    anterieurs,
    participants: [...participations.entries()].map(([id, p]) => ({
      id, email: mails.get(id) ?? "?", addedAt: p.addedAt.toISOString(), historyFrom: p.historyFrom?.toISOString() ?? null, removedAt: p.removedAt?.toISOString() ?? null,
      aAcces: !!comptes.get(id) && comptes.get(id)!.role !== "support",
    })),
    destinatairesListe: dest.map((d) => d.email),
    journal: evts.map(({ e, email }) => ({
      id: e.id, action: e.action, acteur: email, at: e.at.toISOString(),
      detail: { ...e.detail, ...(typeof e.detail["userId"] === "string" ? { email: evMails.get(e.detail["userId"]) } : {}), ...(typeof e.detail["de"] === "string" ? { deEmail: evMails.get(e.detail["de"]) } : {}), ...(typeof e.detail["vers"] === "string" ? { versEmail: evMails.get(e.detail["vers"]) } : {}) },
    })),
  });
}));

comRouter.post("/conversations/:conversationId/lu", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const { conv, moi } = await chargerConversation(pid(req), param(req, "conversationId"), userId);
  const now = new Date();
  const debut = debutHistorique(conv.audience, moi);
  await db.transaction(async (tx) => {
    await tx.insert(comReads).values({ conversationId: conv.id, userId, lastReadAt: now }).onConflictDoUpdate({ target: [comReads.conversationId, comReads.userId], set: { lastReadAt: now } });
    // Ouverture enregistrée pour les seuls messages affichés (la même fenêtre que la lecture du fil), jamais au-delà.
    const fenetre = await tx.select({ id: comMessages.id, authorId: comMessages.authorId }).from(comMessages)
      .where(and(eq(comMessages.conversationId, conv.id), ...(debut ? [gt(comMessages.createdAt, new Date(debut.getTime() - 1))] : [])))
      .orderBy(desc(comMessages.createdAt), desc(comMessages.id)).limit(FENETRE_MESSAGES);
    const autres = fenetre.filter((m) => m.authorId !== userId);
    // BD-4 : une seule instruction pour toute la fenêtre (jusqu'à FENETRE_MESSAGES), au lieu d'une écriture par message.
    if (autres.length) await tx.insert(comReceipts).values(autres.map((m) => ({ messageId: m.id, userId, openedAt: now }))).onConflictDoUpdate({ target: [comReceipts.messageId, comReceipts.userId], set: { openedAt: sql`coalesce(${comReceipts.openedAt}, ${now.toISOString()}::timestamptz)` } });
  });
  res.json({ lu: now.toISOString() });
}));

/** Rôle courant et participation de chaque auteur (contrôle d'un changement d'audience). */
async function auteursDe(tx: Tx, c: ConversationChargee): Promise<Lecteur[]> {
  const ids = await tx.selectDistinct({ id: comMessages.authorId }).from(comMessages).where(and(eq(comMessages.conversationId, c.conv.id), isNull(comMessages.withdrawnAt)));
  const comptes = await comptesDuProjet(c.access.id, tx);
  return ids.map(({ id }) => lecteur(id, comptes.get(id)?.role ?? null, c.participations));
}

comRouter.patch("/conversations/:conversationId/audience", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const { audience } = corps(z.object({ audience: z.enum(COM_AUDIENCES) }).strict(), req);
  await db.transaction(async (tx) => {
    const c = await chargerConversation(pid(req), param(req, "conversationId"), userId, tx);
    await tx.select({ id: comConversations.id }).from(comConversations).where(eq(comConversations.id, c.conv.id)).for("update");
    if (!peutGerer(c.conv.audience, c.moi, c.conv.stewardId)) throw new ComError(403, { error: "forbidden", message: "Seuls l'animateur de la conversation et le propriétaire du projet changent son audience." });
    if (audience === "participants") throw new ComError(409, { error: "audience_participants", message: "Pour restreindre à des personnes nommées, créez une conversation de groupe et partagez-y un extrait." });
    const refus = refusChangementAudience(c.conv.mode, c.conv.audience, audience, await auteursDe(tx, c));
    if (refus) throw new ComError(refus.status, refus.body);
    if (audience === "equipe" && !seesTeam(c.access.role)) throw new ComError(403, { error: "forbidden", message: "Seul un membre de l'équipe réserve une conversation à l'équipe." });
    await tx.update(comConversations).set({ audience }).where(eq(comConversations.id, c.conv.id));
    if (c.conv.audience === "participants") await tx.update(comParticipants).set({ removedAt: new Date() }).where(and(eq(comParticipants.conversationId, c.conv.id), isNull(comParticipants.removedAt)));
    await tx.insert(comEvents).values({ conversationId: c.conv.id, actorId: userId, action: "audience", detail: { avant: c.conv.audience, apres: audience } });
  });
  const c2 = await chargerConversation(pid(req), param(req, "conversationId"), userId).catch(() => null);
  res.json(c2 ? await vueConversation(c2, c2.access.code, await comptesDuProjet(c2.access.id), 0) : { id: param(req, "conversationId"), audience, retire: true });
}));

comRouter.post("/conversations/:conversationId/participants", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const input = corps(z.object({ userId: idSchema, historique: z.enum(["tout", "depuis-ajout"]) }).strict(), req);
  await db.transaction(async (tx) => {
    const c = await chargerConversation(pid(req), param(req, "conversationId"), userId, tx);
    if (!peutGerer(c.conv.audience, c.moi, c.conv.stewardId)) throw new ComError(403, { error: "forbidden", message: "Seuls l'animateur et le propriétaire ajoutent des participants." });
    if (c.conv.audience !== "participants") throw new ComError(409, { error: "audience_par_roles", message: "Cette conversation suit les rôles du projet : aucun participant à ajouter." });
    if (c.conv.mode === "direct") throw new ComError(409, { error: "conversation_directe", message: "Une conversation directe réunit deux personnes : créez un groupe." });
    const comptes = await comptesDuProjet(c.access.id, tx);
    if (!comptes.has(input.userId)) throw new ComError(422, { error: "participants_hors_projet", message: "Le participant doit être membre du projet." });
    const p = c.participations.get(input.userId);
    if (p && p.removedAt === null) throw new ComError(409, { error: "deja_participant", message: "Cette personne participe déjà." });
    const now = new Date();
    const historyFrom = input.historique === "tout" ? null : now;
    await tx.insert(comParticipants).values({ conversationId: c.conv.id, userId: input.userId, addedBy: userId, addedAt: now, historyFrom })
      .onConflictDoUpdate({ target: [comParticipants.conversationId, comParticipants.userId], set: { addedBy: userId, addedAt: now, historyFrom, removedAt: null } });
    await tx.insert(comEvents).values({ conversationId: c.conv.id, actorId: userId, action: "participant-ajoute", detail: { userId: input.userId, historique: input.historique } });
  });
  res.status(201).json({ ok: true });
}));

comRouter.delete("/conversations/:conversationId/participants/:userId", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const cible = param(req, "userId");
  await db.transaction(async (tx) => {
    const c = await chargerConversation(pid(req), param(req, "conversationId"), userId, tx);
    if (cible !== userId && !peutGerer(c.conv.audience, c.moi, c.conv.stewardId)) throw new ComError(403, { error: "forbidden", message: "Seuls l'animateur et le propriétaire retirent un participant ; chacun peut se retirer." });
    if (c.conv.mode === "direct") throw new ComError(409, { error: "conversation_directe", message: "Une conversation directe garde ses deux participants." });
    const p = c.participations.get(cible);
    if (!p || p.removedAt) return introuvable();
    await tx.update(comParticipants).set({ removedAt: new Date() }).where(and(eq(comParticipants.conversationId, c.conv.id), eq(comParticipants.userId, cible)));
    await tx.insert(comEvents).values({ conversationId: c.conv.id, actorId: userId, action: "participant-retire", detail: { userId: cible } });
  });
  res.status(204).end();
}));

comRouter.put("/conversations/:conversationId/animateur", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const input = corps(z.object({ userId: idSchema }).strict(), req);
  await db.transaction(async (tx) => {
    const c = await chargerConversation(pid(req), param(req, "conversationId"), userId, tx);
    if (!peutGerer(c.conv.audience, c.moi, c.conv.stewardId)) throw new ComError(403, { error: "forbidden", message: "Seuls l'animateur et le propriétaire transfèrent l'animation." });
    const comptes = await comptesDuProjet(c.access.id, tx);
    const cand = comptes.get(input.userId);
    if (!cand || !peutEcrire(c.conv.audience, lecteur(input.userId, cand.role, c.participations))) throw new ComError(422, { error: "animateur_sans_acces", message: "Le nouvel animateur doit lire et écrire dans la conversation." });
    await tx.update(comConversations).set({ stewardId: input.userId }).where(eq(comConversations.id, c.conv.id));
    await tx.insert(comEvents).values({ conversationId: c.conv.id, actorId: userId, action: "animation", detail: { de: c.conv.stewardId, vers: input.userId } });
  });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------------------------------------------------------------
// Messages

/** Photos jointes à un même message au plus. */
export const PIECES_PAR_MESSAGE = 6;

const messageSchema = z.object({
  body: z.string().trim().min(1, "Message vide").max(8000),
  replyToId: idSchema.nullable().optional(),
  refs: z.array(refSchema).max(20).optional(),
  mentions: z.array(idSchema).max(50).optional(),
  ackRequired: z.boolean().optional(),
  urgent: z.boolean().optional(),
  clientRequestId: z.string().min(1).max(128).optional(),
  capturedAt: z.string().datetime({ offset: true }).optional(),
  /** Photos déjà téléversées dans cette conversation par l'auteur (COM-13). */
  pieces: z.array(idSchema).max(PIECES_PAR_MESSAGE).optional(),
  /** Épingle sur le plan d'une révision exacte (COM-D18). */
  epingle: z.object({
    studyId: idSchema, variantId: idSchema, revisionId: idSchema,
    point: z.object({ x: z.number().finite(), y: z.number().finite() }).strict(),
    objetIds: z.array(z.string().min(1).max(256)).max(20).optional(),
  }).strict().optional(),
  /** Position déclarée par l'auteur (COM-D16), repère geographic. */
  localisation: z.object({ lat: z.number(), lon: z.number(), precisionM: z.number().nullable().optional(), captureeLe: z.string().datetime({ offset: true }).nullable().optional() }).strict().optional(),
}).strict();

/** Identifiants des éléments d'une révision Studio (objets, cotes, annotations, architecture) : objets cités d'une épingle. */
function idsDeRevision(doc: { objects: { id: string }[]; dimensions?: { id: string }[]; annotations?: { id: string }[]; architecture?: { id: string }[] }): Set<string> {
  return new Set([...doc.objects, ...(doc.dimensions ?? []), ...(doc.annotations ?? []), ...(doc.architecture ?? [])].map((o) => o.id));
}

/** Épingle validée contre la révision exacte qu'elle cite (lecture Studio de l'auteur), sinon 422. */
async function epingleValidee(projectId: string, userId: string, e: NonNullable<z.infer<typeof messageSchema>["epingle"]>): Promise<ComEpingle> {
  let doc;
  try { doc = (await readStudioContext(db, { projectId, studyId: e.studyId, variantId: e.variantId }, userId, e.revisionId)).revision.document; }
  catch (err) {
    if (err instanceof StudioRequestError) throw new ComError(422, { error: "epingle_invalide", message: "La révision épinglée est introuvable dans cette variante." });
    throw err;
  }
  const objetIds = [...new Set(e.objetIds ?? [])];
  const connus = idsDeRevision(doc as never);
  const inconnus = objetIds.filter((id) => !connus.has(id));
  if (inconnus.length) throw new ComError(422, { error: "epingle_invalide", message: inconnus.length < 2 ? "Objet absent de la révision épinglée." : "Objets absents de la révision épinglée.", objetIds: inconnus });
  if (Math.abs(e.point.x) > 1e6 || Math.abs(e.point.y) > 1e6) throw new ComError(422, { error: "epingle_invalide", message: "Point d'épingle hors du plan." });
  return { type: "studio-variante", studyId: e.studyId, variantId: e.variantId, revisionId: e.revisionId, point: e.point, repere: "local", objetIds };
}

comRouter.post("/conversations/:conversationId/messages", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const input = corps(messageSchema, req);
  const contenu = {
    body: input.body, replyToId: input.replyToId ?? null, refs: input.refs ?? [], mentions: [...new Set(input.mentions ?? [])].sort(), ackRequired: !!input.ackRequired, urgent: !!input.urgent,
    pieces: [...new Set(input.pieces ?? [])].sort(), epingle: input.epingle ?? null, localisation: input.localisation ?? null,
  };
  if (contenu.localisation && !positionValide(contenu.localisation)) throw new ComError(422, { error: "position_invalide", message: "Position hors des bornes WGS84 (latitude ±90°, longitude ±180°) ou précision invalide." });
  const hash = empreinteEnvoi({ conversationId: param(req, "conversationId"), ...contenu });
  const r = await db.transaction(async (tx) => {
    if (input.clientRequestId) {
      const [prev] = await tx.select({ id: comMessages.id, hash: comMessages.payloadHash, conversationId: comMessages.conversationId }).from(comMessages).where(and(eq(comMessages.authorId, userId), eq(comMessages.clientRequestId, input.clientRequestId))).limit(1);
      if (prev) {
        // Rejeu (file hors ligne) : l'accès est relu avant de confirmer — un compte révoqué n'apprend rien de plus.
        await chargerConversation(pid(req), prev.conversationId, userId, tx);
        if (prev.hash !== hash) throw new ComError(409, { error: "request_conflict", message: "Cet identifiant de requête est déjà utilisé pour un autre contenu." });
        return { id: prev.id, replayed: true, sansAcces: [] as string[] };
      }
    }
    const c = await chargerConversation(pid(req), param(req, "conversationId"), userId, tx);
    if (!peutEcrire(c.conv.audience, c.moi)) throw new ComError(403, { error: "forbidden", message: "Lecture seule : vous ne pouvez pas écrire dans cette conversation." });
    if (contenu.replyToId) {
      const [parent] = await tx.select({ id: comMessages.id }).from(comMessages).where(and(eq(comMessages.id, contenu.replyToId), eq(comMessages.conversationId, c.conv.id))).limit(1);
      if (!parent) throw new ComError(422, { error: "reponse_invalide", message: "Le message auquel vous répondez n'est pas dans cette conversation." });
    }
    await resoudreRefs(c.access.id, contenu.refs, userId, c.access.role, true, tx);
    const comptes = await comptesDuProjet(c.access.id, tx);
    const lecteurs = new Map([...comptes.entries()].map(([id, cpt]) => [id, lecteur(id, cpt.role, c.participations)]));
    const tri = trierMentions(contenu.mentions, lecteurs, c.conv.audience);
    if (tri.horsProjet.length) throw new ComError(422, { error: "mention_hors_projet", message: "Une mention ne peut viser qu'un membre du projet : elle n'ouvre aucun accès.", mentions: tri.horsProjet });
    // Photos : téléversées par l'auteur dans CETTE conversation et encore libres ; une photo absente rend le message
    // incomplet (la preuve doit être arrivée avant que le message n'apparaisse).
    if (contenu.pieces.length) {
      const libres = await tx.select({ id: comPieces.id }).from(comPieces)
        .where(and(inArray(comPieces.id, contenu.pieces), eq(comPieces.authorId, userId), eq(comPieces.conversationId, c.conv.id), isNull(comPieces.messageId))).for("update");
      if (libres.length !== contenu.pieces.length) throw new ComError(422, { error: "pieces_invalides", message: "Chaque photo doit avoir été téléversée par vous dans cette conversation et ne pas être déjà jointe." });
    }
    const epingle = contenu.epingle ? await epingleValidee(c.access.id, userId, contenu.epingle) : null;
    const localisation: ComLocalisation | null = contenu.localisation
      ? { repere: "geographic", lat: contenu.localisation.lat, lon: contenu.localisation.lon, precisionM: contenu.localisation.precisionM ?? null, source: "appareil", captureeLe: contenu.localisation.captureeLe ?? null }
      : null;
    const id = newId("com_message");
    const now = new Date();
    await tx.insert(comMessages).values({
      id, conversationId: c.conv.id, authorId: userId, body: contenu.body, nature: "message", replyToId: contenu.replyToId, refs: contenu.refs, mentions: contenu.mentions,
      ackRequired: contenu.ackRequired, urgent: contenu.urgent, capturedAt: input.capturedAt ? new Date(input.capturedAt) : null, clientRequestId: input.clientRequestId ?? null, payloadHash: hash, createdAt: now,
      epingle, localisation,
    });
    if (contenu.pieces.length) await tx.update(comPieces).set({ messageId: id }).where(inArray(comPieces.id, contenu.pieces));
    await tx.update(comConversations).set({ lastMessageAt: now }).where(eq(comConversations.id, c.conv.id));
    await tx.insert(comReads).values({ conversationId: c.conv.id, userId, lastReadAt: now }).onConflictDoUpdate({ target: [comReads.conversationId, comReads.userId], set: { lastReadAt: now } });
    return { id, replayed: false, sansAcces: tri.sansAcces };
  });
  const mails = await emails(r.sansAcces);
  res.setHeader("Idempotent-Replayed", String(r.replayed));
  res.status(r.replayed ? 200 : 201).json({ id: r.id, replayed: r.replayed, mentionsSansAcces: r.sansAcces.map((id) => mails.get(id) ?? "?") });
}));

/** Message de l'utilisateur dans ce projet, conversation lisible, sinon 404. */
async function messageDe(tx: Tx | typeof db, req: Request, userId: string) {
  const [m] = await tx.select().from(comMessages).where(eq(comMessages.id, param(req, "messageId"))).limit(1);
  if (!m) return introuvable();
  const c = await chargerConversation(pid(req), m.conversationId, userId, tx);
  const debut = debutHistorique(c.conv.audience, c.moi);
  if (debut && m.createdAt < debut) return introuvable();
  return { m, c };
}

comRouter.patch("/messages/:messageId", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const { body } = corps(z.object({ body: z.string().trim().min(1).max(8000) }).strict(), req);
  await db.transaction(async (tx) => {
    const { m, c } = await messageDe(tx, req, userId);
    if (m.authorId !== userId) throw new ComError(403, { error: "forbidden", message: "Seul l'auteur modifie son message." });
    if (m.nature !== "message" || m.withdrawnAt) throw new ComError(409, { error: "message_fige", message: "Un message retiré, de partage ou d'action ne se modifie pas." });
    if (!peutEcrire(c.conv.audience, c.moi)) throw new ComError(403, { error: "forbidden", message: "Lecture seule." });
    if (body === m.body) return;
    await tx.insert(comMessageVersions).values({ messageId: m.id, body: m.body, reason: "modification" });
    await tx.update(comMessages).set({ body, editedAt: new Date() }).where(eq(comMessages.id, m.id));
    await tx.insert(comEvents).values({ conversationId: m.conversationId, actorId: userId, action: "modification-message", detail: { messageId: m.id } });
  });
  res.json({ ok: true });
}));

comRouter.delete("/messages/:messageId", endpoint(async (req, res) => {
  const userId = req.user!.id;
  await db.transaction(async (tx) => {
    const { m } = await messageDe(tx, req, userId);
    if (m.authorId !== userId) throw new ComError(403, { error: "forbidden", message: "Seul l'auteur retire son message." });
    if (m.withdrawnAt) return;
    if (m.nature !== "message") throw new ComError(409, { error: "message_fige", message: "Un message de partage ou d'action ne se retire pas." });
    await tx.insert(comMessageVersions).values({ messageId: m.id, body: m.body, reason: "retrait" });
    await tx.update(comMessages).set({ body: "", withdrawnAt: new Date() }).where(eq(comMessages.id, m.id));
    await tx.insert(comEvents).values({ conversationId: m.conversationId, actorId: userId, action: "retrait-message", detail: { messageId: m.id } });
  });
  res.status(204).end();
}));

comRouter.get("/messages/:messageId/versions", endpoint(async (req, res) => {
  const { m } = await messageDe(db, req, req.user!.id);
  const rows = await db.select().from(comMessageVersions).where(eq(comMessageVersions.messageId, m.id)).orderBy(asc(comMessageVersions.id));
  // Le texte d'un message retiré n'est jamais redonné, ni sa dernière version ni aucune version modifiée avant le
  // retrait : seules la date et la nature de chaque remplacement le sont.
  res.json(rows.map((v) => ({ replacedAt: v.replacedAt.toISOString(), reason: v.reason, body: m.withdrawnAt || v.reason === "retrait" ? null : v.body })));
}));

comRouter.post("/messages/:messageId/accuse", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const { m, c } = await messageDe(db, req, userId);
  if (!m.ackRequired) throw new ComError(409, { error: "accuse_non_demande", message: "Ce message ne demande pas d'accusé de réception." });
  if (m.authorId === userId) throw new ComError(409, { error: "accuse_auteur", message: "L'auteur n'accuse pas réception de son propre message." });
  if (!peutEcrire(c.conv.audience, c.moi)) throw new ComError(403, { error: "forbidden", message: "Lecture seule." });
  const now = new Date();
  await db.insert(comReceipts).values({ messageId: m.id, userId, openedAt: now, acknowledgedAt: now })
    .onConflictDoUpdate({ target: [comReceipts.messageId, comReceipts.userId], set: { acknowledgedAt: sql`coalesce(${comReceipts.acknowledgedAt}, ${now.toISOString()}::timestamptz)`, openedAt: sql`coalesce(${comReceipts.openedAt}, ${now.toISOString()}::timestamptz)` } });
  res.json({ acknowledgedAt: now.toISOString() });
}));

// ---------------------------------------------------------------------------------------------------------------------
// Photos et épingles (lot COM-13, COM-D15 à COM-D19)

/** Corps brut de 2,5 Mo au plus (la photo nettoyée doit tenir en 2 Mo) ; un corps plus lourd rend 413, jamais 500. */
const corpsPhoto = raw({ type: () => true, limit: "2560kb" });
function lirePhoto(req: Request, res: Response, next: NextFunction) {
  corpsPhoto(req, res, (err?: unknown) => {
    if (err && (err as { type?: string }).type === "entity.too.large") { res.status(413).json({ error: "photo_trop_lourde", message: "La photo dépasse 2 Mo." }); return; }
    next(err);
  });
}

comRouter.post("/conversations/:conversationId/pieces", lirePhoto, endpoint(async (req, res) => {
  const userId = req.user!.id;
  const requete = typeof req.headers["x-client-request-id"] === "string" ? req.headers["x-client-request-id"].slice(0, 128) : null;
  const c = await chargerConversation(pid(req), param(req, "conversationId"), userId);
  if (!peutEcrire(c.conv.audience, c.moi)) throw new ComError(403, { error: "forbidden", message: "Lecture seule : vous ne pouvez pas joindre de photo à cette conversation." });
  const photo = nettoyerPhoto(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
  const vue = (x: { id: string; mime: string; width: number; height: number; size: number }, replayed: boolean) => ({ id: x.id, mime: x.mime, width: x.width, height: x.height, size: x.size, replayed });
  if (requete) {
    const [prev] = await db.select().from(comPieces).where(and(eq(comPieces.authorId, userId), eq(comPieces.clientRequestId, requete))).limit(1);
    if (prev) {
      if (prev.empreinte !== photo.sha256 || prev.conversationId !== c.conv.id) throw new ComError(409, { error: "request_conflict", message: "Cet identifiant de requête est déjà utilisé pour une autre photo." });
      res.status(200).json(vue(prev, true));
      return;
    }
  }
  const id = newId("com_piece");
  // BD-9.1 : photo en base ou dans le stockage objet (FADI_STOCKAGE) ; l'empreinte reste celle du contenu nettoyé.
  const range = await rangerFichier("com_pieces", photo.content, photo.mime);
  try {
    await db.insert(comPieces).values({ id, projectId: c.access.id, conversationId: c.conv.id, authorId: userId, mime: photo.mime, size: photo.content.length, width: photo.width, height: photo.height, empreinte: photo.sha256, content: range.content, objetCle: range.objetCle, clientRequestId: requete });
  } catch (e) {
    // Envoi concurrent du même identifiant : la première écriture l'emporte, le rejeu la relit.
    const [prev] = requete ? await db.select().from(comPieces).where(and(eq(comPieces.authorId, userId), eq(comPieces.clientRequestId, requete))).limit(1) : [];
    if (prev && prev.empreinte === photo.sha256) { res.status(200).json(vue(prev, true)); return; }
    throw e;
  }
  res.status(201).json(vue({ id, mime: photo.mime, width: photo.width, height: photo.height, size: photo.content.length }, false));
}));

comRouter.get("/pieces/:pieceId", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const [ph] = await db.select().from(comPieces).where(and(eq(comPieces.id, param(req, "pieceId")), eq(comPieces.projectId, pid(req)))).limit(1);
  if (!ph) return introuvable();
  const c = await chargerConversation(pid(req), ph.conversationId, userId);
  if (c.access.role === "support") throw new ComError(403, { error: "support_no_export", message: "Accès support en lecture seule : les photos ne sont pas transmises." });
  if (!ph.messageId) { if (ph.authorId !== userId) return introuvable(); }
  else {
    const [m] = await db.select({ createdAt: comMessages.createdAt, withdrawnAt: comMessages.withdrawnAt }).from(comMessages).where(eq(comMessages.id, ph.messageId)).limit(1);
    const debut = debutHistorique(c.conv.audience, c.moi);
    if (!m || m.withdrawnAt || (debut && m.createdAt < debut)) return introuvable();
  }
  res.setHeader("Content-Type", ph.mime);
  res.setHeader("Content-Length", String(ph.size));
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  await envoyerFichier(res, ph, { sha256: ph.empreinte, taille: ph.size });
}));

/** Plan d'une révision exacte d'une variante Studio (SVG, mètres, y inversé) : support de pose et d'affichage des épingles. */
comRouter.get("/plan", endpoint(async (req, res) => {
  const q = req.query as Record<string, unknown>;
  const studyId = typeof q["studyId"] === "string" ? q["studyId"] : "";
  const variantId = typeof q["variantId"] === "string" ? q["variantId"] : "";
  const revisionId = typeof q["revisionId"] === "string" && q["revisionId"] ? q["revisionId"] : undefined;
  if (!studyId || !variantId) throw new ComError(400, { error: "invalid_input", message: "studyId et variantId sont requis." });
  const lu = await readStudioContext(db, { projectId: pid(req), studyId, variantId }, req.user!.id, revisionId);
  const doc = lu.revision.document;
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    studyId, variantId, revisionId: lu.revision.id, tete: lu.revision.id === lu.variant.headRevisionId, variante: `${lu.study.name} · ${lu.variant.name}`,
    svg: exportStudioSvg(doc), objets: [...idsDeRevision(doc as never)],
  });
}));

// ---------------------------------------------------------------------------------------------------------------------
// Partage d'extraits (COM-R4, COM-D9)

const partageSchema = z.object({ messageIds: z.array(idSchema).min(1).max(50), cibleId: idSchema, note: z.string().trim().max(2000).optional(), empreinte: z.string().max(64).optional() }).strict();

async function preparerPartage(req: Request, userId: string, input: z.infer<typeof partageSchema>) {
  const source = await chargerConversation(pid(req), param(req, "conversationId"), userId);
  if (input.cibleId === source.conv.id) throw new ComError(422, { error: "cible_identique", message: "Choisissez une autre conversation." });
  const cible = await chargerConversation(pid(req), input.cibleId, userId);
  if (!peutEcrire(cible.conv.audience, cible.moi)) throw new ComError(403, { error: "forbidden", message: "Vous ne pouvez pas écrire dans la conversation cible." });
  const debut = debutHistorique(source.conv.audience, source.moi);
  const rows = await db.select({ m: comMessages, email: users.email }).from(comMessages).innerJoin(users, eq(users.id, comMessages.authorId))
    .where(and(eq(comMessages.conversationId, source.conv.id), inArray(comMessages.id, input.messageIds), isNull(comMessages.withdrawnAt))).orderBy(asc(comMessages.createdAt));
  const lisibles = rows.filter(({ m }) => !debut || m.createdAt >= debut);
  if (lisibles.length !== new Set(input.messageIds).size) throw new ComError(422, { error: "messages_invalides", message: "Chaque extrait doit être un message lisible (non retiré) de cette conversation." });
  const photos = lisibles.length ? await db.select({ id: comPieces.id, messageId: comPieces.messageId }).from(comPieces).where(inArray(comPieces.messageId, lisibles.map(({ m }) => m.id))).orderBy(asc(comPieces.createdAt)) : [];
  // Les photos des extraits choisis sont recopiées dans la cible (COM-D17) : l'aperçu les compte, l'empreinte les fixe.
  const contenu = lisibles.map(({ m, email }) => ({ id: m.id, auteur: email, at: m.createdAt.toISOString(), texte: m.body, photos: photos.filter((x) => x.messageId === m.id).map((x) => x.id) }));
  const comptes = await comptesDuProjet(cible.access.id);
  const dest = destinataires(cible.conv.audience, comptes, cible.participations).map((d) => d.email);
  const empreinte = empreinteApercu(dest, { contenu, note: input.note ?? "", cible: cible.conv.id });
  return { source, cible, contenu, dest, empreinte };
}

comRouter.post("/conversations/:conversationId/partages/apercu", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const p = await preparerPartage(req, userId, corps(partageSchema, req));
  const mails = await emails([...p.cible.participations.keys()].filter((id) => p.cible.participations.get(id)!.removedAt === null));
  res.json({
    cible: { id: p.cible.conv.id, title: p.cible.conv.title, audienceLabel: libelleAudience(p.cible.conv.audience, { code: p.cible.access.code }, [...mails.values()].sort()) },
    destinataires: p.dest, contenu: p.contenu, empreinte: p.empreinte,
  });
}));

comRouter.post("/conversations/:conversationId/partages", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const input = corps(partageSchema, req);
  const p = await preparerPartage(req, userId, input);
  if (!input.empreinte || input.empreinte !== p.empreinte) throw new ComError(409, { error: "apercu_perime", message: "L'audience ou le contenu ont changé depuis l'aperçu : relisez-le avant de confirmer.", empreinte: p.empreinte });
  const corpsPartage = [input.note?.trim(), ...p.contenu.map((c) => `« ${c.texte} »\n— ${c.auteur}, ${new Date(c.at).toLocaleString("fr-FR", { timeZone: process.env["FADI_TZ"] ?? "Europe/Paris" })}`)].filter(Boolean).join("\n\n");
  const id = newId("com_message");
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(comMessages).values({ id, conversationId: p.cible.conv.id, authorId: userId, body: corpsPartage, nature: "partage", sharedFrom: { conversationId: p.source.conv.id, messageIds: p.contenu.map((c) => c.id) }, createdAt: now });
    const aCopier = p.contenu.flatMap((c) => c.photos);
    if (aCopier.length) {
      const sources = await tx.select().from(comPieces).where(inArray(comPieces.id, aCopier)).orderBy(asc(comPieces.createdAt));
      for (const ph of sources) {
        await tx.insert(comPieces).values({ id: newId("com_piece"), projectId: ph.projectId, conversationId: p.cible.conv.id, messageId: id, authorId: userId, mime: ph.mime, size: ph.size, width: ph.width, height: ph.height, empreinte: ph.empreinte, content: ph.content, objetCle: ph.objetCle, createdAt: now });
      }
    }
    await tx.update(comConversations).set({ lastMessageAt: now }).where(eq(comConversations.id, p.cible.conv.id));
    // La source n'est jamais nommée dans la cible ; la cible ne l'est pas dans la source (audiences différentes).
    await tx.insert(comEvents).values({ conversationId: p.cible.conv.id, actorId: userId, action: "partage-recu", detail: { messageId: id, extraits: p.contenu.length } });
    await tx.insert(comEvents).values({ conversationId: p.source.conv.id, actorId: userId, action: "partage-envoye", detail: { extraits: p.contenu.length } });
  });
  res.status(201).json({ id, conversationId: p.cible.conv.id });
}));

// ---------------------------------------------------------------------------------------------------------------------
// Actions liées (COM-R7, COM-D11) : l'enregistrement est créé par son propriétaire ; COM garde le lien seulement.

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("demande"), question: z.string().trim().min(1).max(4000).optional(), responderId: idSchema, echeance: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), audience: audienceSchema, empreinte: z.string().max(64).optional() }).strict(),
  z.object({ type: z.literal("observation-studio"), studyId: idSchema, variantId: idSchema, responsableId: idSchema, audience: audienceSchema, body: z.string().trim().min(1).max(4000).optional(), empreinte: z.string().max(64).optional() }).strict(),
]);

async function preparerAction(req: Request, userId: string, input: z.infer<typeof actionSchema>) {
  const { m, c } = await messageDe(db, req, userId);
  if (m.withdrawnAt) throw new ComError(409, { error: "message_retire", message: "Un message retiré ne se transforme pas." });
  if (!peutEcrire(c.conv.audience, c.moi)) throw new ComError(403, { error: "forbidden", message: "Lecture seule." });
  if (input.audience === "equipe" && !seesTeam(c.access.role)) throw new ComError(422, { error: "audience_interdite", message: "Un lecteur crée pour tout le projet." });
  const comptes = await comptesDuProjet(c.access.id);
  const dest = [...comptes.entries()].filter(([, cpt]) => audienceVisible(cpt.role, input.audience)).map(([, cpt]) => cpt.email).sort();
  const texte = input.type === "demande" ? input.question ?? m.body : input.body ?? m.body;
  const cibleParams = input.type === "demande" ? { r: input.responderId, e: input.echeance ?? null } : { s: input.studyId, v: input.variantId, r: input.responsableId };
  const empreinte = empreinteApercu(dest, { type: input.type, texte, audience: input.audience, cibleParams, message: m.id });
  return { m, c, dest, texte, empreinte };
}

comRouter.post("/messages/:messageId/actions/apercu", endpoint(async (req, res) => {
  const input = corps(actionSchema, req);
  const p = await preparerAction(req, req.user!.id, input);
  res.json({ type: input.type, audienceLabel: input.audience === "equipe" ? `Visible par : équipe du projet ${p.c.access.code} (propriétaire et éditeurs)` : `Visible par : tous les membres du projet ${p.c.access.code}, lecteurs compris`, destinataires: p.dest, contenu: p.texte, empreinte: p.empreinte });
}));

comRouter.post("/messages/:messageId/actions", endpoint(async (req, res) => {
  const userId = req.user!.id;
  const input = corps(actionSchema, req);
  const p = await preparerAction(req, userId, input);
  if (!input.empreinte || input.empreinte !== p.empreinte) throw new ComError(409, { error: "apercu_perime", message: "L'audience ou le contenu ont changé depuis l'aperçu : relisez-le avant de confirmer.", empreinte: p.empreinte });
  let targetId: string;
  let scope: Record<string, string> = {};
  let libelle: string;
  if (input.type === "demande") {
    const r = await creerDemande(p.c.access, userId, { question: p.texte, responderId: input.responderId, echeance: input.echeance ?? null, audience: input.audience, refs: [{ type: "message", id: p.m.id }], clientRequestId: `com:${p.m.id}:${p.empreinte.slice(0, 16)}` }, p.m.id);
    targetId = r.id;
    libelle = "a créé une demande de précision à partir de ce message";
  } else {
    // Message épinglé sur cette même variante : l'observation reprend la révision exacte et les objets cités (COM-D18).
    const pin = p.m.epingle && p.m.epingle.variantId === input.variantId ? p.m.epingle : null;
    const o = await openStudioObservation({ projectId: p.c.access.id, studyId: input.studyId, variantId: input.variantId }, userId, {
      body: p.texte, responsableId: input.responsableId, audience: input.audience, requestId: `com:${p.m.id}:${p.empreinte.slice(0, 16)}`,
      ...(pin ? { revisionId: pin.revisionId, ...(pin.objetIds.length ? { objectIds: pin.objetIds } : {}) } : {}),
    });
    targetId = o.id;
    scope = { studyId: input.studyId, variantId: input.variantId };
    libelle = "a ouvert une observation Studio à partir de ce message";
  }
  const [deja] = await db.select({ id: comLinks.id, messageId: comLinks.messageId }).from(comLinks).where(and(eq(comLinks.targetType, input.type), eq(comLinks.targetId, targetId))).limit(1);
  if (deja) { res.status(200).json({ targetType: input.type, targetId, replayed: true }); return; }
  const id = newId("com_message");
  const now = new Date();
  await db.transaction(async (tx) => {
    const [auteur] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId));
    await tx.insert(comMessages).values({ id, conversationId: p.c.conv.id, authorId: userId, body: `${auteur?.email ?? ""} ${libelle}.`, nature: "action", replyToId: p.m.id, createdAt: now });
    await tx.insert(comLinks).values({ id: newId("com_link"), messageId: id, projectId: p.c.access.id, targetType: input.type, targetId, targetScope: scope, createdBy: userId });
    await tx.update(comConversations).set({ lastMessageAt: now }).where(eq(comConversations.id, p.c.conv.id));
    await tx.insert(comEvents).values({ conversationId: p.c.conv.id, actorId: userId, action: "action-liee", detail: { type: input.type, messageId: p.m.id } });
  });
  res.status(201).json({ targetType: input.type, targetId, messageId: id, replayed: false });
}));

// ---------------------------------------------------------------------------------------------------------------------
// Continuité (COM-7) : responsabilités ouvertes par personne, y compris celles qui n'ont plus accès.

comRouter.get("/responsabilites", endpoint(async (req, res) => {
  const access = await projectOr404(req, res, "owner");
  if (!access) return;
  const comptes = await comptesDuProjet(access.id);
  const demandes = await db.select().from(collabDemandes).where(and(eq(collabDemandes.projectId, access.id), ne(collabDemandes.statut, "close")));
  const convs = await db.select({ id: comConversations.id, title: comConversations.title, stewardId: comConversations.stewardId, audience: comConversations.audience }).from(comConversations).where(eq(comConversations.projectId, access.id));
  const acks = await db.select({ m: comMessages, title: comConversations.title, audience: comConversations.audience }).from(comMessages).innerJoin(comConversations, eq(comConversations.id, comMessages.conversationId))
    .where(and(eq(comConversations.projectId, access.id), eq(comMessages.ackRequired, true), isNull(comMessages.withdrawnAt)));
  const recus = acks.length ? await db.select().from(comReceipts).where(inArray(comReceipts.messageId, acks.map((a) => a.m.id))) : [];
  const personnes = new Map<string, { demandesARepondre: { id: string; question: string; enRetard: boolean }[]; demandesOuvertes: { id: string; question: string; statut: string }[]; conversationsAnimees: { id: string; title: string }[]; accusesAttendus: { messageId: string; conversation: string }[] }>();
  const de = (id: string) => { if (!personnes.has(id)) personnes.set(id, { demandesARepondre: [], demandesOuvertes: [], conversationsAnimees: [], accusesAttendus: [] }); return personnes.get(id)!; };
  const jour = aujourdHui();
  for (const d of demandes) {
    if (d.statut === "ouverte") de(d.responderId).demandesARepondre.push({ id: d.id, question: extrait(d.question, 80), enRetard: enRetard(d, jour) });
    de(d.requesterId).demandesOuvertes.push({ id: d.id, question: extrait(d.question, 80), statut: d.statut });
  }
  for (const c of convs) de(c.stewardId).conversationsAnimees.push({ id: c.id, title: c.title });
  for (const a of acks) {
    const parts = await participationsDe(a.m.conversationId);
    for (const d of destinataires(a.audience, comptes, parts)) {
      if (d.userId !== a.m.authorId && !recus.some((r) => r.messageId === a.m.id && r.userId === d.userId && r.acknowledgedAt)) de(d.userId).accusesAttendus.push({ messageId: a.m.id, conversation: a.title });
    }
  }
  const mails = await emails([...personnes.keys()]);
  res.setHeader("Cache-Control", "private, no-store");
  res.json([...personnes.entries()].map(([id, r]) => ({ userId: id, email: mails.get(id) ?? "?", aAcces: comptes.has(id), role: comptes.get(id)?.role ?? null, ...r }))
    .filter((p) => p.demandesARepondre.length + p.demandesOuvertes.length + p.conversationsAnimees.length + p.accusesAttendus.length > 0)
    .sort((a, b) => Number(a.aAcces) - Number(b.aAcces) || a.email.localeCompare(b.email)));
}));

// ---------------------------------------------------------------------------------------------------------------------
// Activité du projet (concept « Project activity and personal inbox ») : événements autorisés d'un projet, filtrés par les
// droits de chacun ; chaque entrée nomme sa source et son sens (un commentaire, une tâche terminée et une approbation ont
// des libellés distincts). Le fil sert à naviguer : l'enregistrement d'origine reste la référence.

export type FamilleActivite = "message" | "demande" | "observation" | "tache" | "decision" | "revue" | "diffusion";
export interface EntreeActivite {
  id: string;
  famille: FamilleActivite;
  libelle: string;
  at: string;
  /** Heure de capture (hors ligne) quand elle diffère de la réception par le serveur. */
  capturedAt: string | null;
  auteur: { id: string; email: string };
  titre: string;
  texte: string;
  lien: { conversationId?: string; demandeId?: string; studyId?: string; variantId?: string };
  aTraiter: boolean;
  /** Étape du Parcours concernée (contexte de la conversation ou étape citée) : filtre « lieu », jamais renvoyé. */
  etape?: string | null;
}

const LIBELLE_DEMANDE: Record<string, string> = { ouvrir: "Question posée", repondre: "Réponse", cloturer: "Clôture de la demande", rouvrir: "Réouverture de la demande", reattribuer: "Réattribution de la demande" };
const LIBELLE_OBSERVATION: Record<string, string> = { ouvrir: "Observation ouverte", corriger: "Observation déclarée corrigée", recontroler: "Observation recontrôlée", cloturer: "Observation clôturée", rouvrir: "Observation rouverte", reattribuer: "Observation réattribuée" };
const LIBELLE_TACHE: Record<string, string> = { creer: "Tâche confiée", terminer: "Tâche terminée", annuler: "Tâche annulée", rouvrir: "Tâche rouverte", reattribuer: "Tâche réattribuée" };
const LIBELLE_PUBLICATION: Record<string, string> = { creer: "Dossier préparé", soumettre: "Soumis à approbation", approuver: "Approbation enregistrée", refuser: "Refus enregistré", diffuser: "Diffusion", retirer: "Retrait de la diffusion", actualiser: "Dossier actualisé", remplacer: "Dossier remplacé" };

export async function activiteDuProjet(access: AccessibleProject, userId: string): Promise<EntreeActivite[]> {
  const out: EntreeActivite[] = [];
  const role = access.role;
  const studioVisible = seesTeam(role) ? undefined : sql`coalesce(${studioComments.audience}, 'projet') = 'projet'`;
  // Messages des conversations lisibles (depuis l'historique reçu).
  const convs = await db.select().from(comConversations).where(eq(comConversations.projectId, access.id));
  for (const conv of convs) {
    const parts = await participationsDe(conv.id);
    const moi = lecteur(userId, role, parts);
    if (!peutLire(conv.audience, moi)) continue;
    const debut = debutHistorique(conv.audience, moi);
    const msgs = await db.select({ m: comMessages, email: users.email }).from(comMessages).innerJoin(users, eq(users.id, comMessages.authorId))
      .where(and(eq(comMessages.conversationId, conv.id), isNull(comMessages.withdrawnAt), ...(debut ? [gt(comMessages.createdAt, new Date(debut.getTime() - 1))] : []))).orderBy(desc(comMessages.createdAt)).limit(200);
    const recus = msgs.length ? await db.select().from(comReceipts).where(and(inArray(comReceipts.messageId, msgs.map((x) => x.m.id)), eq(comReceipts.userId, userId))) : [];
    for (const { m, email } of msgs) {
      const accuseAttendu = m.ackRequired && m.authorId !== userId && role !== "support" && !recus.some((r) => r.messageId === m.id && r.acknowledgedAt);
      out.push({
        id: `message:${m.id}`, famille: "message", libelle: m.nature === "partage" ? "Extrait partagé" : m.nature === "action" ? "Action liée" : m.ackRequired ? "Message — accusé de réception demandé" : "Message",
        at: m.createdAt.toISOString(), capturedAt: m.capturedAt && Math.abs(m.capturedAt.getTime() - m.createdAt.getTime()) > 60_000 ? m.capturedAt.toISOString() : null,
        auteur: { id: m.authorId, email }, titre: conv.title, texte: extrait(m.body, 160),
        lien: { conversationId: conv.id }, aTraiter: accuseAttendu,
        etape: conv.contextType === "etape" ? conv.contextRef : m.refs.find((r) => r.type === "etape")?.id ?? null,
      });
    }
  }
  // Demandes de précision (audience E1).
  const demandes = await db.select({ e: collabDemandeEvents, d: collabDemandes, email: users.email }).from(collabDemandeEvents)
    .innerJoin(collabDemandes, eq(collabDemandes.id, collabDemandeEvents.demandeId)).innerJoin(users, eq(users.id, collabDemandeEvents.actorId))
    .where(and(eq(collabDemandes.projectId, access.id), ...(seesTeam(role) ? [] : [eq(collabDemandes.audience, "projet")]))).orderBy(desc(collabDemandeEvents.at)).limit(300);
  for (const { e, d, email } of demandes) {
    out.push({
      id: `demande:${e.id}`, famille: "demande", libelle: LIBELLE_DEMANDE[e.action] ?? e.action, at: e.at.toISOString(), capturedAt: null, auteur: { id: e.actorId, email },
      titre: extrait(d.question, 80), texte: e.body ? extrait(e.body, 160) : "", lien: { demandeId: d.id },
      aTraiter: e.action === "ouvrir" && d.statut === "ouverte" && d.responderId === userId,
    });
  }
  // Observations, tâches et décisions Studio (audience du fil d'origine).
  const obs = await db.select({ e: studioObservationEvents, body: studioComments.body, email: users.email, variantId: studioVariants.id, studyId: studioStudies.id, variant: studioVariants.name })
    .from(studioObservationEvents).innerJoin(studioObservations, eq(studioObservations.commentId, studioObservationEvents.observationId))
    .innerJoin(studioComments, eq(studioComments.id, studioObservations.commentId)).innerJoin(studioVariants, eq(studioVariants.id, studioObservations.variantId))
    .innerJoin(studioStudies, eq(studioStudies.id, studioVariants.studyId)).innerJoin(users, eq(users.id, studioObservationEvents.actorId))
    .where(and(eq(studioStudies.projectId, access.id), studioVisible)).orderBy(desc(studioObservationEvents.at)).limit(200);
  for (const o of obs) out.push({ id: `observation:${o.e.id}`, famille: "observation", libelle: LIBELLE_OBSERVATION[o.e.action] ?? o.e.action, at: o.e.at.toISOString(), capturedAt: null, auteur: { id: o.e.actorId, email: o.email }, titre: `Variante « ${o.variant} »`, texte: extrait(o.body, 160), lien: { studyId: o.studyId, variantId: o.variantId }, aTraiter: false });
  const taches = await db.select({ e: studioObservationTaskEvents, libelle: studioObservationTasks.libelle, assignee: studioObservationTasks.assigneeId, statut: studioObservationTasks.statut, email: users.email, variantId: studioVariants.id, studyId: studioStudies.id, variant: studioVariants.name })
    .from(studioObservationTaskEvents).innerJoin(studioObservationTasks, eq(studioObservationTasks.id, studioObservationTaskEvents.taskId))
    .innerJoin(studioObservations, eq(studioObservations.commentId, studioObservationTasks.observationId)).innerJoin(studioComments, eq(studioComments.id, studioObservations.commentId))
    .innerJoin(studioVariants, eq(studioVariants.id, studioObservations.variantId)).innerJoin(studioStudies, eq(studioStudies.id, studioVariants.studyId)).innerJoin(users, eq(users.id, studioObservationTaskEvents.actorId))
    .where(and(eq(studioStudies.projectId, access.id), studioVisible)).orderBy(desc(studioObservationTaskEvents.at)).limit(200);
  for (const t of taches) out.push({ id: `tache:${t.e.id}`, famille: "tache", libelle: LIBELLE_TACHE[t.e.action] ?? t.e.action, at: t.e.at.toISOString(), capturedAt: null, auteur: { id: t.e.actorId, email: t.email }, titre: `Variante « ${t.variant} »`, texte: t.libelle, lien: { studyId: t.studyId, variantId: t.variantId }, aTraiter: t.e.action === "creer" && t.assignee === userId && t.statut === "a-faire" });
  const decisions = await db.select({ e: studioObservationDecisions, body: studioComments.body, email: users.email, variantId: studioVariants.id, studyId: studioStudies.id, variant: studioVariants.name })
    .from(studioObservationDecisions).innerJoin(studioObservations, eq(studioObservations.commentId, studioObservationDecisions.observationId))
    .innerJoin(studioComments, eq(studioComments.id, studioObservations.commentId)).innerJoin(studioVariants, eq(studioVariants.id, studioObservations.variantId))
    .innerJoin(studioStudies, eq(studioStudies.id, studioVariants.studyId)).innerJoin(users, eq(users.id, studioObservationDecisions.actorId))
    .where(and(eq(studioStudies.projectId, access.id), studioVisible)).orderBy(desc(studioObservationDecisions.at)).limit(200);
  for (const d of decisions) out.push({ id: `decision:${d.e.id}`, famille: "decision", libelle: d.e.nature === "decision" ? "Décision consignée" : "Proposition", at: d.e.at.toISOString(), capturedAt: null, auteur: { id: d.e.actorId, email: d.email }, titre: `Variante « ${d.variant} »`, texte: extrait(d.body, 160), lien: { studyId: d.studyId, variantId: d.variantId }, aTraiter: false });
  // Revues et diffusions Studio : l'état formel reste celui de Studio, COM l'affiche seulement.
  const pubs = await db.select({ e: studioPublicationEvents, p: studioPublications, email: users.email }).from(studioPublicationEvents)
    .innerJoin(studioPublications, eq(studioPublications.id, studioPublicationEvents.publicationId)).innerJoin(users, eq(users.id, studioPublicationEvents.authorId))
    .where(eq(studioPublications.projectId, access.id)).orderBy(desc(studioPublicationEvents.createdAt)).limit(200);
  for (const { e, p, email } of pubs) out.push({
    id: `publication:${e.id}`, famille: e.action === "diffuser" || e.action === "retirer" ? "diffusion" : "revue", libelle: LIBELLE_PUBLICATION[e.action] ?? e.action,
    at: e.createdAt.toISOString(), capturedAt: null, auteur: { id: e.authorId, email }, titre: p.title, texte: e.comment ? extrait(e.comment, 160) : "",
    lien: { studyId: p.studyId, variantId: p.variantId }, aTraiter: false,
  });
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

const FILTRES_ACTIVITE = ["tout", "a-traiter", "questions-ouvertes", "messages", "demandes", "observations", "revues", "decisions"] as const;

comRouter.get("/activite", endpoint(async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const q = req.query as Record<string, unknown>;
  const filtre = (FILTRES_ACTIVITE as readonly string[]).includes(String(q["filtre"] ?? "tout")) ? String(q["filtre"] ?? "tout") : null;
  if (!filtre) throw new ComError(400, { error: "invalid_input", message: `Filtre inconnu : ${FILTRES_ACTIVITE.join(", ")}.` });
  const depuis = typeof q["depuis"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(q["depuis"]) ? q["depuis"] : null;
  const auteur = typeof q["auteur"] === "string" && q["auteur"] ? q["auteur"] : null;
  const etape = typeof q["etape"] === "string" && q["etape"] ? q["etape"] : null;
  let items = await activiteDuProjet(access, req.user!.id);
  const ouvertes = filtre === "questions-ouvertes" ? new Set((await db.select({ id: collabDemandes.id }).from(collabDemandes).where(and(eq(collabDemandes.projectId, access.id), eq(collabDemandes.statut, "ouverte")))).map((r) => r.id)) : null;
  items = items.filter((i) => {
    if (filtre === "a-traiter" && !i.aTraiter) return false;
    if (filtre === "questions-ouvertes" && !(i.famille === "demande" && i.lien.demandeId && ouvertes!.has(i.lien.demandeId) && i.libelle === LIBELLE_DEMANDE["ouvrir"])) return false;
    if (filtre === "messages" && i.famille !== "message") return false;
    if (filtre === "demandes" && i.famille !== "demande") return false;
    if (filtre === "observations" && !(i.famille === "observation" || i.famille === "tache")) return false;
    if (filtre === "revues" && !(i.famille === "revue" || i.famille === "diffusion")) return false;
    if (filtre === "decisions" && !(i.famille === "decision" || i.libelle === LIBELLE_PUBLICATION["approuver"])) return false;
    if (auteur && i.auteur.id !== auteur) return false;
    if (depuis && i.at.slice(0, 10) < depuis) return false;
    if (etape && i.etape !== etape) return false;
    return true;
  });
  const comptes = await comptesDuProjet(access.id);
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ items: items.slice(0, 300).map(({ etape: _etape, ...i }) => i), auteurs: [...comptes.entries()].map(([id, c]) => ({ id, email: c.email })).sort((a, b) => a.email.localeCompare(b.email)) });
}));

/** Revues Studio liées (« Requests and reviews ») : dossiers soumis, approuvés, refusés, diffusés ou retirés ; état relu à Studio. */
comRouter.get("/revues", endpoint(async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const rows = await db.select({ p: studioPublications, study: studioStudies.name, variant: studioVariants.name }).from(studioPublications)
    .innerJoin(studioStudies, eq(studioStudies.id, studioPublications.studyId)).innerJoin(studioVariants, eq(studioVariants.id, studioPublications.variantId))
    .where(eq(studioPublications.projectId, access.id)).orderBy(desc(studioPublications.updatedAt)).limit(200);
  const mails = await emails(rows.flatMap(({ p }) => [p.createdBy, p.approvedBy, p.diffusedBy].filter((x): x is string => !!x)));
  res.setHeader("Cache-Control", "private, no-store");
  res.json(rows.map(({ p, study, variant }) => ({
    id: p.id, title: p.title, statut: p.status, studyId: p.studyId, variantId: p.variantId, etude: study, variante: variant, revisionId: p.revisionId,
    preparePar: mails.get(p.createdBy) ?? "?", approuvePar: p.approvedBy ? mails.get(p.approvedBy) ?? "?" : null, approuveLe: p.approvedAt?.toISOString() ?? null,
    diffusePar: p.diffusedBy ? mails.get(p.diffusedBy) ?? "?" : null, diffuseLe: p.diffusedAt?.toISOString() ?? null, majLe: p.updatedAt.toISOString(),
  })));
}));

// ---------------------------------------------------------------------------------------------------------------------
// Boîte personnelle (Global > Ma boîte), montée sous `/com` : ce qui demande votre attention dans tous vos projets.

export const comGlobalRouter = Router();
comGlobalRouter.use(requireAuth);

export interface ElementBoite {
  id: string;
  kind: "message" | "mention" | "accuse" | "demande-a-repondre" | "demande-repondue";
  at: string;
  projectId: string;
  projectCode: string;
  conversationId: string | null;
  demandeId: string | null;
  titre: string;
  texte: string;
  urgent: boolean;
  enRetard: boolean;
}

/** Projets accessibles (vue `project_effective_access`, phase 2 de l'Issue #262 ; l'accès support n'a pas de boîte). */
async function mesProjets(userId: string): Promise<AccessibleProject[]> {
  const ids = await db.execute<{ id: string }>(sql`SELECT project_id AS id FROM project_effective_access WHERE user_id = ${userId}`);
  return [...(await loadProjectAccessMany(ids.rows.map((r) => r.id), userId)).values()].filter((a) => a.role !== "support");
}

export async function boiteDe(userId: string): Promise<ElementBoite[]> {
  const items: ElementBoite[] = [];
  const jour = aujourdHui();
  // BD-4.4 (chantier base-donnees, constat Q4) : conversations, participants, dates de lecture et accusés de réception de
  // toute la boîte chargés en une requête chacun (avant : quatre requêtes par conversation, en série). Les messages
  // (200 par conversation, début d'historique propre à chaque lecteur) et les demandes aussi (CPT-274) : le nombre de
  // requêtes ne dépend ni du nombre de projets ni du nombre de conversations. Résultat inchangé.
  const acces = await mesProjets(userId);
  const projetIds = acces.map((a) => a.id);
  const toutesConvs = projetIds.length ? await db.select().from(comConversations).where(inArray(comConversations.projectId, projetIds)) : [];
  const convIds = toutesConvs.map((c) => c.id);
  const participations = new Map<string, Map<string, { historyFrom: Date | null; removedAt: Date | null; addedAt: Date }>>();
  if (convIds.length) {
    for (const r of await db.select().from(comParticipants).where(inArray(comParticipants.conversationId, convIds))) {
      const m = participations.get(r.conversationId) ?? new Map();
      m.set(r.userId, { historyFrom: r.historyFrom, removedAt: r.removedAt, addedAt: r.addedAt });
      participations.set(r.conversationId, m);
    }
  }
  const lectures = new Map<string, Date>();
  if (convIds.length) {
    for (const r of await db.select({ conversationId: comReads.conversationId, at: comReads.lastReadAt }).from(comReads).where(and(inArray(comReads.conversationId, convIds), eq(comReads.userId, userId)))) lectures.set(r.conversationId, r.at);
  }
  // Première passe : messages lisibles de chaque conversation (même filtre qu'avant), dans l'ordre des projets.
  type Lu = { conv: (typeof toutesConvs)[number]; access: AccessibleProject; debut: Date | null; msgs: { m: typeof comMessages.$inferSelect; email: string }[] };
  const parProjet = new Map<string, Lu[]>();
  for (const access of acces) {
    const lus: Lu[] = [];
    for (const conv of toutesConvs.filter((c) => c.projectId === access.id)) {
      const moi = lecteur(userId, access.role, participations.get(conv.id) ?? new Map());
      if (!peutLire(conv.audience, moi)) continue;
      const debut = debutHistorique(conv.audience, moi);
      lus.push({ conv, access, debut, msgs: [] });
    }
    parProjet.set(access.id, lus);
  }
  const lues = [...parProjet.values()].flat();
  const parConv = new Map(lues.map((l) => [l.conv.id, l]));
  if (lues.length) {
    const bornes = lues.map((l) => l.debut ? new Date(l.debut.getTime() - 1).toISOString() : null);
    const recents = sql`(SELECT x.id FROM unnest(${sql.param([...parConv.keys()])}::text[], ${sql.param(bornes)}::timestamptz[]) AS c(id, borne)
      CROSS JOIN LATERAL (SELECT m.id FROM com_messages m
        WHERE m.conversation_id = c.id AND m.author_id <> ${userId} AND m.withdrawn_at IS NULL AND (c.borne IS NULL OR m.created_at > c.borne)
        ORDER BY m.created_at DESC LIMIT 200) x)`;
    const rows = await db.select({ m: comMessages, email: users.email }).from(comMessages).innerJoin(users, eq(users.id, comMessages.authorId))
      .where(sql`${comMessages.id} IN ${recents}`).orderBy(desc(comMessages.createdAt));
    for (const r of rows) parConv.get(r.m.conversationId)!.msgs.push(r);
  }
  const messageIds = lues.flatMap((l) => l.msgs.map((x) => x.m.id));
  const accuses = new Set<string>();
  if (messageIds.length) {
    for (const r of await db.select({ id: comReceipts.messageId, le: comReceipts.acknowledgedAt }).from(comReceipts)
      .where(and(sql`${comReceipts.messageId} = ANY(${sql.param(messageIds)}::text[])`, eq(comReceipts.userId, userId)))) if (r.le) accuses.add(r.id);
  }
  const demandes = await demandesDeBoite(acces, userId);
  // Seconde passe : mêmes éléments, dans le même ordre qu'avant.
  for (const access of acces) {
    for (const { conv, debut, msgs } of parProjet.get(access.id) ?? []) {
      const lu = lectures.get(conv.id);
      const borne = [lu, debut].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
      const nonLus = msgs.filter(({ m }) => !borne || m.createdAt > borne);
      for (const { m, email } of msgs) {
        const base = { at: m.createdAt.toISOString(), projectId: access.id, projectCode: access.code, conversationId: conv.id, demandeId: null, titre: conv.title, urgent: m.urgent, enRetard: false };
        if (m.ackRequired && !accuses.has(m.id)) items.push({ ...base, id: `accuse:${m.id}`, kind: "accuse", texte: `${email} demande un accusé de réception : « ${extrait(m.body)} »` });
        else if (m.mentions.includes(userId) && nonLus.some((x) => x.m.id === m.id)) items.push({ ...base, id: `mention:${m.id}`, kind: "mention", texte: `${email} vous a mentionné : « ${extrait(m.body)} »` });
      }
      // Messages directs et de groupe non lus : un élément par conversation.
      if (conv.audience === "participants" && nonLus.length) {
        const dernier = nonLus[0]!;
        if (!items.some((i) => i.id === `mention:${dernier.m.id}` || i.id === `accuse:${dernier.m.id}`)) {
          items.push({ id: `message:${conv.id}`, kind: "message", at: dernier.m.createdAt.toISOString(), projectId: access.id, projectCode: access.code, conversationId: conv.id, demandeId: null, titre: conv.title, urgent: nonLus.some((x) => x.m.urgent), enRetard: false, texte: `${accord(nonLus.length, "message non lu", "messages non lus")} — dernier de ${dernier.email} : « ${extrait(dernier.m.body)} »` });
        }
      }
    }
    for (const d of demandes.get(access.id) ?? []) {
      if (d.statut === "ouverte" && d.responderId === userId) items.push({ id: `demande:${d.id}`, kind: "demande-a-repondre", at: d.updatedAt.toISOString(), projectId: access.id, projectCode: access.code, conversationId: null, demandeId: d.id, titre: `Demande de ${d.de}`, texte: d.question, urgent: false, enRetard: enRetard(d, jour) });
      if (d.statut === "repondue" && d.requesterId === userId) items.push({ id: `repondue:${d.id}`, kind: "demande-repondue", at: d.updatedAt.toISOString(), projectId: access.id, projectCode: access.code, conversationId: null, demandeId: d.id, titre: `Réponse de ${d.a}`, texte: d.question, urgent: false, enRetard: false });
    }
  }
  return items.sort((a, b) => Number(b.urgent) - Number(a.urgent) || Number(b.enRetard) - Number(a.enRetard) || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 200);
}

comGlobalRouter.get("/boite", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ items: await boiteDe(req.user!.id) });
});
