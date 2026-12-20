/**
 * File d'envoi des courriels (D-1) : les routes déposent un message et n'attendent jamais le SMTP. Garde-fous : quota
 * glissant sur 24 h (`MAIL_DAILY_LIMIT`, sous le quota du fournisseur) et 5 courriels par heure et par destinataire
 * (contre le spam de « mot de passe oublié »). Au-delà, rien n'est envoyé, l'événement est journalisé et l'appelant
 * reçoit `queued: false` : l'interface affiche alors le lien à copier (repli déclaré, jamais un échec silencieux). Même
 * repli, sans journal d'audit, pour un destinataire de domaine réservé en SMTP (`reserved_domain`, UM-28).
 * Un travailleur dans le processus API envoie la file : 3 tentatives (comptées à la prise, interruptions comprises),
 * attente croissante, puis la charge (qui peut porter un lien à jeton) est effacée.
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { mailOutbox } from "../../db/schema.js";
import { audit } from "../audit.js";
import { newId } from "../ids.js";
import { capturerPourRecette } from "./capture.js";
import { mailRuntime, type MailLocale, type MailTemplate } from "./index.js";

import { isReservedDomain, quotaDecision, retryDelayMs, MAX_ATTEMPTS, type EnqueueResult } from "./quota.js";
export { isReservedDomain, quotaDecision, retryDelayMs, MAX_ATTEMPTS, type EnqueueResult };

type Executor = Pick<typeof db, "insert" | "select">;

export async function enqueueMail(
  message: { to: string; template: MailTemplate; data: Record<string, string | undefined>; locale?: MailLocale },
  executor: Executor = db,
): Promise<EnqueueResult> {
  const { config, mailer } = mailRuntime();
  const now = Date.now();
  const counted = inArray(mailOutbox.status, ["pending", "sent"]);
  const [day] = await executor.select({ n: sql<number>`count(*)::int` }).from(mailOutbox)
    .where(and(counted, gte(mailOutbox.createdAt, new Date(now - 24 * 3_600_000))));
  const [hour] = await executor.select({ n: sql<number>`count(*)::int` }).from(mailOutbox)
    .where(and(counted, eq(mailOutbox.toAddress, message.to), gte(mailOutbox.createdAt, new Date(now - 3_600_000))));
  const refusal = quotaDecision({ transport: mailer.transport, last24h: day?.n ?? 0, recipientLastHour: hour?.n ?? 0, dailyLimit: config.dailyLimit, perRecipientHourly: config.perRecipientHourly, to: message.to, allowReserved: config.allowReservedDomains });
  const id = newId("mail");
  await executor.insert(mailOutbox).values({
    id, toAddress: message.to, template: message.template, locale: message.locale ?? "fr",
    payload: refusal ? {} : (message.data as Record<string, unknown>),
    status: refusal ? "skipped" : "pending",
    lastError: refusal,
  });
  if (config.captureRecette && (refusal === "disabled" || refusal === "reserved_domain") && isReservedDomain(message.to)) {
    capturerPourRecette(config.captureRecette, message);
  }
  // « disabled » et « reserved_domain » sont des non-envois déclarés par la configuration, pas des dépassements.
  if (refusal === "daily_quota" || refusal === "recipient_limit") {
    await audit(executor, { actorId: null, action: "mail.quota_exceeded", target: { type: "mail", id }, metadata: { reason: refusal, template: message.template } });
  }
  return { queued: !refusal, reason: refusal };
}

/** Durée du bail d'un message réclamé : au-delà (processus arrêté pendant l'envoi), il redevient éligible. */
export const BAIL_ENVOI_MS = 5 * 60_000;

type LigneFile = typeof mailOutbox.$inferSelect;

/** Opérations sur la file, séparées pour tester l'enchaînement sans base. */
export interface OperationsFile {
  /**
   * Transaction courte : choisit un message échu (`SKIP LOCKED`), le réserve en repoussant son échéance (bail), lui
   * donne un jeton et compte la tentative (lot B5-b) ; la ligne rendue porte ce jeton et le compte à jour.
   */
  reclamer(): Promise<LigneFile | null>;
  envoyer(row: LigneFile): Promise<void>;
  marquerEnvoye(row: LigneFile): Promise<void>;
  marquerEchec(row: LigneFile, err: unknown): Promise<void>;
}

/**
 * BD-4.7 (chantier base-donnees, constat Q10) : l'envoi SMTP ne tient plus de transaction ni de verrou de ligne. Avant,
 * chaque message gardait une connexion du pool « idle in transaction » pendant toute la latence du serveur de courriel.
 * Désormais : réclamation en transaction courte (bail de 5 minutes), envoi hors transaction, puis enregistrement du
 * résultat. Un arrêt pendant l'envoi laisse le message réessayé à la fin du bail ; depuis le lot B5-b, cette prise
 * compte parmi les `MAX_ATTEMPTS` tentatives (le message n'est plus repris sans fin) et l'issue n'est écrite que par le
 * détenteur du jeton.
 */
export async function traiterFile(ops: OperationsFile, limit = 100): Promise<number> {
  let handled = 0;
  for (let i = 0; i < limit; i++) {
    const row = await ops.reclamer();
    if (!row) break;
    try {
      await ops.envoyer(row);
    } catch (err) {
      await ops.marquerEchec(row, err);
      handled++;
      continue;
    }
    await ops.marquerEnvoye(row);
    handled++;
  }
  return handled;
}

/** Motif écrit pour un message abandonné après des prises interrompues sans issue (lot B5-b). */
export const MOTIF_INTERROMPU = "interrompu";

/**
 * Décision pure à la prise (lot B5-b) : les tentatives sont comptées **à la prise**. Un message déjà pris
 * `MAX_ATTEMPTS` fois sans issue (processus arrêté pendant l'envoi, à chaque fois) est abandonné au lieu d'être repris
 * sans fin ; sinon il est pris pour une tentative de plus.
 */
export const decisionPrise = (attempts: number): "abandonner" | "prendre" => (attempts >= MAX_ATTEMPTS ? "abandonner" : "prendre");

/**
 * Opérations de la file sur la base (lot B5-b, modèle des exports du terrain, migration 0040) : la prise pose un bail et
 * un **jeton** et compte la tentative ; l'issue (envoyé, échec) n'est écrite que par l'instance qui détient encore ce
 * jeton — une instance lente revenue après la fin de son bail, quand le message a été repris ailleurs, n'écrit plus
 * rien. L'envoi reste « au moins une fois » : un arrêt entre la remise SMTP et l'écriture de l'issue fait renvoyer le
 * message à la fin du bail (aucune idempotence possible côté SMTP).
 */
export function operationsFileBase(mailer: Pick<ReturnType<typeof mailRuntime>["mailer"], "send">): OperationsFile {
  const libre = (row: LigneFile) => and(eq(mailOutbox.id, row.id), eq(mailOutbox.status, "pending"), row.bailJeton === null ? isNull(mailOutbox.bailJeton) : eq(mailOutbox.bailJeton, row.bailJeton));
  return {
    reclamer: () => db.transaction(async (tx) => {
      for (;;) {
        const rows = await tx.select().from(mailOutbox)
          .where(and(eq(mailOutbox.status, "pending"), lte(mailOutbox.nextAttemptAt, new Date())))
          .orderBy(asc(mailOutbox.nextAttemptAt)).limit(1).for("update", { skipLocked: true });
        const row = rows[0];
        if (!row) return null;
        if (decisionPrise(row.attempts) === "abandonner") {
          // Charge effacée comme après un dernier échec : jamais de lien à jeton au-delà de l'abandon.
          await tx.update(mailOutbox).set({
            status: "failed", payload: {}, bailJeton: null,
            lastError: `${MOTIF_INTERROMPU} : ${row.attempts} prises sans issue (processus arrêté pendant l'envoi).`,
          }).where(eq(mailOutbox.id, row.id));
          continue;
        }
        const pris = { ...row, attempts: row.attempts + 1, bailJeton: randomUUID() };
        await tx.update(mailOutbox).set({ attempts: pris.attempts, bailJeton: pris.bailJeton, nextAttemptAt: new Date(Date.now() + BAIL_ENVOI_MS) }).where(eq(mailOutbox.id, row.id));
        return pris;
      }
    }),
    envoyer: (row) => mailer.send({ to: row.toAddress, template: row.template as MailTemplate, data: row.payload as Record<string, string>, locale: row.locale }),
    marquerEnvoye: async (row) => {
      await db.update(mailOutbox).set({ status: "sent", sentAt: new Date(), payload: {}, lastError: null, bailJeton: null }).where(libre(row));
    },
    marquerEchec: async (row, err) => {
      // Tentative déjà comptée à la prise.
      const last = row.attempts >= MAX_ATTEMPTS;
      // Message d'erreur borné, sans la charge : jamais de lien à jeton dans la base au-delà de l'abandon.
      await db.update(mailOutbox).set({
        lastError: String((err as Error)?.message ?? err).slice(0, 300), bailJeton: null,
        status: last ? "failed" : "pending", payload: last ? {} : row.payload,
        nextAttemptAt: new Date(Date.now() + retryDelayMs(row.attempts)),
      }).where(libre(row));
    },
  };
}

/** Traite les messages échus ; renvoie le nombre traité. `SKIP LOCKED` + bail + jeton : deux processus ne s'en disputent pas un. */
export async function processMailOutbox(limit = 100): Promise<number> {
  return traiterFile(operationsFileBase(mailRuntime().mailer), limit);
}
