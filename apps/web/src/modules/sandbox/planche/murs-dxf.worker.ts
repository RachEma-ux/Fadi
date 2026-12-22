/// <reference lib="webworker" />
/**
 * Travailleur « Murs depuis un DXF » (extension plomada, M3) : lit le fichier et cherche les murs hors du fil principal.
 * Lecture et recherche sont deux demandes du même travail, chacune annulable. Rien n'est posé ici : chaque proposition
 * est acceptée une à une, ou les restantes en un pas.
 */
import { detecterMursDxf, lireDxfMurs, type LectureDxfMurs, type ReglagesDxfMurs } from "@parcours/sandbox-planche-model";

export type DemandeDxf =
  | { readonly genre: "lecture"; readonly texte: string }
  | { readonly genre: "recherche"; readonly lecture: LectureDxfMurs; readonly calques: readonly string[]; readonly metresParUnite: number; readonly reglages: ReglagesDxfMurs };

export type ReponseDxf =
  | { readonly genre: "lecture"; readonly resultat: ReturnType<typeof lireDxfMurs>; readonly ms: number }
  | { readonly genre: "recherche"; readonly resultat: ReturnType<typeof detecterMursDxf>; readonly ms: number };

self.onmessage = (e: MessageEvent<DemandeDxf>) => {
  const t0 = performance.now();
  const d = e.data;
  const ms = () => Math.round(performance.now() - t0);
  const r: ReponseDxf = d.genre === "lecture"
    ? { genre: "lecture", resultat: lireDxfMurs(d.texte), ms: 0 }
    : { genre: "recherche", resultat: detecterMursDxf(d.lecture, d.calques, d.metresParUnite, d.reglages), ms: 0 };
  (self as unknown as Worker).postMessage({ ...r, ms: ms() } satisfies ReponseDxf);
};
