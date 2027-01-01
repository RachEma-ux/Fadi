/**
 * Travail long du serveur, découpé en étapes : au-delà d'un court instant, la main est rendue aux autres demandes avant
 * l'étape suivante. L'appelant garde sa transaction et ses verrous ; une étape en erreur arrête tout, sans résultat.
 *
 * `aTourDeRole` range les écritures d'une même étude : la suivante attend sans occuper de connexion à la base, et pas
 * au-delà de `ATTENTE_MAX_MS`.
 */
import { setImmediate as tourSuivant } from "node:timers/promises";

const INSTANT_MS = 25;

/** `verifier` est appelé chaque fois que la main est rendue ; s'il lève, le travail s'arrête là. */
export async function parEtapes<R>(etapes: Iterator<void, R, void>, instantMs = INSTANT_MS, verifier?: () => void): Promise<R> {
  let debut = performance.now();
  for (;;) {
    const e = etapes.next();
    if (e.done) return e.value;
    if (performance.now() - debut < instantMs) continue;
    await tourSuivant();
    verifier?.();
    debut = performance.now();
  }
}

/** Pour un travail déjà asynchrone : à appeler entre deux morceaux, rend la main quand l'instant est passé. */
export function cadence(instantMs = INSTANT_MS): () => Promise<void> {
  let debut = performance.now();
  return async () => {
    if (performance.now() - debut < instantMs) return;
    await tourSuivant();
    debut = performance.now();
  };
}

/** L'étude est occupée par une autre écriture : la demande est à refaire, rien n'a été écrit. */
export class EtudeOccupee extends Error {}
export const ATTENTE_MAX_MS = 30_000;
/** Le verrou de la base n'a pas été rendu à temps : la demande est à refaire. */
export const verrouOccupe = (err: unknown): boolean => {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.code === "55P03" || e?.cause?.code === "55P03";
};

/** Aucune connexion à la base ne s'est libérée à temps (`connectionTimeoutMillis`) : pg ne donne pas de code, seulement ce texte. */
export const connexionsEpuisees = (err: unknown): boolean => {
  const e = err as { message?: unknown; cause?: { message?: unknown } } | null;
  return [e?.message, e?.cause?.message].includes("timeout exceeded when trying to connect");
};

const enCours = new Map<string, Promise<void>>();

/** Un travail à la fois par clé, dans l'ordre des demandes ; un échec laisse passer le suivant. */
export async function aTourDeRole<R>(cle: string, travail: () => Promise<R>, attenteMs = ATTENTE_MAX_MS): Promise<R> {
  let commence = false, abandonne = false;
  const resultat = (enCours.get(cle) ?? Promise.resolve()).then(() => {
    if (abandonne) throw new EtudeOccupee();
    commence = true;
    return travail();
  });
  const fin = resultat.then(() => undefined, () => undefined);
  enCours.set(cle, fin);
  void fin.then(() => { if (enCours.get(cle) === fin) enCours.delete(cle); });
  let minuterie: NodeJS.Timeout | undefined;
  const tropLong = new Promise<never>((_, refuser) => {
    minuterie = setTimeout(() => {
      if (commence) return;
      abandonne = true;
      refuser(new EtudeOccupee());
    }, attenteMs);
  });
  try {
    return await Promise.race([resultat, tropLong]);
  } finally {
    clearTimeout(minuterie);
  }
}
