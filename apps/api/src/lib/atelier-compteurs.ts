/**
 * Compteurs de l'Atelier dans les journaux du serveur (cahier des charges §8, « Observabilité » ; ATE-098) : commandes
 * validées, conflits et événements en attente. Une ligne JSON `atelier_compteurs` au plus toutes les cinq minutes :
 * - `lots`, `commandes` : lots validés dont l'événement a été traité depuis la ligne précédente, et leurs commandes. Un lot
 *   rejoué (même `requestId`) ne compte pas deux fois ; un lot annulé avec sa transaction ne compte pas ;
 * - `conflits` : écritures de l'Atelier refusées par un 409, par motif ; `verrous` : refusées par la réservation d'un
 *   autre compte (423) ;
 * - `enAttente` : événements de la boîte de sortie pas encore traités, tous projets confondus ; `enEchec` : ceux qui ont
 *   déjà échoué au moins une fois ; `plusAncienS` : âge du plus ancien, en secondes.
 * Aucun projet, compte ni contenu dans la ligne. Les trois premiers comptes sont ceux du processus, la file est lue en base.
 * Une période sans activité ni changement de la file n'écrit rien ; une file qui reste en attente est rappelée chaque heure.
 * `ATELIER_COMPTEURS=0` coupe la ligne.
 */
import type { NextFunction, Request, Response } from "express";
import type { Pool } from "pg";

export const PERIODE_COMPTEURS_MS = 300_000;
export const RAPPEL_FILE_MS = 3_600_000;

export interface FileEvenements { readonly enAttente: number; readonly enEchec: number; readonly plusAncienS: number | null }

export class CompteursAtelier {
  private lots = 0;
  private commandes = 0;
  private verrous = 0;
  private conflits = new Map<string, number>();
  private derniereFile = 0;
  private derniereLigne = 0;

  lotTraite(commandes: number): void { this.lots++; this.commandes += commandes; }

  refus(statut: number, corps: unknown): void {
    if (statut === 423) { this.verrous++; return; }
    if (statut !== 409) return;
    const c = (corps ?? {}) as { motif?: unknown; erreur?: unknown };
    // Un motif est un code court du serveur ; tout autre texte (chemin, phrase) reste hors du journal.
    const motif = [c.motif, c.erreur].find((m): m is string => typeof m === "string" && /^[a-z_-]{1,40}$/.test(m)) ?? "autre";
    this.conflits.set(motif, (this.conflits.get(motif) ?? 0) + 1);
  }

  /**
   * Ligne de la période, puis remise à zéro ; `null` s'il n'y a rien à dire. `file` vaut `null` si la base n'a pas répondu :
   * la file est alors notée non lue, jamais zéro.
   */
  relever(file: FileEvenements | null, maintenant: number): Record<string, unknown> | null {
    const total = [...this.conflits.values()].reduce((a, b) => a + b, 0);
    const actif = this.lots + total + this.verrous > 0;
    const changee = file !== null && file.enAttente !== this.derniereFile;
    const rappel = (file?.enAttente ?? this.derniereFile) > 0 && maintenant - this.derniereLigne >= RAPPEL_FILE_MS;
    if (!actif && !changee && !rappel) return null;
    const ligne = {
      level: file?.enEchec ? "warn" : "info", message: "atelier_compteurs",
      lots: this.lots, commandes: this.commandes,
      conflits: total, conflitsParMotif: Object.fromEntries([...this.conflits].sort(([a], [b]) => (a < b ? -1 : 1))), verrous: this.verrous,
      ...(file ?? { enAttente: null, enEchec: null, plusAncienS: null }),
    };
    this.lots = this.commandes = this.verrous = 0;
    this.conflits.clear();
    if (file) this.derniereFile = file.enAttente;
    this.derniereLigne = maintenant;
    return ligne;
  }
}

export const compteursAtelier = new CompteursAtelier();

/** Compte les écritures refusées (409, 423) des routes de l'Atelier, sans rien changer à la réponse. */
export const compterRefusAtelier = (compteurs: CompteursAtelier = compteursAtelier) => (req: Request, res: Response, next: NextFunction): void => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    const json = res.json.bind(res);
    res.json = (corps: unknown) => { compteurs.refus(res.statusCode, corps); return json(corps); };
  }
  next();
};

/** File de la boîte de sortie ; l'index partiel des lignes à traiter (BD-3.4) la rend courte à lire. */
export async function lireFileEvenements(pool: Pick<Pool, "query">): Promise<FileEvenements> {
  const { rows } = await pool.query(
    `SELECT count(*)::int AS en_attente, (count(*) FILTER (WHERE attempts > 0))::int AS en_echec,
            floor(extract(epoch FROM now() - min(created_at)))::int AS plus_ancien_s
     FROM atelier_outbox WHERE processed_at IS NULL`);
  const r = rows[0] as { en_attente: number; en_echec: number; plus_ancien_s: number | null };
  return { enAttente: r.en_attente, enEchec: r.en_echec, plusAncienS: r.plus_ancien_s };
}

/** Démarre la ligne périodique ; renvoie l'arrêt. */
export function demarrerCompteursAtelier(pool: Pick<Pool, "query">, log: (ligne: string) => void = (l) => console.log(l), compteurs: CompteursAtelier = compteursAtelier, periodeMs = PERIODE_COMPTEURS_MS): () => void {
  let occupe = false;
  const tour = async () => {
    if (occupe) return;
    occupe = true;
    try {
      const file = await lireFileEvenements(pool).catch(() => null);
      const ligne = compteurs.relever(file, Date.now());
      if (ligne) log(JSON.stringify(ligne));
    } finally { occupe = false; }
  };
  const t = setInterval(() => void tour(), periodeMs);
  t.unref();
  return () => clearInterval(t);
}
