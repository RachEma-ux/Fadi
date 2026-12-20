/// <reference lib="webworker" />
/**
 * Travailleur « Murs depuis un plan scanné » (cas 4, lot C1, suite point 5b : D4-F23-036) : détecte les murs d'une image
 * en niveaux de gris hors du fil principal. Rien n'est posé ici : chaque proposition est acceptée une à une.
 */
import { detecterMursScan, type ImageGrise, type ReglagesScan } from "@parcours/sandbox-planche-model";

export interface DemandeScan {
  readonly image: ImageGrise;
  readonly echelle: number;
  readonly reglages: ReglagesScan;
  readonly avecReleve?: boolean;
}

export interface ReponseScan {
  readonly resultat: ReturnType<typeof detecterMursScan>;
  readonly ms: number;
}

self.onmessage = (e: MessageEvent<DemandeScan>) => {
  const t0 = performance.now();
  const d = e.data;
  const resultat = detecterMursScan(d.image, d.echelle, d.reglages, d.avecReleve);
  (self as unknown as Worker).postMessage({ resultat, ms: Math.round(performance.now() - t0) } satisfies ReponseScan);
};
