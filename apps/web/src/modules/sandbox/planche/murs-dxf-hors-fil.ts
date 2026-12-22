/**
 * Murs depuis un DXF hors du fil principal (extension plomada, M3) : client du travailleur `murs-dxf.worker.ts`. Un
 * calcul à la fois, annulable à tout moment ; au-delà de `DELAI_DXF_MS` le travailleur est arrêté et le calcul rendu
 * « trop long » : la Planche ne reste jamais figée.
 */
import { detecterMursDxf, type LectureDxfMurs, type ReglagesDxfMurs } from "@parcours/sandbox-planche-model";
import type { DemandeDxf, ReponseDxf } from "./murs-dxf.worker";

/** Même borne que les murs depuis un plan scanné. */
export const DELAI_DXF_MS = 5000;

export type IssueDxf = { readonly genre: "fini"; readonly resultat: ReturnType<typeof detecterMursDxf>; readonly ms: number } | { readonly genre: "trop-long" } | { readonly genre: "erreur"; readonly message: string };

export interface CalculDxf {
  /** `null` : calcul annulé. */
  readonly issue: Promise<IssueDxf | null>;
  annuler(): void;
}

export function calculerMursDxf(lecture: LectureDxfMurs, calques: readonly string[], metresParUnite: number, reglages: ReglagesDxfMurs): CalculDxf {
  if (typeof Worker === "undefined") {
    // Sans travailleur (essais) : calcul direct, annulable entre deux étapes.
    let annule = false;
    const issue = Promise.resolve().then((): IssueDxf | null => {
      const t0 = performance.now();
      const resultat = detecterMursDxf(lecture, calques, metresParUnite, reglages, () => annule);
      return annule ? null : { genre: "fini", resultat, ms: Math.round(performance.now() - t0) };
    });
    return { issue, annuler: () => void (annule = true) };
  }
  const w = new Worker(new URL("./murs-dxf.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-murs-dxf" });
  let finir: (x: IssueDxf | null) => void = () => {};
  const issue = new Promise<IssueDxf | null>((r) => (finir = r));
  let fini = false;
  const clore = (x: IssueDxf | null) => {
    if (fini) return;
    fini = true;
    clearTimeout(minuterie);
    w.terminate();
    finir(x);
  };
  const minuterie = setTimeout(() => clore({ genre: "trop-long" }), DELAI_DXF_MS);
  w.onmessage = (e: MessageEvent<ReponseDxf>) => clore({ genre: "fini", resultat: e.data.resultat, ms: e.data.ms });
  w.onerror = (e) => clore({ genre: "erreur", message: e instanceof ErrorEvent ? e.message : String(e) });
  w.postMessage({ lecture, calques, metresParUnite, reglages } satisfies DemandeDxf);
  return { issue, annuler: () => clore(null) };
}
