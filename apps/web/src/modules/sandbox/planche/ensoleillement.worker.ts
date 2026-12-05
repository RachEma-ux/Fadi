/// <reference lib="webworker" />
/**
 * Travailleur « Ensoleillement » (F17, lot 3, sur le socle 0) : calcule les heures d'ensoleillement hors du fil
 * principal, signale l'avancement point par point et ne rend le résultat qu'à la fin (aucun résultat partiel).
 * Le décalage légal, qui est une fonction côté fil principal, arrive en table « mois-jour → minutes ».
 * Lot 5 : le même travailleur fait tourner l'ombre ajoutée sur les voisins (`genre: "voisins"`), qui reprend le moteur
 * du lot 3 deux fois par période (avant, après) ; aucun second travailleur.
 */
import { calculerEnsoleillement, calculerOmbreVoisins, type DemandeEnsoleillement, type DemandeOmbreVoisins, type IssueOmbreVoisins, type LieuAnalyse, type RefusEnsoleillement, type ResultatEnsoleillement } from "@parcours/sandbox-planche-model";

type IssueHeures = { readonly ok: true; readonly resultat: ResultatEnsoleillement } | { readonly ok: false; readonly refus: RefusEnsoleillement; readonly total?: number };

/** Lieu transmis : la fonction du décalage légal devient une table « mois-jour → minutes ». */
export type LieuTransmis = (Omit<LieuAnalyse, "decalage"> & { readonly decalages: Readonly<Record<string, number | null>> | null }) | null;

export type DemandeEnsoleillementTravailleur =
  | { readonly genre?: "heures"; readonly demande: Omit<DemandeEnsoleillement, "lieu"> & { readonly lieu: LieuTransmis } }
  | { readonly genre: "voisins"; readonly demande: Omit<DemandeOmbreVoisins, "lieu"> & { readonly lieu: LieuTransmis } };

export type ReponseEnsoleillementTravailleur =
  | { readonly genre: "avancement"; readonly faits: number; readonly total: number }
  | { readonly genre: "fini"; readonly ms: number; readonly issue: IssueHeures }
  | { readonly genre: "fini-voisins"; readonly ms: number; readonly issue: IssueOmbreVoisins };

/** Avancement envoyé au plus toutes les 100 ms. */
const INTERVALLE_AVANCEMENT_MS = 100;

const lieuRecu = (lieu: LieuTransmis): LieuAnalyse | null => {
  const table = lieu?.decalages ?? null;
  return lieu ? { annee: lieu.annee, latitude: lieu.latitude, longitude: lieu.longitude ?? null, nord: lieu.nord ?? 0, decalage: table ? (m, j) => table[`${m}-${j}`] ?? null : null } : null;
};

self.onmessage = (e: MessageEvent<DemandeEnsoleillementTravailleur>) => {
  const t0 = performance.now();
  const poste = (r: ReponseEnsoleillementTravailleur) => (self as unknown as Worker).postMessage(r);
  const m = e.data;
  const gen: Generator<{ faits: number; total: number }, unknown, void> =
    m.genre === "voisins" ? calculerOmbreVoisins({ ...m.demande, lieu: lieuRecu(m.demande.lieu) }) : calculerEnsoleillement({ ...m.demande, lieu: lieuRecu(m.demande.lieu) });
  let dernier = 0;
  for (;;) {
    const pas = gen.next();
    if (pas.done) {
      const ms = Math.round(performance.now() - t0);
      if (m.genre === "voisins") poste({ genre: "fini-voisins", ms, issue: pas.value as IssueOmbreVoisins });
      else poste({ genre: "fini", ms, issue: pas.value as IssueHeures });
      return;
    }
    const t = performance.now();
    if (t - dernier >= INTERVALLE_AVANCEMENT_MS) {
      dernier = t;
      poste({ genre: "avancement", faits: pas.value.faits, total: pas.value.total });
    }
  }
};
