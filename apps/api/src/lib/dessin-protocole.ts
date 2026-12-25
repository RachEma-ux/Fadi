/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6, D1-F19-034 ; option 11a) — protocole du canal de la session de dessin
 * de la Planche. Pur, testé par `dessin-hub.test.ts`. Même socle que le canal du Studio (`temps-reel-protocole.ts`) :
 * bornes, codes de fermeture, limiteur de débit, et deux classes de messages :
 * - **éphémères** (curseur nommé, inférence visée, saisie de Mesures, tracé en cours) : bornés en débit, jamais
 *   enregistrés, jamais renvoyés à leur auteur ;
 * - **durables** (opération enregistrée, participants, clôture) : ils n'annoncent qu'un fait déjà écrit par les routes
 *   HTTP (`routes/sessions-dessin.ts`) ; une opération est relue par la route `GET …/operations?depuis=` avec le droit
 *   du destinataire, jamais transportée par le canal.
 */
import { STATUTS_VALEUR, SYSTEME_VERTICAL_MAX } from "@parcours/sandbox-planche-model";
import { z } from "zod";
import { BORNES_TEMPS_REEL } from "./temps-reel-protocole.js";

export const CHEMIN_CANAL_DESSIN = "/temps-reel-dessin";

export const BORNES_DESSIN = Object.freeze({
  /** Points d'un tracé en cours relayé (au-delà, refusé). */
  pointsTrace: 200,
  /** Longueur d'un texte relayé (inférence, saisie de Mesures, nom d'outil). */
  texte: 60,
  participants: 20,
  operations: 5000,
  /** Taille d'une opération (le delta sérialisé), comme un enregistrement de Planche. */
  octetsOperation: 8 * 1024 * 1024,
  /** (F19, lot 4) Réservations d'une session (borne technique). */
  reservations: 200,
});

/**
 * ±0,00 de l'hôte, transmis à l'ouverture d'une session : altitude, système vertical, statut, et rien d'autre. Sans
 * altitude (`null` = non évaluée), il n'a ni système ni statut.
 */
export const ZERO_SESSION = z
  .object({ altitude: z.number().finite().nullable(), systemeVertical: z.string().trim().max(SYSTEME_VERTICAL_MAX), statut: z.enum(STATUTS_VALEUR).nullable() })
  .strict()
  .refine((x) => x.altitude !== null || (x.systemeVertical === "" && x.statut === null));

const identifiant = z.string().min(1).max(200).regex(/^[A-Za-z0-9_.:-]+$/);
const coordonnee = z.number().finite().min(-1e7).max(1e7);
const point = z.object({ x: coordonnee, y: coordonnee, z: coordonnee }).strict();
const texte = z.string().max(BORNES_DESSIN.texte);

export const MESSAGE_CLIENT_DESSIN = z.discriminatedUnion("type", [
  z.object({ v: z.literal(1), type: z.literal("rejoindre"), sessionId: identifiant }).strict(),
  z.object({ v: z.literal(1), type: z.literal("quitter") }).strict(),
  z.object({ v: z.literal(1), type: z.literal("curseur"), point, inference: texte.optional(), saisie: texte.optional(), outil: texte.optional() }).strict(),
  z.object({ v: z.literal(1), type: z.literal("curseur-masque") }).strict(),
  z.object({ v: z.literal(1), type: z.literal("trace"), genre: z.enum(["trait", "volume"]), points: z.array(point).min(1).max(BORNES_DESSIN.pointsTrace) }).strict(),
  z.object({ v: z.literal(1), type: z.literal("trace-masque") }).strict(),
  z.object({ v: z.literal(1), type: z.literal("ping") }).strict(),
]);
export type MessageClientDessin = z.infer<typeof MESSAGE_CLIENT_DESSIN>;

export type DroitDessin = "dessine" | "lecture";

export interface ParticipantDessin {
  userId: string;
  nom: string;
  droit: DroitDessin;
  hote: boolean;
  /** Hôte dont le compte est supprimé ou qui n'a plus accès au projet : la session est sans hôte. */
  parti?: true;
  connecte: boolean;
}

export type MessageServeurDessin =
  | { v: 1; type: "bienvenue"; connexionId: string; userId: string; battementMs: number }
  | { v: 1; type: "etat"; sessionId: string; seq: number; participants: ParticipantDessin[] }
  | { v: 1; type: "participants"; participants: ParticipantDessin[] }
  | { v: 1; type: "operation"; seq: number; de: string }
  /** `par` et `le` : close par le propriétaire du projet, l'hôte étant parti. */
  | { v: 1; type: "session-close"; par?: string; le?: string }
  /** (F19, lot 4) Réservations changées : chacun les relit par `GET …/:id`. */
  | { v: 1; type: "reservations" }
  | { v: 1; type: "curseur"; de: string; point: { x: number; y: number; z: number }; inference?: string; saisie?: string; outil?: string }
  | { v: 1; type: "curseur-masque"; de: string }
  | { v: 1; type: "trace"; de: string; genre: "trait" | "volume"; points: { x: number; y: number; z: number }[] }
  | { v: 1; type: "trace-masque"; de: string }
  | { v: 1; type: "pong" }
  | { v: 1; type: "erreur"; code: CodeErreurDessin; message: string };

export type CodeErreurDessin = "message-invalide" | "session-indisponible" | "pas-en-session" | "deja-en-session" | "lecture-seule";

export const MESSAGES_ERREUR_DESSIN: Readonly<Record<CodeErreurDessin, string>> = Object.freeze({
  "message-invalide": "Message refusé : format non reconnu.",
  "session-indisponible": "Cette session de dessin n’est pas disponible.",
  "pas-en-session": "Rejoignez d’abord une session de dessin.",
  "deja-en-session": "Cette connexion est déjà dans une session de dessin.",
  "lecture-seule": "Vous suivez cette session en lecture : le tracé en cours n’est pas partagé.",
});

/** Lecture d'un message brut : taille, JSON, schéma ; jamais d'exception. */
export function lireMessageDessin(brut: string | Buffer): { ok: true; message: MessageClientDessin } | { ok: false; motif: "trop-gros" | "json" | "schema" } {
  const t = typeof brut === "string" ? brut : brut.toString("utf8");
  if (Buffer.byteLength(t, "utf8") > BORNES_TEMPS_REEL.octetsParMessage) return { ok: false, motif: "trop-gros" };
  let v: unknown;
  try { v = JSON.parse(t); } catch { return { ok: false, motif: "json" }; }
  const r = MESSAGE_CLIENT_DESSIN.safeParse(v);
  return r.success ? { ok: true, message: r.data } : { ok: false, motif: "schema" };
}
