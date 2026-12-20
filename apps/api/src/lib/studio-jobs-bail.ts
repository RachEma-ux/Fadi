/**
 * Compute Engine, lot B5-b (fiche `docs/workstreams/moteur-3d/ce-05/B5B-FILES-STUDIO-COURRIELS.md`) : exécution d'un job
 * Studio sous bail, sur le modèle des exports du terrain (lot B5, migration 0040) et de la file des courriels (C22).
 *
 * 1. **Prise** en transaction courte : le job est inscrit `en-calcul` avec un bail (`bail_expire_le`) et un jeton
 *    (`bail_jeton`) ; une demande déjà connue (même `requestId`, même contenu, même auteur) rend le job existant.
 * 2. **Calcul** hors transaction (recalcul exact compris) : aucune connexion ni verrou n'est tenu pendant le noyau.
 * 3. **Issue** écrite par le seul détenteur du jeton ; si le bail a été perdu entre-temps (job déclaré interrompu par la
 *    reprise), l'issue est refusée et le job est relu tel que la base le tient.
 *
 * Plafond de prises d'un essai : **une**. Un essai dont le bail échoit sans issue (processus arrêté pendant le calcul)
 * passe en `echec` avec le motif `interrompu`, sans relance (décision du coordinateur, 20.12.2026) : personne n'attend
 * plus sa réponse, et le rejeu du même `requestId` rend ce même échec (idempotence).
 *
 * Module pur (aucune base) : les opérations sont injectées, l'enchaînement se teste sans PostgreSQL.
 */

/** Durée du bail d'un job Studio, renouvelé pendant le calcul : même durée que le bail d'envoi des courriels (C22). */
export const BAIL_JOB_STUDIO_MS = 5 * 60_000;
/** Plafond de prises d'un essai : un essai interrompu n'est jamais relancé. */
export const PRISES_MAX_ESSAI = 1;
/** Motif écrit dans le résultat d'un job interrompu (bail échu sans issue). */
export const MOTIF_INTERROMPU = "interrompu";

export type IssueJob = { status: "termine" | "echec"; result: unknown };

/** Prise d'un job : nouveau (à calculer, avec son jeton) ou déjà connu (rendu tel quel, rien n'est recalculé). */
export type PriseJob<T, J> = { nouveau: true; id: string; jeton: string; travail: T } | { nouveau: false; job: J };

export interface OperationsJobSousBail<T, J> {
  /** Transaction courte : droits, idempotence, inscription `en-calcul` avec bail et jeton. */
  prendre(): Promise<PriseJob<T, J>>;
  /** Calcul hors transaction. Une erreur attendue rend une issue `echec` ; une erreur inattendue est levée. */
  calculer(travail: T): Promise<IssueJob>;
  /** Écrit l'issue si le jeton tient encore le bail ; `null` si le bail a été perdu (rien n'est écrit). */
  finaliser(id: string, jeton: string, issue: IssueJob): Promise<J | null>;
  /** Relit le job (bail perdu : la base fait foi). */
  relire(id: string): Promise<J>;
  /** Prolonge le bail tant que le calcul dure ; une erreur est ignorée (le bail échoit alors seul). */
  renouveler?(id: string, jeton: string): Promise<void>;
  /** Période de renouvellement ; défaut : un tiers du bail. */
  periodeRenouvellementMs?: number;
}

/** Motif fixe d'une erreur inattendue du calcul ; le message brut de l'exception reste dans le journal du serveur. */
export const MOTIF_ERREUR_INTERNE = "erreur_interne";

/**
 * Résultat d'un calcul interrompu par une erreur inattendue : motif **fixe**, aucun texte de l'exception (qui peut porter
 * des détails internes) n'est écrit dans le job — l'appelant le consigne dans le journal du serveur (revue de B5-b).
 */
export const issueErreurInterne = (schema: string, base: string | null): IssueJob => ({
  status: "echec",
  result: { schema, baseRevisionId: base, erreur: { error: MOTIF_ERREUR_INTERNE, message: "Erreur interne du calcul : le détail est consigné dans le journal du serveur." } },
});

/**
 * Enchaîne prise, calcul et issue. Une erreur inattendue du calcul est inscrite comme `echec` (motif fixe
 * `erreur_interne`, le détail allant au journal par `issueSurErreur`) par le détenteur du bail, puis relevée : la réponse HTTP reste une erreur 500 comme avant, mais le job ne reste pas
 * `en-calcul`.
 */
export async function executerJobSousBail<T, J>(ops: OperationsJobSousBail<T, J>, issueSurErreur: (err: unknown, id: string) => IssueJob): Promise<J> {
  const prise = await ops.prendre();
  if (!prise.nouveau) return prise.job;
  const { id, jeton } = prise;
  const minuterie = ops.renouveler
    ? setInterval(() => { void ops.renouveler!(id, jeton).catch(() => undefined); }, Math.max(1000, ops.periodeRenouvellementMs ?? Math.floor(BAIL_JOB_STUDIO_MS / 3)))
    : null;
  minuterie?.unref?.();
  let issue: IssueJob;
  try {
    issue = await ops.calculer(prise.travail);
  } catch (err) {
    if (minuterie) clearInterval(minuterie);
    await ops.finaliser(id, jeton, issueSurErreur(err, id)).catch(() => null);
    throw err;
  }
  if (minuterie) clearInterval(minuterie);
  return (await ops.finaliser(id, jeton, issue)) ?? (await ops.relire(id));
}

/** Violation d'unicité PostgreSQL (23505), éventuellement enveloppée par le pilote (`cause`). */
export const estViolationUnicite = (e: unknown): boolean => {
  for (let x: unknown = e, n = 0; x && typeof x === "object" && n < 4; x = (x as { cause?: unknown }).cause, n += 1) {
    if ((x as { code?: unknown }).code === "23505") return true;
  }
  return false;
};

/**
 * Prise relancée **une fois** quand l'index unique du rejeu (`studio_jobs_variante_requete_uq`, migration 0105) refuse
 * l'insertion : une écriture concurrente du même `requestId` a gagné ; la seconde prise trouve ce job et applique la règle
 * de rejeu (rendre ou refuser). Toute autre erreur, et une seconde violation, remontent telles quelles.
 */
export async function prendreAvecRejeu<P>(prendre: () => Promise<P>): Promise<P> {
  try {
    return await prendre();
  } catch (e) {
    if (!estViolationUnicite(e)) throw e;
    return prendre();
  }
}

/** Décision d'idempotence d'une demande déjà connue (même `requestId` sur la même variante). */
export function decisionRejeu(existant: { payloadHash: string | null; createdBy: string }, demande: { payloadHash: string; actorId: string }): "rejouer" | "conflit" {
  return existant.payloadHash === demande.payloadHash && existant.createdBy === demande.actorId ? "rejouer" : "conflit";
}

/** Résultat écrit pour un job dont le bail a échu sans issue. */
export const resultatInterrompu = (baseRevisionId: string | null) => ({
  schema: "studio-essai/1",
  baseRevisionId,
  erreur: { error: MOTIF_INTERROMPU, message: "Calcul interrompu (serveur arrêté pendant le calcul) : relancez l'essai." },
});
