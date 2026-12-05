/**
 * Heures d'ensoleillement hors du fil principal (F17, lot 3, sur le socle 0) : client du travailleur
 * `ensoleillement.worker.ts`. Un calcul à la fois ; l'avancement est remonté ; « Annuler » arrête le travailleur et
 * l'issue devient `null` : aucun résultat partiel n'est jamais rendu ni posé.
 * Lot 5 : l'ombre ajoutée sur les voisins passe par le même travailleur (`calculerOmbreVoisinsHorsFil`).
 */
import { ensoleillement, ombreVoisins, type DemandeEnsoleillement, type DemandeOmbreVoisins, type LieuAnalyse, type RefusEnsoleillement, type RefusOmbreVoisins, type ResultatEnsoleillement, type ResultatOmbreVoisins } from "@parcours/sandbox-planche-model";
import type { DemandeEnsoleillementTravailleur, LieuTransmis, ReponseEnsoleillementTravailleur } from "./ensoleillement.worker";

export type IssueEnsoleillement =
  | { readonly genre: "fini"; readonly resultat: ResultatEnsoleillement; readonly ms: number }
  | { readonly genre: "refus"; readonly refus: RefusEnsoleillement; readonly total?: number }
  | { readonly genre: "erreur"; readonly message: string };

export type IssueOmbreVoisinsHorsFil =
  | { readonly genre: "fini"; readonly resultat: ResultatOmbreVoisins; readonly ms: number }
  | { readonly genre: "refus"; readonly refus: RefusOmbreVoisins; readonly total?: number }
  | { readonly genre: "erreur"; readonly message: string };

export interface CalculHorsFil<I> {
  readonly issue: Promise<I | null>;
  /** Arrête le calcul : l'issue devient `null`. */
  annuler(): void;
}
export type CalculEnsoleillement = CalculHorsFil<IssueEnsoleillement>;
export type CalculOmbreVoisins = CalculHorsFil<IssueOmbreVoisinsHorsFil>;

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

const lieuTransmis = (lieu: LieuAnalyse | null): LieuTransmis => (lieu ? { annee: lieu.annee, latitude: lieu.latitude, longitude: lieu.longitude ?? null, nord: lieu.nord ?? 0, decalages: tableDecalages({ lieu }) } : null);

/** Lance un calcul dans le travailleur, ou directement s'il n'y en a pas (tests). */
function lancer<I>(message: DemandeEnsoleillementTravailleur, direct: () => I, fin: (r: Extract<ReponseEnsoleillementTravailleur, { ms: number }>) => I, onAvancement?: (faits: number, total: number) => void): CalculHorsFil<I> {
  if (typeof Worker === "undefined") return { issue: Promise.resolve(direct()), annuler: () => {} };
  const w = new Worker(new URL("./ensoleillement.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-ensoleillement" });
  let finir: (x: I | null) => void = () => {};
  const issue = new Promise<I | null>((r) => (finir = r));
  let fini = false;
  const clore = (x: I | null) => {
    if (fini) return;
    fini = true;
    w.terminate();
    finir(x);
  };
  w.onmessage = (e: MessageEvent<ReponseEnsoleillementTravailleur>) => {
    const r = e.data;
    if (r.genre === "avancement") onAvancement?.(r.faits, r.total);
    else clore(fin(r));
  };
  w.onerror = (e) => clore(({ genre: "erreur", message: e instanceof ErrorEvent ? e.message : String(e) }) as I);
  w.postMessage(message);
  return { issue, annuler: () => clore(null) };
}

export function calculerEnsoleillementHorsFil(d: DemandeEnsoleillement, onAvancement?: (faits: number, total: number) => void): CalculEnsoleillement {
  const conclure = (r: ReturnType<typeof ensoleillement>, ms: number): IssueEnsoleillement => (r.ok ? { genre: "fini", resultat: r.resultat, ms } : { genre: "refus", refus: r.refus, ...(r.total !== undefined ? { total: r.total } : {}) });
  const t0 = performance.now();
  return lancer<IssueEnsoleillement>(
    { demande: { ...d, lieu: lieuTransmis(d.lieu) } },
    () => conclure(ensoleillement(d), Math.round(performance.now() - t0)),
    (r) => (r.genre === "fini" ? conclure(r.issue, r.ms) : { genre: "erreur", message: "réponse inattendue" }),
    onAvancement,
  );
}

/** Ombre ajoutée sur les voisins (lot 5), dans le même travailleur que les heures d'ensoleillement. */
export function calculerOmbreVoisinsHorsFil(d: DemandeOmbreVoisins, onAvancement?: (faits: number, total: number) => void): CalculOmbreVoisins {
  const conclure = (r: ReturnType<typeof ombreVoisins>, ms: number): IssueOmbreVoisinsHorsFil => (r.ok ? { genre: "fini", resultat: r.resultat, ms } : { genre: "refus", refus: r.refus, ...(r.total !== undefined ? { total: r.total } : {}) });
  const t0 = performance.now();
  return lancer<IssueOmbreVoisinsHorsFil>(
    { genre: "voisins", demande: { ...d, lieu: lieuTransmis(d.lieu) } },
    () => conclure(ombreVoisins(d), Math.round(performance.now() - t0)),
    (r) => (r.genre === "fini-voisins" ? conclure(r.issue, r.ms) : { genre: "erreur", message: "réponse inattendue" }),
    onAvancement,
  );
}
