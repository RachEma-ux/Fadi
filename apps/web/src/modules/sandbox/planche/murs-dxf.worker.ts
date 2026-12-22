/// <reference lib="webworker" />
/**
 * Travailleur « Murs depuis un DXF » (extension plomada, M3) : cherche les murs hors du fil principal. Rien n'est posé
 * ici : chaque proposition est acceptée une à une, ou les restantes en un pas.
 */
import { detecterMursDxf, type LectureDxfMurs, type ReglagesDxfMurs } from "@parcours/sandbox-planche-model";

export interface DemandeDxf {
  readonly lecture: LectureDxfMurs;
  readonly calques: readonly string[];
  readonly metresParUnite: number;
  readonly reglages: ReglagesDxfMurs;
}

export interface ReponseDxf {
  readonly resultat: ReturnType<typeof detecterMursDxf>;
  readonly ms: number;
}

self.onmessage = (e: MessageEvent<DemandeDxf>) => {
  const t0 = performance.now();
  const d = e.data;
  const resultat = detecterMursDxf(d.lecture, d.calques, d.metresParUnite, d.reglages);
  (self as unknown as Worker).postMessage({ resultat, ms: Math.round(performance.now() - t0) } satisfies ReponseDxf);
};
