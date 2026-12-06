/**
 * Irradiation hors du fil principal (F17, lot 6, sur le socle 0) : client du travailleur `ensoleillement.worker.ts`
 * (genre « irradiation »), même contrat que le lot 3 : un calcul à la fois, avancement remonté, « Annuler » arrête le
 * travailleur et l'issue devient `null` — aucun résultat partiel n'est jamais rendu ni posé.
 */
import { type DemandeIrradiation, type IssueIrradiation, type RefusIrradiation, type ResultatIrradiation, irradiation } from "@parcours/sandbox-planche-model";
import type { DemandeIrradiationTravailleur, ReponseIrradiationTravailleur } from "./ensoleillement.worker";

export type IssueIrradiationHorsFil =
  | { readonly genre: "fini"; readonly resultat: ResultatIrradiation; readonly ms: number }
  | { readonly genre: "refus"; readonly refus: RefusIrradiation; readonly total?: number; readonly distanceKm?: number }
  | { readonly genre: "erreur"; readonly message: string };

export interface CalculIrradiation {
  readonly issue: Promise<IssueIrradiationHorsFil | null>;
  /** Arrête le calcul : l'issue devient `null`. */
  annuler(): void;
}

const conclure = (r: IssueIrradiation, ms: number): IssueIrradiationHorsFil =>
  r.ok ? { genre: "fini", resultat: r.resultat, ms } : { genre: "refus", refus: r.refus, ...(r.total !== undefined ? { total: r.total } : {}), ...(r.distanceKm !== undefined ? { distanceKm: r.distanceKm } : {}) };

export function calculerIrradiationHorsFil(d: DemandeIrradiation, onAvancement?: (faits: number, total: number) => void): CalculIrradiation {
  if (typeof Worker === "undefined") {
    // Environnement sans travailleur (tests) : calcul direct.
    const t0 = performance.now();
    const r = irradiation(d);
    return { issue: Promise.resolve(conclure(r, Math.round(performance.now() - t0))), annuler: () => {} };
  }
  const w = new Worker(new URL("./ensoleillement.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-irradiation" });
  let finir: (x: IssueIrradiationHorsFil | null) => void = () => {};
  const issue = new Promise<IssueIrradiationHorsFil | null>((r) => (finir = r));
  let fini = false;
  const clore = (x: IssueIrradiationHorsFil | null) => {
    if (fini) return;
    fini = true;
    w.terminate();
    finir(x);
  };
  w.onmessage = (e: MessageEvent<ReponseIrradiationTravailleur>) => {
    const r = e.data;
    if (r.genre === "avancement") onAvancement?.(r.faits, r.total);
    else clore(conclure(r.issue, r.ms));
  };
  w.onerror = (e) => clore({ genre: "erreur", message: e instanceof ErrorEvent ? e.message : String(e) });
  // La fonction de décalage légal ne se transmet pas ; l'irradiation ne s'en sert pas (heure normale du fichier).
  const { lieu, ...reste } = d;
  const lieuTransmis = lieu ? { annee: lieu.annee, latitude: lieu.latitude, longitude: lieu.longitude ?? null, nord: lieu.nord ?? 0 } : null;
  w.postMessage({ genre: "irradiation", demande: { ...reste, lieu: lieuTransmis } } satisfies DemandeIrradiationTravailleur);
  return { issue, annuler: () => clore(null) };
}
