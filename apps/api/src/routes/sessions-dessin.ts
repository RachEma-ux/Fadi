import { appliquerPropositionDansTransaction,refPropositionAgentSchema } from "../lib/sandbox-agents-propositions-commit.js";
import { propositionsAgents } from "../lib/sandbox-agents.js";
/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6, D1-F19-034 ; option 11a accordée par le maître d'ouvrage le
 * 29 novembre 2026) — routes des sessions de dessin de la Planche, montées sous `/projects/:projectId/sessions-dessin`.
 * Tout ce qui est durable passe ici ; le canal (`lib/dessin-hub.ts`) n'annonce que des faits enregistrés.
 *
 *   GET    /                         sessions ouvertes du projet où l'on participe
 *   POST   /                         { plancheId, nom, modele, requestId, zero? } → ouvrir (hôte) ; idempotent par requestId ;
 *                                    `zero` = ±0,00 de l'hôte (altitude, système vertical, statut), figé pour la session
 *   GET    /:id[?depuis=n]           session, participants, dessin de départ et opérations (après n seulement si `depuis`)
 *   POST   /:id/participants         { userId, droit? } → inviter un membre du projet (hôte)
 *   PATCH  /:id/participants/:userId { droit } → donner ou retirer le droit de dessiner (hôte)
 *   DELETE /:id/participants/:userId → retirer (hôte), ou quitter soi-même
 *   POST   /:id/operations           { baseSeq, delta, libelle, requestId, annule? } → enregistrer une opération :
 *                                    reportée après celles arrivées depuis `baseSeq` (`reporterOperation`) ; conflit → 409
 *                                    avec les entrées en cause, rien n'est écrit ; `annule` = numéro d'une de SES
 *                                    opérations (chacun n'annule que les siennes)
 *   POST   /:id/clore                → clore (hôte)
 *   POST   /:id/reservations         { genre, cible } → (F19, lot 4) réserver un groupe, un composant ou une balise ;
 *                                    déjà réservé par un autre → 409 avec sa réservation
 *   DELETE /:id/reservations/:genre/:cible → libérer (son auteur) ou retirer (hôte)
 *
 * Droits : membre du projet (`comment`, jamais l'accès support) pour lire et suivre ; droit de dessiner = droit de la
 * session ET droit d'écrire au projet (un lecteur du projet ne reçoit jamais le droit de dessiner). L'hôte n'obtient
 * aucun droit sur le projet. Drapeau `FADI_TEMPS_REEL` absent : 404, comme le temps réel du Studio.
 */
import { Router, type Request, type Response } from "express";
import express from "express";
import { z } from "zod";
import type { PoolClient } from "pg";
import { dessinOperation, EN_TETE_TRACES, porteTraceReservee, deltaPartage, differencePlanche,appliquerDeltaPlanche, cibleReservable, estDeltaPlanche, limiteDessin, memePositionPartagee, modelePartage, operationsAnnulees, poseHorsAnnonce, POSITIONS_ANNONCEES, lirePositionAnnoncee, reporterOperation, reservationTouchee, type DeltaPlanche, type Modele, type ReservationSession } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { jusquAuBout, lireDessin } from "../lib/dessin-a-part.js";
import { departSession, envoyerAvecDessin } from "../lib/dessin-garde.js";
import { corpsPlanche } from "../lib/corps-planche.js";
import { requireAuth } from "../middleware/require-auth.js";
import { accessAllows, loadProjectAccess, projectOr404 } from "../lib/owned-project.js";
import { newId } from "../lib/ids.js";
import { nomsDe, tempsReelActif } from "../lib/temps-reel-sessions.js";
import { BORNES_DESSIN, ZERO_SESSION, type DroitDessin } from "../lib/dessin-protocole.js";
import { hubDessin } from "../lib/dessin-canal.js";
import { droitDansSession, participantsDe } from "../lib/dessin-sessions.js";

export const sessionsDessinRouter = Router({ mergeParams: true });
sessionsDessinRouter.use(requireAuth);
sessionsDessinRouter.use((req, res, next) => {
  if (tempsReelActif()) { next(); return; }
  if (req.method === "GET" && req.path === "/") { res.json({ actif: false, sessions: [] }); return; }
  res.status(404).json({ error: "temps_reel_desactive" });
});
sessionsDessinRouter.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });
// Ouverture : le dessin entier. Ensuite, des opérations (`BORNES_DESSIN.octetsOperation`).
sessionsDessinRouter.post("/", corpsPlanche());
sessionsDessinRouter.use(express.json({ limit: "8mb" }));

const identifiant = z.string().min(1).max(200).regex(/^[A-Za-z0-9_.:-]+$/);
const plancheId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const droitSchema = z.enum(["dessine", "lecture"]);
const ouverture = z.object({ plancheId, nom: z.string().trim().max(120), requestId: identifiant, zero: ZERO_SESSION.optional(), position: z.enum(POSITIONS_ANNONCEES).nullish() }).strict();
const invitation = z.object({ userId: identifiant, droit: droitSchema.optional() }).strict();
const changementDroit = z.object({ droit: droitSchema }).strict();
const reservation = z.object({ genre: z.enum(["objet", "balise"]), cible: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) }).strict();
const operation = z.object({ baseSeq: z.number().int().min(0), delta: z.unknown(), libelle: z.string().trim().max(120), requestId: identifiant, annule: z.number().int().min(1).optional(), propositionAgent:refPropositionAgentSchema.optional() }).strict();

interface LigneSession {
  id: string;
  projet_id: string;
  planche_id: string;
  nom: string;
  hote_id: string;
  seq: number;
  statut: "ouverte" | "close";
  cree_le: Date;
  /** Position annoncée à l'hôte à l'ouverture ; `null` = non partagée. */
  position: string | null;
}
const COLONNES = "id, projet_id, planche_id, nom, hote_id, seq, statut, cree_le, position";

class Refus extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly extra: Record<string, unknown> = {}) { super(message); }
}

const parametre = (req: Request, nom: string) => (req.params as Record<string, string>)[nom] ?? "";

type Gestion = (req: Request, res: Response, projectId: string, userId: string) => Promise<void>;
function route(g: Gestion) {
  return async (req: Request, res: Response) => {
    const access = await projectOr404(req, res, "comment");
    if (!access) return;
    if (access.role === "support") { res.status(404).json({ error: "not_found" }); return; }
    try {
      await g(req, res, access.id, req.user!.id);
    } catch (e) {
      if (e instanceof Refus) { res.status(e.status).json({ error: e.code, message: e.message, ...e.extra }); return; }
      throw e;
    }
  };
}

/** Droit d'écrire au projet (éditeur, propriétaire) : condition du droit de dessiner. */
async function peutEcrire(projectId: string, userId: string): Promise<boolean> {
  const a = await loadProjectAccess(projectId, userId);
  return !!a && a.role !== "support" && accessAllows(a, "write");
}

async function sessionDuProjet(q: Pick<PoolClient, "query"> | typeof pool, projectId: string, id: string, verrou = false): Promise<LigneSession> {
  const r = await q.query<LigneSession>(`SELECT ${COLONNES} FROM sandbox_sessions_dessin WHERE id = $1 AND projet_id = $2${verrou ? " FOR UPDATE" : ""}`, [id, projectId]);
  if (!r.rows[0]) throw new Refus(404, "not_found", "Session de dessin introuvable.");
  return r.rows[0];
}

async function exigerParticipant(sessionId: string, userId: string): Promise<DroitDessin> {
  const r = await pool.query<{ droit: DroitDessin }>("SELECT droit FROM sandbox_sessions_dessin_participants WHERE session_id = $1 AND user_id = $2", [sessionId, userId]);
  // Même réponse qu'une session inexistante : rien ne révèle une session où l'on n'est pas invité.
  if (!r.rows[0]) throw new Refus(404, "not_found", "Session de dessin introuvable.");
  return r.rows[0].droit;
}

const fiche = (s: LigneSession) => ({ id: s.id, plancheId: s.planche_id, nom: s.nom, hoteId: s.hote_id, seq: s.seq, statut: s.statut, creeLe: s.cree_le.toISOString() });

async function enTransaction<T>(f: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await f(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

const reserveHote = () => new Refus(403, "reserve_hote", "Geste réservé à l’hôte de la session : il ne donne aucun droit sur le projet.");

/** (F19, lot 4) Réservations d'une session, avec le nom de leur auteur. */
async function reservationsDe(q: Pick<PoolClient, "query"> | typeof pool, sessionId: string): Promise<(ReservationSession & { auteur: string })[]> {
  const r = await q.query<{ genre: "objet" | "balise"; cible: string; auteur_id: string; cree_le: Date }>(
    "SELECT genre, cible, auteur_id, cree_le FROM sandbox_sessions_dessin_reservations WHERE session_id = $1 ORDER BY cree_le, genre, cible", [sessionId]);
  const noms = await nomsDe([...new Set(r.rows.map((l) => l.auteur_id))]);
  return r.rows.map((l) => ({ genre: l.genre, cible: l.cible, auteurId: l.auteur_id, auteur: noms.get(l.auteur_id) ?? "", depuis: l.cree_le.toISOString() }));
}

/** Dessin de départ de la session, tel qu'elle le partage (préparé une fois, `dessin-garde.ts`). */
const departDe = (q: Pick<PoolClient, "query"> | typeof pool, s: Pick<LigneSession, "id" | "position">) =>
  departSession(s.id, s.position, async () => (await q.query<{ texte: string }>("SELECT modele_base::text AS texte FROM sandbox_sessions_dessin WHERE id = $1", [s.id])).rows[0]?.texte);

/**
 * Une page ouverte avant la mise en ligne des groupes réservés ne saurait pas y remettre le tracé de l'hôte : elle est
 * arrêtée avant, et le dit. Rien ne change dans son dessin.
 */
const connaitTraces = (req: Request): boolean => req.headers[EN_TETE_TRACES] === "1";
const pageARecharger = (suite: string) => new Refus(409, "page_a_recharger", `Cette page de Fadi date d’avant une mise à jour : rechargez-la pour continuer. ${suite}`);

/** Dessin enregistré de la session (départ et toutes ses opérations). */
async function dessinEnregistre(c: Pick<PoolClient, "query">, s: LigneSession): Promise<Modele> {
  let m = (await departDe(c, s)).modele();
  for (const o of (await c.query<{ delta: DeltaPlanche }>("SELECT delta FROM sandbox_sessions_dessin_operations WHERE session_id = $1 ORDER BY seq", [s.id])).rows) m = appliquerDeltaPlanche(m, o.delta);
  return m;
}

sessionsDessinRouter.get("/", route(async (_req, res, projectId, userId) => {
  const r = await pool.query<LigneSession>(
    `SELECT ${COLONNES.split(", ").map((c) => `s.${c}`).join(", ")} FROM sandbox_sessions_dessin s JOIN sandbox_sessions_dessin_participants p ON p.session_id = s.id
      WHERE s.projet_id = $1 AND p.user_id = $2 AND s.statut = 'ouverte' ORDER BY s.cree_le DESC LIMIT 50`, [projectId, userId]);
  res.json({ sessions: r.rows.map(fiche) });
}));

sessionsDessinRouter.post("/", jusquAuBout(route(async (req, res, projectId, userId) => {
  // Le dessin est lu et ramené à ce que la session partage. Refus par défaut : sans annonce (hôte muet ou d'une version
  // antérieure), la position n'est pas partagée, et seuls les champs déclarés sans position sont gardés.
  const { reste, dessin } = await lireDessin(req, { genre: "session" });
  const corps = ouverture.safeParse(reste);
  if (!corps.success) throw new Refus(422, "invalid_body", "Planche, nom, dessin, identifiant de requête et, s’il est transmis, ±0,00 (altitude, système vertical, statut) attendus.");
  if (!(await peutEcrire(projectId, userId))) throw new Refus(403, "forbidden", "Ouvrir une session de dessin demande le droit de modifier ce projet.");
  if (!dessin) throw new Refus(400, "invalid_input", "Dessin illisible.", { champs: ["modele"] });
  if (dessin.octets > limiteDessin()) throw new Refus(413, "payload_too_large", "Ce dessin est trop lourd pour une session de dessin.");
  if (!connaitTraces(req) && porteTraceReservee(dessin.texte)) throw pageARecharger("La session n’est pas ouverte, votre dessin n’a pas changé.");
  const position = lirePositionAnnoncee(corps.data.position);
  const s = await enTransaction(async (c) => {
    const deja = (await c.query<LigneSession>(`SELECT ${COLONNES} FROM sandbox_sessions_dessin WHERE hote_id = $1 AND request_id = $2`, [userId, corps.data.requestId])).rows[0];
    if (deja) return { ligne: deja, rejoue: true };
    const id = newId("sd").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
    const ligne = (await c.query<LigneSession>(
      `INSERT INTO sandbox_sessions_dessin (id, projet_id, planche_id, nom, hote_id, modele_base, request_id, zero, position) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9) RETURNING ${COLONNES}`,
      [id, projectId, corps.data.plancheId, corps.data.nom || "Session de dessin", userId, dessin.texte, corps.data.requestId, corps.data.zero ? JSON.stringify(corps.data.zero) : null, position])).rows[0]!;
    await c.query("INSERT INTO sandbox_sessions_dessin_participants (session_id, user_id, droit) VALUES ($1, $2, 'dessine')", [id, userId]);
    return { ligne, rejoue: false };
  });
  res.status(s.rejoue ? 200 : 201).json({ session: fiche(s.ligne), participants: await participantsDe(s.ligne.id), rejoue: s.rejoue });
})));

sessionsDessinRouter.get("/:id", route(async (req, res, projectId, userId) => {
  const s = await sessionDuProjet(pool, projectId, parametre(req, "id"));
  await exigerParticipant(s.id, userId);
  // Le dessin entier est dans la réponse : un participant qui n'a plus le droit d'export ne le lit plus.
  const acces = await loadProjectAccess(projectId, userId);
  if (!acces || !accessAllows(acces, "export")) throw new Refus(403, "export_requis", "Cette session montre le dessin entier : elle demande le droit d’export sur le projet.");
  const depuis = req.query["depuis"] === undefined ? null : Number(req.query["depuis"]);
  if (depuis !== null && (!Number.isInteger(depuis) || depuis < 0)) throw new Refus(422, "invalid_query", "Numéro d'opération attendu.");
  const ops = await pool.query<{ seq: number; auteur_id: string; libelle: string; delta: DeltaPlanche; annule: number | null; cree_le: Date; proposition_agent_id:string|null }>(
    "SELECT seq, auteur_id, libelle, delta, annule, cree_le, proposition_agent_id FROM sandbox_sessions_dessin_operations WHERE session_id = $1 AND seq > $2 ORDER BY seq", [s.id, depuis ?? 0]);
  const noms = await nomsDe([...new Set(ops.rows.map((o) => o.auteur_id))]);
  // Dessin de départ et ±0,00 (figé, `null` = non transmis) : à l'entrée dans la session seulement.
  const depart = depuis === null ? await departDe(pool, s) : null;
  const zero = depart ? (await pool.query<{ zero: unknown }>("SELECT zero FROM sandbox_sessions_dessin WHERE id = $1", [s.id])).rows[0]!.zero : null;
  const connectes = new Set(hubDessin()?.connectes(s.id) ?? []);
  const position = lirePositionAnnoncee(s.position);
  const operations = ops.rows.map((o) => ({ ...o, delta: deltaPartage(o.delta, position) }));
  // Seul l'hôte a un tracé à perdre ; un participant ne reçoit que le groupe vide.
  if (userId === s.hote_id && !connaitTraces(req) && ((depart && porteTraceReservee(depart.octets)) || operations.some((o) => porteTraceReservee(JSON.stringify(o.delta))))) throw pageARecharger("Votre dessin n’a pas changé.");
  const reponse = {
    session: fiche(s),
    participants: (await participantsDe(s.id)).map((p) => ({ ...p, connecte: connectes.has(p.userId) })),
    droit: await droitDansSession(s.id, userId) ?? "lecture",
    // Son propre compte, connu dès l'entrée : l'invité n'attend pas le canal pour savoir qu'il n'est pas l'hôte.
    moi: userId,
    // `modelePartage` (`departSession`) et `deltaPartage` à la lecture aussi : une session ouverte avant cette règle la suit.
    ...(depart ? { zero, position } : {}),
    reservations: await reservationsDe(pool, s.id),
    operations: operations.map((o) => ({ seq: o.seq, auteurId: o.auteur_id, auteur: o.proposition_agent_id ? "Agent" : (noms.get(o.auteur_id) ?? ""), libelle: o.libelle, delta: o.delta, annule: o.annule, creeLe: o.cree_le.toISOString() })),
  };
  if (depart) envoyerAvecDessin(res, reponse, "modeleBase", depart.octets);
  else res.json(reponse);
}));

sessionsDessinRouter.post("/:id/participants", route(async (req, res, projectId, userId) => {
  const corps = invitation.safeParse(req.body);
  if (!corps.success) throw new Refus(422, "invalid_body", "Personne attendue.");
  const s = await sessionDuProjet(pool, projectId, parametre(req, "id"));
  if (s.hote_id !== userId) throw reserveHote();
  if (s.statut !== "ouverte") throw new Refus(409, "session_close", "Cette session est close.");
  const cible = await loadProjectAccess(projectId, corps.data.userId);
  if (!cible || cible.role === "support" || !accessAllows(cible, "comment")) throw new Refus(422, "cible_sans_acces", "Seuls les membres du projet rejoignent une session de dessin.");
  if (!accessAllows(cible, "export")) throw new Refus(422, "cible_sans_position", "Cette personne ne voit pas la position du terrain, que le dessin porte : accordez-lui l’export pour l’inviter.");
  const ecrit = accessAllows(cible, "write");
  const droit: DroitDessin = corps.data.droit ?? (ecrit ? "dessine" : "lecture");
  if (droit === "dessine" && !ecrit) throw new Refus(422, "lecteur_du_projet", "Cette personne lit le projet : elle suit la session en lecture.");
  const n = (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM sandbox_sessions_dessin_participants WHERE session_id = $1", [s.id])).rows[0]!.n;
  if (n >= BORNES_DESSIN.participants) throw new Refus(409, "session_pleine", `${BORNES_DESSIN.participants} participants au plus.`);
  await pool.query("INSERT INTO sandbox_sessions_dessin_participants (session_id, user_id, droit) VALUES ($1, $2, $3) ON CONFLICT (session_id, user_id) DO UPDATE SET droit = EXCLUDED.droit", [s.id, corps.data.userId, droit]);
  await hubDessin()?.participantsChanges(s.id);
  res.status(201).json({ participants: await participantsDe(s.id) });
}));

sessionsDessinRouter.patch("/:id/participants/:userId", route(async (req, res, projectId, userId) => {
  const corps = changementDroit.safeParse(req.body);
  if (!corps.success) throw new Refus(422, "invalid_body", "Droit attendu : dessine ou lecture.");
  const s = await sessionDuProjet(pool, projectId, parametre(req, "id"));
  if (s.hote_id !== userId) throw reserveHote();
  const cibleId = parametre(req, "userId");
  if (cibleId === s.hote_id) throw new Refus(422, "hote", "L’hôte garde le droit de dessiner.");
  if (corps.data.droit === "dessine" && !(await peutEcrire(projectId, cibleId))) throw new Refus(422, "lecteur_du_projet", "Cette personne lit le projet : elle suit la session en lecture.");
  const r = await pool.query("UPDATE sandbox_sessions_dessin_participants SET droit = $3 WHERE session_id = $1 AND user_id = $2", [s.id, cibleId, corps.data.droit]);
  if (!r.rowCount) throw new Refus(404, "not_found", "Participant introuvable.");
  await hubDessin()?.participantsChanges(s.id);
  res.json({ participants: await participantsDe(s.id) });
}));

sessionsDessinRouter.delete("/:id/participants/:userId", route(async (req, res, projectId, userId) => {
  const s = await sessionDuProjet(pool, projectId, parametre(req, "id"));
  const cibleId = parametre(req, "userId");
  if (s.hote_id !== userId && cibleId !== userId) throw reserveHote();
  if (cibleId === s.hote_id) throw new Refus(422, "hote", "L’hôte arrête la session au lieu de la quitter.");
  await pool.query("DELETE FROM sandbox_sessions_dessin_participants WHERE session_id = $1 AND user_id = $2", [s.id, cibleId]);
  // (F19, lot 4) Ses réservations tombent avec son départ ou son retrait.
  const liberees = await pool.query("DELETE FROM sandbox_sessions_dessin_reservations WHERE session_id = $1 AND auteur_id = $2", [s.id, cibleId]);
  await hubDessin()?.participantsChanges(s.id);
  if (liberees.rowCount) hubDessin()?.reservations(s.id);
  res.status(204).end();
}));

sessionsDessinRouter.post("/:id/clore", route(async (req, res, projectId, userId) => {
  const s = await sessionDuProjet(pool, projectId, parametre(req, "id"));
  if (s.hote_id !== userId) throw reserveHote();
  const r = await pool.query<LigneSession>(`UPDATE sandbox_sessions_dessin SET statut = 'close', close_le = now() WHERE id = $1 RETURNING ${COLONNES}`, [s.id]);
  await pool.query("DELETE FROM sandbox_sessions_dessin_reservations WHERE session_id = $1", [s.id]);
  hubDessin()?.close(s.id);
  res.json({ session: fiche(r.rows[0]!) });
}));

sessionsDessinRouter.post("/:id/reservations", route(async (req, res, projectId, userId) => {
  const corps = reservation.safeParse(req.body);
  if (!corps.success) throw new Refus(422, "invalid_body", "Réservation attendue : genre (objet ou balise) et cible.");
  const sessionId = parametre(req, "id");
  await sessionDuProjet(pool, projectId, sessionId);
  await exigerParticipant(sessionId, userId);
  if ((await droitDansSession(sessionId, userId)) !== "dessine") throw new Refus(403, "lecture_seule", "Vous suivez cette session en lecture : demandez à l’hôte le droit de dessiner.");
  const r = await enTransaction(async (c) => {
    const s = await sessionDuProjet(c, projectId, sessionId, true);
    if (s.statut !== "ouverte") throw new Refus(409, "session_close", "Cette session est close.");
    const { genre, cible } = corps.data;
    const deja = (await reservationsDe(c, s.id)).find((x) => x.genre === genre && x.cible === cible);
    if (deja) {
      if (deja.auteurId !== userId) throw new Refus(409, "deja_reservee", "Déjà réservé par un autre participant.", { reservation: deja });
      return { cree: false };
    }
    if (!cibleReservable(await dessinEnregistre(c, s), genre, cible)) throw new Refus(404, "cible_introuvable", "Objet ou balise introuvable dans le dessin enregistré.");
    const n = (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM sandbox_sessions_dessin_reservations WHERE session_id = $1", [s.id])).rows[0]!.n;
    if (n >= BORNES_DESSIN.reservations) throw new Refus(409, "limite", `${BORNES_DESSIN.reservations} réservations au plus par session.`);
    await c.query("INSERT INTO sandbox_sessions_dessin_reservations (session_id, genre, cible, auteur_id) VALUES ($1, $2, $3, $4)", [s.id, genre, cible, userId]);
    return { cree: true };
  });
  if (r.cree) hubDessin()?.reservations(sessionId);
  res.status(r.cree ? 201 : 200).json({ reservations: await reservationsDe(pool, sessionId) });
}));

sessionsDessinRouter.delete("/:id/reservations/:genre/:cible", route(async (req, res, projectId, userId) => {
  const s = await sessionDuProjet(pool, projectId, parametre(req, "id"));
  await exigerParticipant(s.id, userId);
  const l = (await pool.query<{ auteur_id: string }>("SELECT auteur_id FROM sandbox_sessions_dessin_reservations WHERE session_id = $1 AND genre = $2 AND cible = $3", [s.id, parametre(req, "genre"), parametre(req, "cible")])).rows[0];
  if (!l) throw new Refus(404, "not_found", "Réservation introuvable.");
  if (l.auteur_id !== userId && s.hote_id !== userId) throw new Refus(403, "pas_votre_reservation", "Seul son auteur libère une réservation ; l’hôte peut la retirer.");
  await pool.query("DELETE FROM sandbox_sessions_dessin_reservations WHERE session_id = $1 AND genre = $2 AND cible = $3", [s.id, parametre(req, "genre"), parametre(req, "cible")]);
  hubDessin()?.reservations(s.id);
  res.json({ reservations: await reservationsDe(pool, s.id) });
}));

sessionsDessinRouter.post("/:id/operations", route(async (req, res, projectId, userId) => {
  const corps = operation.safeParse(req.body);
  if (!corps.success || !estDeltaPlanche(corps.data.delta)) throw new Refus(422, "invalid_body", "Opération attendue : numéro de base, delta, libellé, identifiant de requête.");
  const delta = corps.data.delta as DeltaPlanche;
  if (Buffer.byteLength(JSON.stringify(delta)) > BORNES_DESSIN.octetsOperation) throw new Refus(413, "trop_grande", "Opération trop grande.");
  const sessionId = parametre(req, "id");
  await sessionDuProjet(pool, projectId, sessionId);
  await exigerParticipant(sessionId, userId);
  if ((await droitDansSession(sessionId, userId)) !== "dessine") throw new Refus(403, "lecture_seule", "Vous suivez cette session en lecture : demandez à l’hôte le droit de dessiner.");
  const ref=corps.data.propositionAgent;
  if(ref&&corps.data.annule!==undefined)throw new Refus(422,"invalid_body","Une proposition ne peut pas annuler une opération.");
  let reservationAgent:ReturnType<typeof propositionsAgents.reserver>=null;
  let r;
  try{r = await enTransaction(async (c) => {
    const s = await sessionDuProjet(c, projectId, sessionId, true);
    if (s.statut !== "ouverte") throw new Refus(409, "session_close", "Cette session est close.");
    const position = lirePositionAnnoncee(s.position);
    const deja = (await c.query<{ seq: number; delta: DeltaPlanche; proposition_agent_id: string | null }>("SELECT seq, delta, proposition_agent_id FROM sandbox_sessions_dessin_operations WHERE session_id = $1 AND auteur_id = $2 AND request_id = $3", [s.id, userId, corps.data.requestId])).rows[0];
    if (deja) {
      // Nouvel essai d'une proposition déjà enregistrée (accusé de COMMIT perdu au premier essai) : l'opération et son
      // journal sont durables, la proposition est donc appliquée, jamais laissée « en attente » (revue Codex de #798).
      if (ref && deja.proposition_agent_id) reservationAgent = propositionsAgents.reserver(userId, ref.planche, ref.id, ref.empreinte);
      return { seq: deja.seq, delta: deltaPartage(deja.delta, position), rejoue: true };
    }
    if (corps.data.baseSeq > s.seq) throw new Refus(422, "base_inconnue", "Numéro de base postérieur à la dernière opération enregistrée.");
    if (s.seq >= BORNES_DESSIN.operations) throw new Refus(409, "limite", `${BORNES_DESSIN.operations} opérations au plus par session : arrêtez-la et ouvrez-en une autre.`);
    if (corps.data.annule !== undefined) {
      const visee = (await c.query<{ auteur_id: string }>("SELECT auteur_id FROM sandbox_sessions_dessin_operations WHERE session_id = $1 AND seq = $2", [s.id, corps.data.annule])).rows[0];
      if (!visee) throw new Refus(404, "not_found", "Opération à annuler introuvable.");
      if (visee.auteur_id !== userId) throw new Refus(403, "pas_votre_operation", "Chacun n’annule que ses propres opérations.");
      // Déjà annulée : une annulation en vigueur la vise (une annulation annulée l'a rétablie, elle peut l'être à nouveau).
      const annulations = (await c.query<{ seq: number; annule: number | null }>("SELECT seq, annule FROM sandbox_sessions_dessin_operations WHERE session_id = $1 AND annule IS NOT NULL", [s.id])).rows;
      if (operationsAnnulees(annulations).has(corps.data.annule)) throw new Refus(409, "deja_annulee", "Cette opération est déjà annulée.");
    }
    const base = (await departDe(c, s)).modele();
    const ops = (await c.query<{ seq: number; delta: DeltaPlanche }>("SELECT seq, delta FROM sandbox_sessions_dessin_operations WHERE session_id = $1 ORDER BY seq", [s.id])).rows
      .map((o) => ({ seq: o.seq, delta: deltaPartage(o.delta, position) }));
    let modeleBase: Modele = base;
    for (const o of ops) if (o.seq <= corps.data.baseSeq) modeleBase = appliquerDeltaPlanche(modeleBase, o.delta);
    let deltaApplique=deltaPartage(delta,position),libelle=corps.data.libelle,propositionId:string|null=null;
    if(ref){
      if(ref.planche!==s.planche_id||s.hote_id!==userId)throw new Refus(404,"not_found","Proposition introuvable pour cette session.");
      if(corps.data.baseSeq!==s.seq)throw new Refus(409,"perimee","La session de dessin a changé.");
      const a=propositionsAgents.reserver(userId,ref.planche,ref.id,ref.empreinte);
      if(!a)throw new Refus(404,"not_found","Proposition introuvable.");
      reservationAgent=a;
      const resultat=await appliquerPropositionDansTransaction(c,a,modeleBase,ref.resultatScript);
      if(!resultat.ok){a.fermer(resultat.motif==="perimee"?"perimee":"refusee");throw new Refus(409,resultat.motif,"Proposition refusée.");}
      const nouveau=differencePlanche(modeleBase,modelePartage(resultat.modele,position));
      if(!estDeltaPlanche(nouveau))throw new Refus(409,"illisible","Delta de la proposition illisible.");
      if(Buffer.byteLength(JSON.stringify(nouveau))>BORNES_DESSIN.octetsOperation)throw new Refus(413,"trop_grande","Opération trop grande.");
      deltaApplique=nouveau;libelle=resultat.libelle;propositionId=resultat.journalId;
    }
    const report = reporterOperation(modeleBase, ops.filter((o) => o.seq > corps.data.baseSeq).map((o) => o.delta), deltaApplique);
    if (!report.ok) {
      throw new Refus(409, report.motif === "conflit" ? "conflit" : "illisible",
        report.motif === "conflit" ? "Quelqu’un a changé la même chose entre-temps : votre opération n’est pas enregistrée." : "Votre opération ne s’applique plus au dessin enregistré : elle n’est pas enregistrée.",
        { entrees: report.entrees, seq: s.seq });
    }
    let enregistre = report.delta, avantOperation: Modele | null = null;
    const avantOp = (): Modele => (avantOperation ??= ops.reduce((m, o) => (o.seq > corps.data.baseSeq ? appliquerDeltaPlanche(m, o.delta) : m), modeleBase));
    const retenu = dessinOperation(userId === s.hote_id ? report.modele : avantOp(), report.modele, position, userId === s.hote_id);
    // Le numéro suivant reste celui du report : le navigateur y lit la renumérotation de ses créations.
    if (retenu !== report.modele) enregistre = { ...differencePlanche(avantOp(), retenu), ...(report.delta.prochainId === undefined ? {} : { prochainId: report.delta.prochainId }) };
    if (!connaitTraces(req) && porteTraceReservee(JSON.stringify(enregistre))) throw pageARecharger("Votre opération n’est pas enregistrée.");
    // (F19, lot 4) Une entrée réservée par un autre participant n'est changée par personne d'autre.
    const reservations = await reservationsDe(c, s.id);
    const courant = reservations.length || userId !== s.hote_id ? avantOp() : modeleBase;
    // Un invité ne déclare, ne modifie ni ne retire le point de base ou l'Emplacement, même en appelant la route.
    // Comparé aussi avant le retrait : une position posée sans annonce est refusée, pas seulement ignorée.
    if (userId !== s.hote_id && (!memePositionPartagee(courant, appliquerDeltaPlanche(courant, enregistre)) || poseHorsAnnonce(delta, position))) {
      throw new Refus(403, "position_hote", "Seul l’hôte de la session change le point de base et l’Emplacement : votre opération n’est pas enregistrée.", { seq: s.seq });
    }
    if (reservations.length) {
      const r = reservationTouchee(courant, enregistre, reservations, userId) as (ReservationSession & { auteur: string }) | null;
      if (r) throw new Refus(409, "reservee", "Objet réservé par un autre participant : votre opération n’est pas enregistrée.", { reservation: r, seq: s.seq });
    }
    const seq = s.seq + 1;
    await c.query(
      "INSERT INTO sandbox_sessions_dessin_operations (session_id, seq, auteur_id, libelle, delta, annule, request_id, proposition_agent_id) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)",
      [s.id, seq, userId, libelle, JSON.stringify(enregistre), corps.data.annule ?? null, corps.data.requestId,propositionId]);
    await c.query("UPDATE sandbox_sessions_dessin SET seq = $2 WHERE id = $1", [s.id, seq]);
    return { seq, delta: enregistre, rejoue: false };
  });
  const agent=reservationAgent as ReturnType<typeof propositionsAgents.reserver>;
  agent?.fermer("appliquee");
  }catch(e){
    const agent=reservationAgent as ReturnType<typeof propositionsAgents.reserver>;
    if(agent&&!(e instanceof Refus)){
      // Échec hors refus (accusé de COMMIT perdu, connexion coupée) : l'opération a pu être enregistrée avec son journal.
      // Relire sur une connexion fraîche avant de rouvrir la proposition ; une relecture impossible laisse l'issue
      // indéterminée, réconciliée au prochain essai (revue Codex de #798, comme l'acceptation seule).
      const ecrite=await pool.query("SELECT 1 FROM sandbox_sessions_dessin_operations WHERE session_id = $1 AND auteur_id = $2 AND request_id = $3",[sessionId,userId,corps.data.requestId])
        .then((l)=>l.rowCount!==0,()=>undefined);
      agent.fermer(ecrite===undefined?"indeterminee":ecrite?"appliquee":"attente");
      throw e;
    }
    agent?.fermer(e instanceof Refus?"refusee":"attente");
    throw e;
  }
  if (!r.rejoue) hubDessin()?.operation(sessionId, r.seq, userId);
  res.status(r.rejoue ? 200 : 201).json({ seq: r.seq, delta: r.delta, rejoue: r.rejoue });
}));
