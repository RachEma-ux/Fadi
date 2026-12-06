/// <reference lib="webworker" />
/**
 * Travailleur « Ensoleillement » (F17, lot 3, sur le socle 0) : calcule les heures d'ensoleillement hors du fil
 * principal, signale l'avancement point par point et ne rend le résultat qu'à la fin (aucun résultat partiel).
 * Le décalage légal, qui est une fonction côté fil principal, arrive en table « mois-jour → minutes ».
 * Lot 4 (validation n° 105) : le même travailleur calcule aussi les ombres cumulées (`genre: "ombres"`), qui sont le
 * même générateur rapporté aux heures de soleil levé ; pas de second travailleur.
 * La série d'ombres du lot 4 (`genre: "serie-ombres"`) y est aussi calculée, pour ne pas bloquer la Planche ; la pose
 * reste au fil principal, en un pas d'annulation.
 * Lot 5 (validation n° 103) : l'ombre ajoutée sur les voisins (`genre: "voisins"`), qui reprend le moteur du lot 3 deux
 * fois par période (avant, après), passe aussi par ce travailleur.
 * F17, lot 6 : le même travailleur calcule l'irradiation (`genre: "irradiation"`), même contrat d'avancement et de fin.
 */
import { calculerEnsoleillement, calculerIrradiation, calculerOmbreVoisins, calculerOmbresCumulees, serieOmbres, type DemandeOmbreVoisins, type RefusOmbreVoisins, type ResultatOmbreVoisins, type DemandeEnsoleillement, type DemandeIrradiation, type IssueIrradiation, type DemandeSerieOmbres, type LieuAnalyse, type RefusSerieOmbres, type ResultatSerieOmbres, type RefusEnsoleillement, type RefusOmbresCumulees, type ResultatEnsoleillement, type ResultatOmbresCumulees } from "@parcours/sandbox-planche-model";

/** Calcul demandé : heures d'ensoleillement (lot 3, défaut) ou ombres cumulées (lot 4). */
export type GenreAnalyseSoleil = "ensoleillement" | "ombres";

/** Lieu transmis au travailleur : le décalage légal en table « mois-jour → minutes » (une fonction ne se transmet pas). */
export type LieuTransmis = (Omit<LieuAnalyse, "decalage"> & { readonly decalages: Readonly<Record<string, number | null>> | null }) | null;

export type DemandeEnsoleillementTravailleur =
  | { readonly genre?: GenreAnalyseSoleil; readonly demande: Omit<DemandeEnsoleillement, "lieu"> & { readonly lieu: LieuTransmis } }
  | { readonly genre: "serie-ombres"; readonly serie: Omit<DemandeSerieOmbres, "lieu"> & { readonly lieu: LieuTransmis } }
  | { readonly genre: "voisins"; readonly voisins: Omit<DemandeOmbreVoisins, "lieu"> & { readonly lieu: LieuTransmis } };

/** Lieu reconstitué dans le travailleur, décalage lu dans la table. */
const lieuRecu = (lieu: LieuTransmis): LieuAnalyse | null => {
  if (!lieu) return null;
  const table = lieu.decalages;
  return { annee: lieu.annee, latitude: lieu.latitude, longitude: lieu.longitude ?? null, nord: lieu.nord ?? 0, ...(lieu.fuseauSolaire === undefined ? {} : { fuseauSolaire: lieu.fuseauSolaire }), decalage: table ? (m, j) => table[`${m}-${j}`] ?? null : null };
};

export type IssueTravailleur =
  | { readonly ok: true; readonly resultat: ResultatEnsoleillement }
  | { readonly ok: true; readonly ombres: ResultatOmbresCumulees }
  | { readonly ok: true; readonly serie: ResultatSerieOmbres }
  | { readonly ok: true; readonly voisins: ResultatOmbreVoisins }
  | { readonly ok: false; readonly refus: RefusEnsoleillement | RefusOmbresCumulees | RefusSerieOmbres | RefusOmbreVoisins; readonly total?: number };

/** (Lot 6) Demande d'irradiation : l'Emplacement sans fonction de décalage (le fichier EPW est en heure normale). */
export interface DemandeIrradiationTravailleur {
  readonly genre: "irradiation";
  readonly demande: Omit<DemandeIrradiation, "lieu"> & { readonly lieu: Omit<NonNullable<DemandeIrradiation["lieu"]>, "decalage"> | null };
}

export type ReponseEnsoleillementTravailleur =
  | { readonly genre: "avancement"; readonly faits: number; readonly total: number }
  | { readonly genre: "fini"; readonly ms: number; readonly issue: IssueTravailleur };

export type ReponseIrradiationTravailleur =
  | { readonly genre: "avancement"; readonly faits: number; readonly total: number }
  | { readonly genre: "fini"; readonly ms: number; readonly issue: IssueIrradiation };

/** Avancement envoyé au plus toutes les 100 ms. */
const INTERVALLE_AVANCEMENT_MS = 100;

/** (Lot 6) Déroule le calcul d'irradiation : avancement espacé, puis l'issue entière. */
function deroulerIrradiation(demande: DemandeIrradiationTravailleur["demande"], t0: number, poste: (r: ReponseIrradiationTravailleur) => void): void {
  const gen = calculerIrradiation(demande);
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
  const envoyer = (r: ReponseEnsoleillementTravailleur | ReponseIrradiationTravailleur) => (self as unknown as Worker).postMessage(r);
  if (e.data.genre === "irradiation") {
    deroulerIrradiation(e.data.demande, t0, envoyer);
    return;
  }
  const poste = (r: ReponseEnsoleillementTravailleur) => envoyer(r);
  const donnees = e.data;
  if ("serie" in donnees) {
    const r = serieOmbres({ ...donnees.serie, lieu: lieuRecu(donnees.serie.lieu) });
    poste({ genre: "fini", ms: Math.round(performance.now() - t0), issue: r.ok ? { ok: true, serie: r } : r });
    return;
  }
  const voisins = "voisins" in donnees;
  const ombres = !voisins && donnees.genre === "ombres";
  const gen: Generator<{ readonly faits: number; readonly total: number }, { readonly ok: true; readonly resultat: unknown } | Extract<IssueTravailleur, { ok: false }>, void> = voisins
    ? calculerOmbreVoisins({ ...donnees.voisins, lieu: lieuRecu(donnees.voisins.lieu) })
    : ombres
      ? calculerOmbresCumulees({ ...donnees.demande, lieu: lieuRecu(donnees.demande.lieu) })
      : calculerEnsoleillement({ ...donnees.demande, lieu: lieuRecu(donnees.demande.lieu) });
  let dernier = 0;
  for (;;) {
    const pas = gen.next();
    if (pas.done) {
      const v = pas.value;
      const issue: IssueTravailleur = !v.ok ? v : voisins ? { ok: true, voisins: v.resultat as ResultatOmbreVoisins } : ombres ? { ok: true, ombres: v.resultat as ResultatOmbresCumulees } : { ok: true, resultat: v.resultat as ResultatEnsoleillement };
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
