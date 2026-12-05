/**
 * Heures d'ensoleillement hors du fil principal (F17, lot 3, sur le socle 0) : client du travailleur
 * `ensoleillement.worker.ts`. Un calcul à la fois ; l'avancement est remonté ; « Annuler » arrête le travailleur et
 * l'issue devient `null` : aucun résultat partiel n'est jamais rendu ni posé.
 * Lot 4 : les ombres cumulées passent par le même travailleur (`calculerOmbresCumuleesHorsFil`).
 */
import { ensoleillement, ombresCumulees, type DemandeEnsoleillement, type RefusEnsoleillement, type RefusOmbresCumulees, type ResultatEnsoleillement, type ResultatOmbresCumulees } from "@parcours/sandbox-planche-model";
import type { DemandeEnsoleillementTravailleur, GenreAnalyseSoleil, IssueTravailleur, ReponseEnsoleillementTravailleur } from "./ensoleillement.worker";

export type IssueEnsoleillement =
  | { readonly genre: "fini"; readonly resultat: ResultatEnsoleillement; readonly ms: number }
  | { readonly genre: "refus"; readonly refus: RefusEnsoleillement; readonly total?: number }
  | { readonly genre: "erreur"; readonly message: string };

export type IssueOmbresCumulees =
  | { readonly genre: "fini"; readonly resultat: ResultatOmbresCumulees; readonly ms: number }
  | { readonly genre: "refus"; readonly refus: RefusOmbresCumulees; readonly total?: number }
  | { readonly genre: "erreur"; readonly message: string };

export interface CalculAnalyseSoleil<T> {
  readonly issue: Promise<T | null>;
  /** Arrête le calcul : l'issue devient `null`. */
  annuler(): void;
}
export type CalculEnsoleillement = CalculAnalyseSoleil<IssueEnsoleillement>;
export type CalculOmbresCumulees = CalculAnalyseSoleil<IssueOmbresCumulees>;

/** Table « mois-jour → décalage légal (minutes) » des jours de la période, pour le travailleur (une fonction ne se transmet pas). */
export function tableDecalages(d: DemandeEnsoleillement): Record<string, number | null> | null {
  const f = d.lieu?.decalage;
  if (!f) return null;
  const table: Record<string, number | null> = {};
  for (let m = 1; m <= 12; m++) {
    const n = new Date(Date.UTC(2000, m, 0)).getUTCDate(); // 2000 : année bissextile, le 29 février est couvert
    for (let j = 1; j <= n; j++) table[`${m}-${j}`] = f(m, j);
  }
  return table;
}

function lancer<T extends { readonly genre: string }>(genre: GenreAnalyseSoleil, d: DemandeEnsoleillement, direct: () => IssueTravailleur, onAvancement?: (faits: number, total: number) => void): CalculAnalyseSoleil<T> {
  const conclure = (r: IssueTravailleur, ms: number): T =>
    (r.ok ? { genre: "fini", resultat: "ombres" in r ? r.ombres : r.resultat, ms } : { genre: "refus", refus: r.refus, ...(r.total !== undefined ? { total: r.total } : {}) }) as unknown as T;
  if (typeof Worker === "undefined") {
    // Environnement sans travailleur (tests) : calcul direct.
    const t0 = performance.now();
    const r = direct();
    return { issue: Promise.resolve(conclure(r, Math.round(performance.now() - t0))), annuler: () => {} };
  }
  const w = new Worker(new URL("./ensoleillement.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-ensoleillement" });
  let finir: (x: T | null) => void = () => {};
  const issue = new Promise<T | null>((r) => (finir = r));
  let fini = false;
  const clore = (x: T | null) => {
    if (fini) return;
    fini = true;
    w.terminate();
    finir(x);
  };
  w.onmessage = (e: MessageEvent<ReponseEnsoleillementTravailleur>) => {
    const r = e.data;
    if (r.genre === "avancement") onAvancement?.(r.faits, r.total);
    else clore(conclure(r.issue, r.ms));
  };
  w.onerror = (e) => clore({ genre: "erreur", message: e instanceof ErrorEvent ? e.message : String(e) } as unknown as T);
  const { lieu, ...reste } = d;
  const lieuTransmis = lieu ? { annee: lieu.annee, latitude: lieu.latitude, longitude: lieu.longitude ?? null, nord: lieu.nord ?? 0, decalages: tableDecalages(d) } : null;
  w.postMessage({ genre, demande: { ...reste, lieu: lieuTransmis } } satisfies DemandeEnsoleillementTravailleur);
  return { issue, annuler: () => clore(null) };
}

export function calculerEnsoleillementHorsFil(d: DemandeEnsoleillement, onAvancement?: (faits: number, total: number) => void): CalculEnsoleillement {
  return lancer<IssueEnsoleillement>("ensoleillement", d, () => ensoleillement(d), onAvancement);
}

/** Ombres cumulées (lot 4) : même travailleur, même avancement, même annulation. */
export function calculerOmbresCumuleesHorsFil(d: DemandeEnsoleillement, onAvancement?: (faits: number, total: number) => void): CalculOmbresCumulees {
  return lancer<IssueOmbresCumulees>("ombres", d, () => {
    const r = ombresCumulees(d);
    return r.ok ? { ok: true, ombres: r.resultat } : r;
  }, onAvancement);
}
