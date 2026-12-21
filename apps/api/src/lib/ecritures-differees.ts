/**
 * Écritures lancées après la réponse HTTP et que la requête n'attend pas (journal d'accès Studio). Module sans
 * dépendance : l'application y inscrit chaque écriture différée ; une suite sur base attend leur fin avant de
 * réinitialiser ses tables, sinon une insertion en vol et le TRUNCATE suivant s'interbloquent (40P01).
 */
const enVol = new Set<Promise<unknown>>();

/** Inscrit une écriture différée ; elle sort de la liste à sa fin, réussie ou non. */
export function suivreEcritureDifferee(ecriture: Promise<unknown>): void {
  enVol.add(ecriture);
  void ecriture.then(() => enVol.delete(ecriture), () => enVol.delete(ecriture));
}

/** Attend la fin de toutes les écritures différées déjà lancées (y compris celles lancées pendant l'attente). */
export async function ecrituresDiffereesAuRepos(): Promise<void> {
  while (enVol.size > 0) await Promise.allSettled([...enVol]);
}
