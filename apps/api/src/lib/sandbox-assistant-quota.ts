/**
 * Quota par compte des générations de l'assistant intégré (F23.6-Q, P2-2 de la revue de #877) : chaque appel du
 * service externe coûte ; le nombre d'appels d'un compte est borné sur une fenêtre glissante.
 *
 * - Limite : variables d'environnement `ASSISTANT_QUOTA_GENERATIONS` (générations admises par fenêtre, entier positif)
 *   et `ASSISTANT_QUOTA_FENETRE_MINUTES` (durée de la fenêtre glissante, entier de 1 à 44 640, soit 31 jours). Aucune
 *   valeur par défaut : si l'une manque ou est invalide, le quota n'est pas configuré et l'assistant reste fermé
 *   (`assistant_quota_non_configure`). Le réglage d'administration de l'assistant (0067) n'a pas de champ quota.
 * - Comptage en base, sans table propre : chaque génération qui part vers le service écrit l'entrée d'audit
 *   `account.assistant.generation` (acteur = le compte, cible = le projet) ; le quota compte ces entrées du compte sur
 *   la fenêtre (index `audit_log_actor_idx`). Un refus écrit `account.assistant.quota_exceeded`.
 * - Réservation atomique : verrou consultatif de transaction par compte, comptage, puis écriture de l'entrée, dans la
 *   même transaction ; deux demandes simultanées du même compte ne dépassent jamais la limite.
 * - Une génération réservée compte même si le service échoue ensuite (le coût a pu être engagé) ; une demande refusée
 *   avant l'appel (aperçu périmé, droits, réglages) ne compte pas.
 */
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { audit } from "./audit.js";
import type { Tx } from "./sandbox-assistant-stockage.js";

export const ACTION_GENERATION = "account.assistant.generation" as const;
export const ACTION_QUOTA_ATTEINT = "account.assistant.quota_exceeded" as const;
const FENETRE_MAX_MINUTES = 44_640;
/** Borne d'un entier PostgreSQL : le quota sert de décalage dans la requête du comptage. */
const GENERATIONS_MAX = 2_147_483_647;

export interface QuotaAssistant {
  /** Générations admises par compte sur la fenêtre. */
  readonly max: number;
  readonly fenetreMinutes: number;
}

export interface DepassementAssistant {
  readonly limite: number;
  readonly fenetreMinutes: number;
  /** Secondes avant qu'une génération se libère dans la fenêtre (au moins 1). */
  readonly reessayerDansS: number;
}

export interface ContexteGeneration {
  readonly compte: string;
  readonly projet: string;
  readonly planche: string;
  /** Service appelé, connu seulement au moment de la réservation. */
  readonly service: string | null;
  readonly ip: string | null;
}

/** Contrôle et réservation, injectables (les tests de route passent une doublure). */
export interface QuotaDeps {
  readonly regle: () => QuotaAssistant | null;
  /**
   * `reserver` faux : contrôle sans rien consommer, dont le refus se note une fois par fenêtre et par compte ; vrai : réserve une génération si la limite le permet. `tx` : la
   * transaction déjà ouverte par l'appelant ; sans elle, une transaction courte est ouverte.
   */
  readonly controler: (c: ContexteGeneration, regle: QuotaAssistant, reserver: boolean, tx?: Tx) => Promise<DepassementAssistant | null>;
}

const entier = (v: string | undefined, max: number): number | null => {
  if (v === undefined || !/^\d+$/.test(v.trim())) return null;
  const n = Number(v.trim());
  return Number.isSafeInteger(n) && n > 0 && n <= max ? n : null;
};

/** Règle lue de l'environnement, ou null (quota non configuré : assistant fermé). */
export function lireQuotaAssistant(env: Record<string, string | undefined> = process.env): QuotaAssistant | null {
  const max = entier(env["ASSISTANT_QUOTA_GENERATIONS"], GENERATIONS_MAX);
  const fenetreMinutes = entier(env["ASSISTANT_QUOTA_FENETRE_MINUTES"], FENETRE_MAX_MINUTES);
  return max !== null && fenetreMinutes !== null ? { max, fenetreMinutes } : null;
}

/**
 * Dépassement que provoquerait une génération de plus, ou null. La `max`-ième génération la plus récente de la fenêtre
 * est celle qui doit en sortir pour libérer une place : son ancienneté donne le délai.
 */
async function depassement(tx: Tx, compte: string, regle: QuotaAssistant): Promise<DepassementAssistant | null> {
  const r = await tx.execute<{ reste: string }>(sql`
    SELECT EXTRACT(EPOCH FROM (created_at + make_interval(mins => ${regle.fenetreMinutes}::int) - clock_timestamp()))::text AS reste
      FROM admin.audit_log
     WHERE actor_id = ${compte} AND action = ${ACTION_GENERATION}
       AND created_at > clock_timestamp() - make_interval(mins => ${regle.fenetreMinutes}::int)
     ORDER BY created_at DESC, id DESC OFFSET ${regle.max - 1}::int LIMIT 1`);
  const ligne = r.rows[0];
  if (!ligne) return null;
  return { limite: regle.max, fenetreMinutes: regle.fenetreMinutes, reessayerDansS: Math.max(1, Math.ceil(Number(ligne.reste))) };
}

export async function controlerQuotaAssistant(c: ContexteGeneration, regle: QuotaAssistant, reserver: boolean, ouverte?: Tx): Promise<DepassementAssistant | null> {
  const dans = async (tx: Tx): Promise<DepassementAssistant | null> => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`assistant-quota:${c.compte}`}))`);
    const d = await depassement(tx, c.compte, regle);
    const metadata = { planche: c.planche, ...(c.service ? { service: c.service } : {}), limite: regle.max, fenetreMinutes: regle.fenetreMinutes };
    if (d && !reserver) {
      // Le contexte de la demande n'est pas encore vérifié ici : le refus ne porte que sur le compte.
      const deja = await tx.execute(sql`
        SELECT 1 FROM admin.audit_log WHERE actor_id = ${c.compte} AND action = ${ACTION_QUOTA_ATTEINT}
           AND created_at > clock_timestamp() - make_interval(mins => ${regle.fenetreMinutes}::int) LIMIT 1`);
      if (!deja.rows.length) await audit(tx, { actorId: c.compte, action: ACTION_QUOTA_ATTEINT, metadata: { limite: regle.max, fenetreMinutes: regle.fenetreMinutes }, ip: c.ip });
      return d;
    }
    if (d) {
      await audit(tx, { actorId: c.compte, action: ACTION_QUOTA_ATTEINT, target: { type: "project", id: c.projet }, metadata, ip: c.ip });
      return d;
    }
    if (reserver) await audit(tx, { actorId: c.compte, action: ACTION_GENERATION, target: { type: "project", id: c.projet }, metadata, ip: c.ip });
    return null;
  };
  return ouverte ? dans(ouverte) : db.transaction(dans);
}

export const quotaAssistant: QuotaDeps = { regle: () => lireQuotaAssistant(), controler: controlerQuotaAssistant };

/** Corps du refus 429 (français source, comme les autres refus). */
export function corpsQuotaAssistant(d: DepassementAssistant): Record<string, unknown> {
  return {
    error: "quota_exceeded", limite: d.limite, fenetreMinutes: d.fenetreMinutes, retryAfterSeconds: d.reessayerDansS,
    message: `Quota de l'assistant atteint : ${d.limite} générations par ${d.fenetreMinutes} minutes pour ce compte. Rien n'a été envoyé ; réessayez plus tard.`,
  };
}
