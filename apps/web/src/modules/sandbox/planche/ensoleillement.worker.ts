/// <reference lib="webworker" />
/**
 * Travailleur « Ensoleillement » (F17, lot 3, sur le socle 0) : calcule les heures d'ensoleillement hors du fil
 * principal, signale l'avancement point par point et ne rend le résultat qu'à la fin (aucun résultat partiel).
 * Le décalage légal, qui est une fonction côté fil principal, arrive en table « mois-jour → minutes ».
 * Lot 4 (validation n° 105) : le même travailleur calcule aussi les ombres cumulées (`genre: "ombres"`), qui sont le
 * même générateur rapporté aux heures de soleil levé ; pas de second travailleur.
 */
import { calculerEnsoleillement, calculerOmbresCumulees, type DemandeEnsoleillement, type RefusEnsoleillement, type RefusOmbresCumulees, type ResultatEnsoleillement, type ResultatOmbresCumulees } from "@parcours/sandbox-planche-model";

/** Calcul demandé : heures d'ensoleillement (lot 3, défaut) ou ombres cumulées (lot 4). */
export type GenreAnalyseSoleil = "ensoleillement" | "ombres";

export interface DemandeEnsoleillementTravailleur {
  readonly genre?: GenreAnalyseSoleil;
  readonly demande: Omit<DemandeEnsoleillement, "lieu"> & { readonly lieu: (Omit<NonNullable<DemandeEnsoleillement["lieu"]>, "decalage"> & { readonly decalages: Readonly<Record<string, number | null>> | null }) | null };
}

export type IssueTravailleur =
  | { readonly ok: true; readonly resultat: ResultatEnsoleillement }
  | { readonly ok: true; readonly ombres: ResultatOmbresCumulees }
  | { readonly ok: false; readonly refus: RefusEnsoleillement | RefusOmbresCumulees; readonly total?: number };

export type ReponseEnsoleillementTravailleur =
  | { readonly genre: "avancement"; readonly faits: number; readonly total: number }
  | { readonly genre: "fini"; readonly ms: number; readonly issue: IssueTravailleur };

/** Avancement envoyé au plus toutes les 100 ms. */
const INTERVALLE_AVANCEMENT_MS = 100;

self.onmessage = (e: MessageEvent<DemandeEnsoleillementTravailleur>) => {
  const t0 = performance.now();
  const { lieu, ...reste } = e.data.demande;
  const table = lieu?.decalages ?? null;
  const demande: DemandeEnsoleillement = {
    ...reste,
    lieu: lieu ? { annee: lieu.annee, latitude: lieu.latitude, longitude: lieu.longitude ?? null, nord: lieu.nord ?? 0, decalage: table ? (m, j) => table[`${m}-${j}`] ?? null : null } : null,
  };
  const poste = (r: ReponseEnsoleillementTravailleur) => (self as unknown as Worker).postMessage(r);
  const ombres = e.data.genre === "ombres";
  const gen = ombres ? calculerOmbresCumulees(demande) : calculerEnsoleillement(demande);
  let dernier = 0;
  for (;;) {
    const pas = gen.next();
    if (pas.done) {
      const v = pas.value;
      const issue: IssueTravailleur = !v.ok ? v : ombres ? { ok: true, ombres: v.resultat as ResultatOmbresCumulees } : { ok: true, resultat: v.resultat as ResultatEnsoleillement };
      poste({ genre: "fini", ms: Math.round(performance.now() - t0), issue });
      return;
    }
    const t = performance.now();
    if (t - dernier >= INTERVALLE_AVANCEMENT_MS) {
      dernier = t;
      poste({ genre: "avancement", faits: pas.value.faits, total: pas.value.total });
    }
  }
};
