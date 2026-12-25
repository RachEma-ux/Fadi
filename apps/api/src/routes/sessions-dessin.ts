import { appliquerPropositionDansTransaction,refPropositionAgentSchema } from "../lib/sandbox-agents-propositions-commit.js";
import { propositionsAgents } from "../lib/sandbox-agents.js";
/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6, D1-F19-034 ; option 11a accordée par le maître d'ouvrage le
 * 29 novembre 2026) — routes des sessions de dessin de la Planche, montées sous `/projects/:projectId/sessions-dessin`.
 * Tout ce qui est durable passe ici ; le canal (`lib/dessin-hub.ts`) n'annonce que des faits enregistrés.
 *
 *   GET    /                         sessions ouvertes du projet où l'on participe ; `closes` : celles que le propriétaire a
 *                                    closes ; `sansHote` (propriétaire seul) : ouvertes dont l'hôte est parti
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
 *   POST   /:id/clore                → clore (hôte, ou propriétaire du projet si l'hôte est parti) ; une session déjà close
 *                                    garde son auteur et son heure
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
import { deltaPartage, differencePlanche,appliquerDeltaPlanche, cibleReservable, estDeltaPlanche, lireModelePlanche, memePositionPartagee, modelePartage, operationsAnnulees, poseHorsAnnonce, POSITIONS_ANNONCEES, lirePositionAnnoncee, reporterOperation, reservationTouchee, type DeltaPlanche, type Modele, type ReservationSession } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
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
sessionsDessinRouter.use(express.json({ limit: "8mb" }));

const identifiant = z.string().min(1).max(200).regex(/^[A-Za-z0-9_.:-]+$/);
const plancheId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const droitSchema = z.enum(["dessine", "lecture"]);
const ouverture = z.object({ plancheId, nom: z.string().trim().max(120), modele: z.unknown(), requestId: identifiant, zero: ZERO_SESSION.optional(), position: z.enum(POSITIONS_ANNONCEES).nullish() }).strict();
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
  close_le: Date | null;
  close_par: string | null;
  /** Position annoncée à l'hôte à l'ouverture ; `null` = non partagée. */
  position: string | null;
}
const COLONNES = "id, projet_id, planche_id, nom, hote_id, seq, statut, cree_le, close_le, close_par, position";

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

const introuvable = () => new Refus(404, "not_found", "Session de dessin introuvable.");
async function sessionDuProjet(q: Pick<PoolClient, "query"> | typeof pool, projectId: string, id: string, verrou = false): Promise<LigneSession> {
  const r = await q.query<LigneSession>(`SELECT ${COLONNES} FROM sandbox_sessions_dessin WHERE id = $1 AND projet_id = $2${verrou ? " FOR UPDATE" : ""}`, [id, projectId]);
  if (!r.rows[0]) throw introuvable();
  return r.rows[0];
}

/**
 * Session où ce compte est invité. Une seule lecture, donc même réponse et même travail pour une session inexistante et pour
 * une session où il ne l'est pas ; à faire avant tout autre refus, qui dirait qu'elle existe.
 */
async function sessionSuivie(projectId: string, id: string, userId: string): Promise<LigneSession> {
  const r = await pool.query<LigneSession>(
    `SELECT ${COLONNES} FROM sandbox_sessions_dessin s WHERE id = $1 AND projet_id = $2
        AND EXISTS (SELECT 1 FROM sandbox_sessions_dessin_participants p WHERE p.session_id = s.id AND p.user_id = $3)`, [id, projectId, userId]);
  if (!r.rows[0]) throw introuvable();
  return r.rows[0];
}

/** Une session close à l'instant n'a plus aucun droit : c'est sa clôture qui se dit, pas une lecture seule. */
async function refusDeDessiner(projectId: string, sessionId: string): Promise<Refus> {
  if ((await sessionDuProjet(pool, projectId, sessionId)).statut === "close") return new Refus(409, "session_close", "Cette session est close.");
  return new Refus(403, "lecture_seule", "Vous suivez cette session en lecture : demandez à l’hôte le droit de dessiner.");
}

const fiche = (s: LigneSession) => ({ id: s.id, plancheId: s.planche_id, nom: s.nom, hoteId: s.hote_id, seq: s.seq, statut: s.statut, creeLe: s.cree_le.toISOString() });

/** Close par un autre que l'hôte : par qui et quand ; `null` sinon (l'hôte, ou une clôture d'avant `close_par`). */
async function clotureDe(s: LigneSession): Promise<{ par: string; le: string } | null> {
  if (!s.close_par || !s.close_le || s.close_par === s.hote_id) return null;
  return { par: (await nomsDe([s.close_par])).get(s.close_par) ?? "", le: s.close_le.toISOString() };
}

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

/** Dessin enregistré de la session (départ et toutes ses opérations). */
async function dessinEnregistre(c: Pick<PoolClient, "query">, sessionId: string): Promise<Modele> {
  let m = (await c.query<{ modele_base: Modele }>("SELECT modele_base FROM sandbox_sessions_dessin WHERE id = $1", [sessionId])).rows[0]!.modele_base;
  for (const o of (await c.query<{ delta: DeltaPlanche }>("SELECT delta FROM sandbox_sessions_dessin_operations WHERE session_id = $1 ORDER BY seq", [sessionId])).rows) m = appliquerDeltaPlanche(m, o.delta);
  return m;
}

sessionsDessinRouter.get("/", route(async (_req, res, projectId, userId) => {
  const r = await pool.query<LigneSession>(
    `SELECT ${COLONNES.split(", ").map((c) => `s.${c}`).join(", ")} FROM sandbox_sessions_dessin s JOIN sandbox_sessions_dessin_participants p ON p.session_id = s.id
      WHERE s.projet_id = $1 AND p.user_id = $2 AND s.statut = 'ouverte' ORDER BY s.cree_le DESC LIMIT 50`, [projectId, userId]);
  const closes = await pool.query<LigneSession>(
    `SELECT ${COLONNES.split(", ").map((c) => `s.${c}`).join(", ")} FROM sandbox_sessions_dessin s JOIN sandbox_sessions_dessin_participants p ON p.session_id = s.id
      WHERE s.projet_id = $1 AND p.user_id = $2 AND s.statut = 'close' AND s.close_par <> s.hote_id ORDER BY s.close_le DESC LIMIT 10`, [projectId, userId]);
  // Le nom d'une session sans hôte, jamais son dessin : le propriétaire peut ne pas y être invité.
  const sansHote = await pool.query<{ id: string; nom: string; hote_id: string; cree_le: Date }>(
    `SELECT s.id, s.nom, s.hote_id, s.cree_le FROM sandbox_sessions_dessin s JOIN projects j ON j.id = s.projet_id AND j.owner_id = $2
      WHERE s.projet_id = $1 AND s.statut = 'ouverte' AND session_dessin_sans_hote(s.projet_id, s.hote_id) ORDER BY s.cree_le DESC LIMIT 50`, [projectId, userId]);
  const noms = await nomsDe([...closes.rows.map((s) => s.close_par!), ...sansHote.rows.map((s) => s.hote_id)]);
  res.json({
    sessions: r.rows.map(fiche),
    closes: closes.rows.map((s) => ({ id: s.id, nom: s.nom, par: noms.get(s.close_par!) ?? "", le: s.close_le!.toISOString() })),
    sansHote: sansHote.rows.map((s) => ({ id: s.id, nom: s.nom, hote: noms.get(s.hote_id) ?? "", creeLe: s.cree_le.toISOString() })),
  });
}));

sessionsDessinRouter.post("/", route(async (req, res, projectId, userId) => {
  const corps = ouverture.safeParse(req.body);
  if (!corps.success) throw new Refus(422, "invalid_body", "Planche, nom, dessin, identifiant de requête et, s’il est transmis, ±0,00 (altitude, système vertical, statut) attendus.");
  if (!(await peutEcrire(projectId, userId))) throw new Refus(403, "forbidden", "Ouvrir une session de dessin demande le droit de modifier ce projet.");
  const lu = lireModelePlanche(corps.data.modele);
  if (!lu) throw new Refus(400, "invalid_input", "Dessin illisible.", { champs: ["modele"] });
  // Refus par défaut : sans annonce (hôte muet ou d'une version antérieure), la position n'est pas partagée, et seuls
  // les champs déclarés sans position sont gardés, quel que soit le client.
  const position = lirePositionAnnoncee(corps.data.position), modele = modelePartage(lu, position);
  const s = await enTransaction(async (c) => {
    const deja = (await c.query<LigneSession>(`SELECT ${COLONNES} FROM sandbox_sessions_dessin WHERE hote_id = $1 AND request_id = $2`, [userId, corps.data.requestId])).rows[0];
    if (deja) return { ligne: deja, rejoue: true };
    const id = newId("sd").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
    const ligne = (await c.query<LigneSession>(
      `INSERT INTO sandbox_sessions_dessin (id, projet_id, planche_id, nom, hote_id, modele_base, request_id, zero, position) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9) RETURNING ${COLONNES}`,
      [id, projectId, corps.data.plancheId, corps.data.nom || "Session de dessin", userId, JSON.stringify(modele), corps.data.requestId, corps.data.zero ? JSON.stringify(corps.data.zero) : null, position])).rows[0]!;
    await c.query("INSERT INTO sandbox_sessions_dessin_participants (session_id, user_id, droit) VALUES ($1, $2, 'dessine')", [id, userId]);
    return { ligne, rejoue: false };
  });
  res.status(s.rejoue ? 200 : 201).json({ session: fiche(s.ligne), participants: await participantsDe(s.ligne.id), rejoue: s.rejoue });
}));

sessionsDessinRouter.get("/:id", route(async (req, res, projectId, userId) => {
  const s = await sessionSuivie(projectId, parametre(req, "id"), userId);
  // Le dessin entier est dans la réponse : un participant qui n'a plus le droit d'export ne le lit plus.
  const acces = await loadProjectAccess(projectId, userId);
  if (!acces || !accessAllows(acces, "export")) throw new Refus(403, "export_requis", "Cette session montre le dessin entier : elle demande le droit d’export sur le projet.");
  const depuis = req.query["depuis"] === undefined ? null : Number(req.query["depuis"]);
  if (depuis !== null && (!Number.isInteger(depuis) || depuis < 0)) throw new Refus(422, "invalid_query", "Numéro d'opération attendu.");
  const ops = await pool.query<{ seq: number; auteur_id: string; libelle: string; delta: DeltaPlanche; annule: number | null; cree_le: Date; proposition_agent_id:string|null }>(
    "SELECT seq, auteur_id, libelle, delta, annule, cree_le, proposition_agent_id FROM sandbox_sessions_dessin_operations WHERE session_id = $1 AND seq > $2 ORDER BY seq", [s.id, depuis ?? 0]);
  const noms = await nomsDe([...new Set(ops.rows.map((o) => o.auteur_id))]);
  // Dessin de départ et ±0,00 (figé, `null` = non transmis) : à l'entrée dans la session seulement.
  const depart = depuis === null ? (await pool.query<{ modele_base: Modele; zero: unknown }>("SELECT modele_base, zero FROM sandbox_sessions_dessin WHERE id = $1", [s.id])).rows[0]! : undefined;
  const connectes = new Set(hubDessin()?.connectes(s.id) ?? []);
  const cloture = await clotureDe(s);
  const position = lirePositionAnnoncee(s.position);
  res.json({
    session: { ...fiche(s), ...(cloture ? { cloture } : {}) },
    participants: (await participantsDe(s.id)).map((p) => ({ ...p, connecte: connectes.has(p.userId) })),
    droit: await droitDansSession(s.id, userId) ?? "lecture",
    // Son propre compte, connu dès l'entrée : l'invité n'attend pas le canal pour savoir qu'il n'est pas l'hôte.
    moi: userId,
    // `modelePartage` et `deltaPartage` à la lecture aussi : une session ouverte avant cette règle la suit.
    ...(depart ? { modeleBase: modelePartage(depart.modele_base, position), zero: depart.zero, position } : {}),
    reservations: await reservationsDe(pool, s.id),
    operations: ops.rows.map((o) => ({ seq: o.seq, auteurId: o.auteur_id, auteur: o.proposition_agent_id ? "Agent" : (noms.get(o.auteur_id) ?? ""), libelle: o.libelle, delta: deltaPartage(o.delta, position), annule: o.annule, creeLe: o.cree_le.toISOString() })),
  });
}));

sessionsDessinRouter.post("/:id/participants", route(async (req, res, projectId, userId) => {
  const corps = invitation.safeParse(req.body);
  if (!corps.success) throw new Refus(422, "invalid_body", "Personne attendue.");
  const s = await sessionSuivie(projectId, parametre(req, "id"), userId);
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
  const s = await sessionSuivie(projectId, parametre(req, "id"), userId);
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
  const s = await sessionSuivie(projectId, parametre(req, "id"), userId);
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
  // Comme `sessionSuivie`, mais le propriétaire voit aussi, sans y être invité, une session dont l'hôte est parti : une seule lecture, sans verrou.
  const visible = await pool.query(
    `SELECT 1 FROM sandbox_sessions_dessin s WHERE s.id = $1 AND s.projet_id = $2
        AND (EXISTS (SELECT 1 FROM sandbox_sessions_dessin_participants p WHERE p.session_id = s.id AND p.user_id = $3)
          OR (EXISTS (SELECT 1 FROM projects o WHERE o.id = s.projet_id AND o.owner_id = $3) AND session_dessin_sans_hote(s.projet_id, s.hote_id)))`, [parametre(req, "id"), projectId, userId]);
  if (visible.rowCount !== 1) throw introuvable();
  const r = await enTransaction(async (c) => {
    // Le projet d'abord, comme sa suppression : un transfert ou une suppression en cours est attendu, sans verrou croisé.
    const proprietaire = (await c.query("SELECT 1 FROM projects WHERE id = $1 AND owner_id = $2 FOR SHARE", [projectId, userId])).rowCount === 1;
    const s = await sessionDuProjet(c, projectId, parametre(req, "id"), true);
    const invite = (await c.query("SELECT 1 FROM sandbox_sessions_dessin_participants WHERE session_id = $1 AND user_id = $2", [s.id, userId])).rowCount === 1;
    if (s.hote_id !== userId) {
      const sansHote = (await c.query<{ oui: boolean }>("SELECT session_dessin_sans_hote($1, $2) AS oui", [s.projet_id, s.hote_id])).rows[0]!.oui;
      if (!proprietaire || !sansHote) {
        // Une session où l'on n'est pas invité reste introuvable, y compris pour le propriétaire tant que l'hôte est là.
        if (!invite) throw introuvable();
        if (proprietaire && s.statut === "close") return { ligne: s, faite: false, invite: true };
        throw proprietaire ? new Refus(403, "hote_present", "L’hôte a toujours accès au projet : lui seul arrête sa session.") : reserveHote();
      }
    }
    // Le propriétaire non invité ne reçoit que ce que sa liste lui montrait, et la clôture.
    if (s.statut === "close") return { ligne: s, faite: false, invite };
    const ligne = (await c.query<LigneSession>(`UPDATE sandbox_sessions_dessin SET statut = 'close', close_le = now(), close_par = $2 WHERE id = $1 RETURNING ${COLONNES}`, [s.id, userId])).rows[0]!;
    await c.query("DELETE FROM sandbox_sessions_dessin_reservations WHERE session_id = $1", [s.id]);
    return { ligne, faite: true, invite };
  });
  const cloture = await clotureDe(r.ligne);
  if (r.faite) hubDessin()?.close(r.ligne.id, cloture ?? undefined);
  // Un hôte qui n'a plus l'export arrête quand même sa session ; la réponse, elle, porterait le nom du dessin.
  const acces = await loadProjectAccess(projectId, userId);
  if (!acces || !accessAllows(acces, "export")) return void res.status(204).end();
  res.json({ session: { ...(r.invite ? fiche(r.ligne) : { id: r.ligne.id, nom: r.ligne.nom, statut: r.ligne.statut }), ...(cloture ? { cloture } : {}) } });
}));

sessionsDessinRouter.post("/:id/reservations", route(async (req, res, projectId, userId) => {
  const corps = reservation.safeParse(req.body);
  if (!corps.success) throw new Refus(422, "invalid_body", "Réservation attendue : genre (objet ou balise) et cible.");
  const sessionId = parametre(req, "id");
  await sessionSuivie(projectId, sessionId, userId);
  if ((await droitDansSession(sessionId, userId)) !== "dessine") throw await refusDeDessiner(projectId, sessionId);
  const r = await enTransaction(async (c) => {
    const s = await sessionDuProjet(c, projectId, sessionId, true);
    if (s.statut !== "ouverte") throw new Refus(409, "session_close", "Cette session est close.");
    const { genre, cible } = corps.data;
    const deja = (await reservationsDe(c, s.id)).find((x) => x.genre === genre && x.cible === cible);
    if (deja) {
      if (deja.auteurId !== userId) throw new Refus(409, "deja_reservee", "Déjà réservé par un autre participant.", { reservation: deja });
      return { cree: false };
    }
    if (!cibleReservable(await dessinEnregistre(c, s.id), genre, cible)) throw new Refus(404, "cible_introuvable", "Objet ou balise introuvable dans le dessin enregistré.");
    const n = (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM sandbox_sessions_dessin_reservations WHERE session_id = $1", [s.id])).rows[0]!.n;
    if (n >= BORNES_DESSIN.reservations) throw new Refus(409, "limite", `${BORNES_DESSIN.reservations} réservations au plus par session.`);
    await c.query("INSERT INTO sandbox_sessions_dessin_reservations (session_id, genre, cible, auteur_id) VALUES ($1, $2, $3, $4)", [s.id, genre, cible, userId]);
    return { cree: true };
  });
  if (r.cree) hubDessin()?.reservations(sessionId);
  res.status(r.cree ? 201 : 200).json({ reservations: await reservationsDe(pool, sessionId) });
}));

sessionsDessinRouter.delete("/:id/reservations/:genre/:cible", route(async (req, res, projectId, userId) => {
  const s = await sessionSuivie(projectId, parametre(req, "id"), userId);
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
  await sessionSuivie(projectId, sessionId, userId);
  if ((await droitDansSession(sessionId, userId)) !== "dessine") throw await refusDeDessiner(projectId, sessionId);
  const ref=corps.data.propositionAgent;
  if(ref&&corps.data.annule!==undefined)throw new Refus(422,"invalid_body","Une proposition ne peut pas annuler une opération.");
  let reservationAgent:ReturnType<typeof propositionsAgents.reserver>=null;
  let r;
  try{r = await enTransaction(async (c) => {
    const s = await sessionDuProjet(c, projectId, sessionId, true);
    if (s.statut !== "ouverte") throw new Refus(409, "session_close", "Cette session est close.");
    const position = lirePositionAnnoncee(s.position);
    // L'opération de cette demande, ou celle qui porte déjà cette proposition : un nouvel essai peut avoir un autre identifiant de requête.
    const deja = (await c.query<{ seq: number; delta: DeltaPlanche; proposition_agent_id: string | null }>(
      `SELECT seq, delta, proposition_agent_id FROM sandbox_sessions_dessin_operations
        WHERE session_id = $1 AND auteur_id = $2 AND (request_id = $3 OR proposition_agent_id = $4::uuid) ORDER BY request_id = $3 DESC LIMIT 1`, [s.id, userId, corps.data.requestId, ref?.id ?? null])).rows[0];
    if (deja) {
      if (ref ? deja.proposition_agent_id !== ref.id || ref.planche !== s.planche_id : deja.proposition_agent_id !== null) throw new Refus(409, "demande_differente", "Cette demande a déjà été enregistrée avec un autre contenu : rien n’est ajouté au dessin.");
      // Nouvel essai d'une proposition déjà enregistrée (accusé de COMMIT perdu au premier essai) : l'opération et son
      // journal sont durables, la proposition est donc appliquée, jamais laissée « en attente » (revue Codex de #798).
      if (ref) reservationAgent = propositionsAgents.reserver(userId, ref.planche, ref.id, ref.empreinte);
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
    const base = modelePartage((await c.query<{ modele_base: Modele }>("SELECT modele_base FROM sandbox_sessions_dessin WHERE id = $1", [s.id])).rows[0]!.modele_base, position);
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
    // (F19, lot 4) Une entrée réservée par un autre participant n'est changée par personne d'autre.
    const reservations = await reservationsDe(c, s.id);
    let courant = modeleBase;
    if (reservations.length || userId !== s.hote_id) for (const o of ops) if (o.seq > corps.data.baseSeq) courant = appliquerDeltaPlanche(courant, o.delta);
    // Un invité ne déclare, ne modifie ni ne retire le point de base ou l'Emplacement, même en appelant la route.
    // Comparé aussi avant le retrait : une position posée sans annonce est refusée, pas seulement ignorée.
    if (userId !== s.hote_id && (!memePositionPartagee(courant, appliquerDeltaPlanche(courant, report.delta)) || poseHorsAnnonce(delta, position))) {
      throw new Refus(403, "position_hote", "Seul l’hôte de la session change le point de base et l’Emplacement : votre opération n’est pas enregistrée.", { seq: s.seq });
    }
    if (reservations.length) {
      const r = reservationTouchee(courant, report.delta, reservations, userId) as (ReservationSession & { auteur: string }) | null;
      if (r) throw new Refus(409, "reservee", "Objet réservé par un autre participant : votre opération n’est pas enregistrée.", { reservation: r, seq: s.seq });
    }
    const seq = s.seq + 1;
    await c.query(
      "INSERT INTO sandbox_sessions_dessin_operations (session_id, seq, auteur_id, libelle, delta, annule, request_id, proposition_agent_id) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)",
      [s.id, seq, userId, libelle, JSON.stringify(report.delta), corps.data.annule ?? null, corps.data.requestId,propositionId]);
    await c.query("UPDATE sandbox_sessions_dessin SET seq = $2 WHERE id = $1", [s.id, seq]);
    return { seq, delta: report.delta, rejoue: false };
  });
  const agent=reservationAgent as ReturnType<typeof propositionsAgents.reserver>;
  agent?.fermer("appliquee");
  }catch(e){
    const agent=reservationAgent as ReturnType<typeof propositionsAgents.reserver>;
    if(agent&&!(e instanceof Refus)){
      // Échec hors refus (accusé de COMMIT perdu, connexion coupée) : l'opération a pu être enregistrée avec son journal.
      // Relire sur une connexion fraîche avant de rouvrir la proposition ; une relecture impossible laisse l'issue
      // indéterminée, réconciliée au prochain essai (revue Codex de #798, comme l'acceptation seule).
      const ecrite=await pool.query("SELECT 1 FROM sandbox_sessions_dessin_operations WHERE session_id = $1 AND auteur_id = $2 AND proposition_agent_id = $3",[sessionId,userId,ref!.id])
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
