/**
 * Heures d'ensoleillement hors du fil principal (F17, lot 3, sur le socle 0) : client du travailleur
 * `ensoleillement.worker.ts`. Un calcul à la fois ; l'avancement est remonté ; « Annuler » arrête le travailleur et
 * l'issue devient `null` : aucun résultat partiel n'est jamais rendu ni posé.
 * Lot 4 : les ombres cumulées passent par le même travailleur (`calculerOmbresCumuleesHorsFil`), la série d'ombres aussi
 * (`calculerSerieOmbresHorsFil`). Lot 5 : l'ombre ajoutée sur les voisins aussi (`calculerOmbreVoisinsHorsFil`).
 */
import { budgetNavigateur } from "../../../lib/calcul/budget";
import { ensoleillement, ombreVoisins, ombresCumulees, serieOmbres, type DemandeOmbreVoisins, type RefusOmbreVoisins, type ResultatOmbreVoisins, type DemandeEnsoleillement, type DemandeSerieOmbres, type LieuAnalyse, type RefusSerieOmbres, type ResultatSerieOmbres, type RefusEnsoleillement, type RefusOmbresCumulees, type ResultatEnsoleillement, type ResultatOmbresCumulees } from "@parcours/sandbox-planche-model";
import type { DemandeEnsoleillementTravailleur, GenreAnalyseSoleil, IssueTravailleur, LieuTransmis, ReponseEnsoleillementTravailleur } from "./ensoleillement.worker";

export type IssueEnsoleillement =
  | { readonly genre: "fini"; readonly resultat: ResultatEnsoleillement; readonly ms: number }
  | { readonly genre: "refus"; readonly refus: RefusEnsoleillement; readonly total?: number }
  | { readonly genre: "erreur"; readonly message: string };

export type IssueOmbresCumulees =
  | { readonly genre: "fini"; readonly resultat: ResultatOmbresCumulees; readonly ms: number }
  | { readonly genre: "refus"; readonly refus: RefusOmbresCumulees; readonly total?: number }
  | { readonly genre: "erreur"; readonly message: string };

export type IssueSerieOmbres =
  | { readonly genre: "fini"; readonly resultat: ResultatSerieOmbres; readonly ms: number }
  | { readonly genre: "refus"; readonly refus: RefusSerieOmbres }
  | { readonly genre: "erreur"; readonly message: string };

export type IssueOmbreVoisinsHorsFil =
  | { readonly genre: "fini"; readonly resultat: ResultatOmbreVoisins; readonly ms: number }
  | { readonly genre: "refus"; readonly refus: RefusOmbreVoisins; readonly total?: number }
  | { readonly genre: "erreur"; readonly message: string };

export interface CalculAnalyseSoleil<T> {
  readonly issue: Promise<T | null>;
  /** Arrête le calcul : l'issue devient `null`. */
  annuler(): void;
}
export type CalculEnsoleillement = CalculAnalyseSoleil<IssueEnsoleillement>;
export type CalculOmbresCumulees = CalculAnalyseSoleil<IssueOmbresCumulees>;
export type CalculSerieOmbres = CalculAnalyseSoleil<IssueSerieOmbres>;
export type CalculOmbreVoisins = CalculAnalyseSoleil<IssueOmbreVoisinsHorsFil>;

/** Table « mois-jour → décalage légal (minutes) » des jours de la période, pour le travailleur (une fonction ne se transmet pas). */
export function tableDecalages(d: { readonly lieu: LieuAnalyse | null }): Record<string, number | null> | null {
  const f = d.lieu?.decalage;
  if (!f) return null;
  const table: Record<string, number | null> = {};
  for (let m = 1; m <= 12; m++) {
    const n = new Date(Date.UTC(2000, m, 0)).getUTCDate(); // 2000 : année bissextile, le 29 février est couvert
    for (let j = 1; j <= n; j++) table[`${m}-${j}`] = f(m, j);
  }
  return table;
}

/** Lieu pour le travailleur : le décalage légal devient une table. */
const lieuTransmis = (d: { readonly lieu: LieuAnalyse | null }): LieuTransmis =>
  d.lieu ? { annee: d.lieu.annee, latitude: d.lieu.latitude, longitude: d.lieu.longitude ?? null, nord: d.lieu.nord ?? 0, ...(d.lieu.fuseauSolaire === undefined ? {} : { fuseauSolaire: d.lieu.fuseauSolaire }), decalages: tableDecalages(d) } : null;

function lancer<T extends { readonly genre: string }>(message: () => DemandeEnsoleillementTravailleur, direct: () => IssueTravailleur, onAvancement?: (faits: number, total: number) => void): CalculAnalyseSoleil<T> {
  const conclure = (r: IssueTravailleur, ms: number): T =>
    (r.ok ? { genre: "fini", resultat: "ombres" in r ? r.ombres : "serie" in r ? r.serie : "voisins" in r ? r.voisins : r.resultat, ms } : { genre: "refus", refus: r.refus, ...(r.total !== undefined ? { total: r.total } : {}) }) as unknown as T;
  if (typeof Worker === "undefined") {
    // Environnement sans travailleur (tests) : calcul direct.
    const t0 = performance.now();
    const r = direct();
    return { issue: Promise.resolve(conclure(r, Math.round(performance.now() - t0))), annuler: () => {} };
  }
  let finir: (x: T | null) => void = () => {};
  const issue = new Promise<T | null>((r) => (finir = r));
  let fini = false;
  let w: Worker | undefined;
  let rendrePlace: () => void = () => {};
  const clore = (x: T | null) => {
    if (fini) return;
    fini = true;
    w?.terminate();
    rendrePlace();
    finir(x);
  };
  // Attente d'une place parmi les calculs de la page ; annulé d'ici là, rien n'est lancé.
  const renoncer = budgetNavigateur.prendre((rendre) => {
    rendrePlace = rendre;
    try {
      w = new Worker(new URL("./ensoleillement.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-ensoleillement" });
      const f = w;
      f.onmessage = (e: MessageEvent<ReponseEnsoleillementTravailleur>) => {
        const r = e.data;
        if (r.genre === "avancement") onAvancement?.(r.faits, r.total);
        else clore(conclure(r.issue, r.ms));
      };
      f.onerror = (e) => clore({ genre: "erreur", message: e instanceof ErrorEvent ? e.message : String(e) } as unknown as T);
      f.postMessage(message());
    } catch (e) {
      clore({ genre: "erreur", message: e instanceof Error ? e.message : String(e) } as unknown as T);
    }
  });
  if (!w && !fini) rendrePlace = renoncer;
  return { issue, annuler: () => clore(null) };
}

export function calculerEnsoleillementHorsFil(d: DemandeEnsoleillement, onAvancement?: (faits: number, total: number) => void): CalculEnsoleillement {
  return lancer<IssueEnsoleillement>(() => demandeAnalyse("ensoleillement", d), () => ensoleillement(d), onAvancement);
}

/** Ombres cumulées (lot 4) : même travailleur, même avancement, même annulation. */
export function calculerOmbresCumuleesHorsFil(d: DemandeEnsoleillement, onAvancement?: (faits: number, total: number) => void): CalculOmbresCumulees {
  return lancer<IssueOmbresCumulees>(() => demandeAnalyse("ombres", d), () => {
    const r = ombresCumulees(d);
    return r.ok ? { ok: true, ombres: r.resultat } : r;
  }, onAvancement);
}

function demandeAnalyse(genre: GenreAnalyseSoleil, d: DemandeEnsoleillement): DemandeEnsoleillementTravailleur {
  return { genre, demande: { ...d, lieu: lieuTransmis(d) } };
}

/**
 * Série d'ombres (lot 4) : calculée par le même travailleur, la Planche reste disponible pendant le calcul ; « annuler »
 * l'arrête sans rien poser. La pose reste au fil principal, en un pas.
 */
export function calculerSerieOmbresHorsFil(d: DemandeSerieOmbres): CalculSerieOmbres {
  return lancer<IssueSerieOmbres>(() => ({ genre: "serie-ombres", serie: { ...d, lieu: lieuTransmis(d) } }), () => {
    const r = serieOmbres(d);
    return r.ok ? { ok: true, serie: r } : r;
  });
}

/** Ombre ajoutée sur les voisins (lot 5) : même travailleur, même avancement, même annulation. */
export function calculerOmbreVoisinsHorsFil(d: DemandeOmbreVoisins, onAvancement?: (faits: number, total: number) => void): CalculOmbreVoisins {
  return lancer<IssueOmbreVoisinsHorsFil>(() => ({ genre: "voisins", voisins: { ...d, lieu: lieuTransmis(d) } }), () => {
    const r = ombreVoisins(d);
    return r.ok ? { ok: true, voisins: r.resultat } : r;
  }, onAvancement);
}
