/**
 * Travail long du serveur, découpé en étapes : au-delà d'un court instant, la main est rendue aux autres demandes avant
 * l'étape suivante. L'appelant garde sa transaction et ses verrous ; une étape en erreur arrête tout, sans résultat.
 *
 * `aTourDeRole` range les écritures d'une même étude : la suivante attend sans occuper de connexion à la base.
 */
import { setImmediate as tourSuivant } from "node:timers/promises";

const INSTANT_MS = 25;

export async function parEtapes<R>(etapes: Iterator<void, R, void>, instantMs = INSTANT_MS): Promise<R> {
  let debut = performance.now();
  for (;;) {
    const e = etapes.next();
    if (e.done) return e.value;
    if (performance.now() - debut < instantMs) continue;
    await tourSuivant();
    debut = performance.now();
  }
}

const enCours = new Map<string, Promise<void>>();

/** Un travail à la fois par clé, dans l'ordre des demandes ; un échec laisse passer le suivant. */
export async function aTourDeRole<R>(cle: string, travail: () => Promise<R>): Promise<R> {
  const resultat = (enCours.get(cle) ?? Promise.resolve()).then(travail);
  const fin = resultat.then(() => undefined, () => undefined);
  enCours.set(cle, fin);
  try {
    return await resultat;
  } finally {
    if (enCours.get(cle) === fin) enCours.delete(cle);
  }
}
