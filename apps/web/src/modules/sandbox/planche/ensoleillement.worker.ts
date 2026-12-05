/// <reference lib="webworker" />
/**
 * Travailleur « Ensoleillement » (F17, lot 3, sur le socle 0) : calcule les heures d'ensoleillement hors du fil
 * principal, signale l'avancement point par point et ne rend le résultat qu'à la fin (aucun résultat partiel).
 * Le décalage légal, qui est une fonction côté fil principal, arrive en table « mois-jour → minutes ».
 * F17, lot 6 : le même travailleur calcule l'irradiation (`genre: "irradiation"`), même contrat d'avancement et de fin.
 */
import { calculerEnsoleillement, calculerIrradiation, type DemandeEnsoleillement, type DemandeIrradiation, type IssueIrradiation, type RefusEnsoleillement, type ResultatEnsoleillement } from "@parcours/sandbox-planche-model";

export interface DemandeEnsoleillementTravailleur {
  readonly genre?: undefined;
  readonly demande: Omit<DemandeEnsoleillement, "lieu"> & { readonly lieu: (Omit<NonNullable<DemandeEnsoleillement["lieu"]>, "decalage"> & { readonly decalages: Readonly<Record<string, number | null>> | null }) | null };
}

/** (Lot 6) Demande d'irradiation : l'Emplacement sans fonction de décalage (le fichier EPW est en heure normale). */
export interface DemandeIrradiationTravailleur {
  readonly genre: "irradiation";
  readonly demande: Omit<DemandeIrradiation, "lieu"> & { readonly lieu: Omit<NonNullable<DemandeIrradiation["lieu"]>, "decalage"> | null };
}

export type ReponseEnsoleillementTravailleur =
  | { readonly genre: "avancement"; readonly faits: number; readonly total: number }
  | { readonly genre: "fini"; readonly ms: number; readonly issue: { readonly ok: true; readonly resultat: ResultatEnsoleillement } | { readonly ok: false; readonly refus: RefusEnsoleillement; readonly total?: number } };

export type ReponseIrradiationTravailleur =
  | { readonly genre: "avancement"; readonly faits: number; readonly total: number }
  | { readonly genre: "fini"; readonly ms: number; readonly issue: IssueIrradiation };

/** Avancement envoyé au plus toutes les 100 ms. */
const INTERVALLE_AVANCEMENT_MS = 100;

/** Déroule un calcul découpé : avancement espacé, puis l'issue entière. */
function derouler<T>(gen: Generator<{ readonly faits: number; readonly total: number }, T, void>, t0: number, poste: (r: { genre: "avancement"; faits: number; total: number } | { genre: "fini"; ms: number; issue: T }) => void): void {
  let dernier = 0;
  for (;;) {
    const pas = gen.next();
    if (pas.done) {
      poste({ genre: "fini", ms: Math.round(performance.now() - t0), issue: pas.value });
      return;
    }
    const t = performance.now();
    if (t - dernier >= INTERVALLE_AVANCEMENT_MS) {
      dernier = t;
      poste({ genre: "avancement", faits: pas.value.faits, total: pas.value.total });
    }
  }
}

self.onmessage = (e: MessageEvent<DemandeEnsoleillementTravailleur | DemandeIrradiationTravailleur>) => {
  const t0 = performance.now();
  const poste = (r: unknown) => (self as unknown as Worker).postMessage(r);
  if (e.data.genre === "irradiation") {
    derouler(calculerIrradiation(e.data.demande), t0, poste);
    return;
  }
  const { lieu, ...reste } = e.data.demande;
  const table = lieu?.decalages ?? null;
  const demande: DemandeEnsoleillement = {
    ...reste,
    lieu: lieu ? { annee: lieu.annee, latitude: lieu.latitude, longitude: lieu.longitude ?? null, nord: lieu.nord ?? 0, decalage: table ? (m, j) => table[`${m}-${j}`] ?? null : null } : null,
  };
  derouler(calculerEnsoleillement(demande), t0, poste);
};
