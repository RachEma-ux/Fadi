/**
 * Murs depuis un DXF hors du fil principal (extension plomada, M3) : client du travailleur `murs-dxf.worker.ts`. Lecture
 * du fichier puis recherche, chacune annulable à tout moment ; au-delà de `DELAI_DXF_MS` le travailleur est arrêté et le
 * travail rendu « trop long » : la Planche ne reste jamais figée.
 */
import { detecterMursDxf, lireDxfMurs, type LectureDxfMurs, type ReglagesDxfMurs } from "@parcours/sandbox-planche-model";
import type { DemandeDxf, ReponseDxf } from "./murs-dxf.worker";

/** Même borne que les murs depuis un plan scanné. */
export const DELAI_DXF_MS = 5000;

export type IssueDxf = { readonly genre: "fini"; readonly resultat: ReturnType<typeof detecterMursDxf>; readonly ms: number } | { readonly genre: "trop-long" } | { readonly genre: "erreur"; readonly message: string };
export type IssueLectureDxf = { readonly genre: "fini"; readonly resultat: NonNullable<ReturnType<typeof lireDxfMurs>> } | { readonly genre: "trop-long" } | { readonly genre: "erreur"; readonly message: string };

export interface TravailDxf<T> {
  /** `null` : travail annulé. */
  readonly issue: Promise<T | null>;
  annuler(): void;
}
export type CalculDxf = TravailDxf<IssueDxf>;

function travail<T>(demande: DemandeDxf, direct: (arret: () => boolean) => T | null, lire: (r: ReponseDxf) => T): TravailDxf<T | { readonly genre: "trop-long" } | { readonly genre: "erreur"; readonly message: string }> {
  type Issue = T | { readonly genre: "trop-long" } | { readonly genre: "erreur"; readonly message: string };
  if (typeof Worker === "undefined") {
    // Sans travailleur (essais) : travail direct, différé d'un tour comme un travailleur, annulable entre deux étapes.
    let annule = false;
    const issue = new Promise<void>((r) => setTimeout(r, 0)).then((): Issue | null => {
      const r = direct(() => annule);
      return annule || r === null ? null : r;
    });
    return { issue, annuler: () => void (annule = true) };
  }
  const w = new Worker(new URL("./murs-dxf.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-murs-dxf" });
  let finir: (x: Issue | null) => void = () => {};
  const issue = new Promise<Issue | null>((r) => (finir = r));
  let fini = false;
  const clore = (x: Issue | null) => {
    if (fini) return;
    fini = true;
    clearTimeout(minuterie);
    w.terminate();
    finir(x);
  };
  const minuterie = setTimeout(() => clore({ genre: "trop-long" }), DELAI_DXF_MS);
  w.onmessage = (e: MessageEvent<ReponseDxf>) => clore(lire(e.data));
  w.onerror = (e) => clore({ genre: "erreur", message: e instanceof ErrorEvent ? e.message : String(e) });
  w.postMessage(demande);
  return { issue, annuler: () => clore(null) };
}

/** Lit le fichier hors du fil principal (lecture linéaire, bornée). */
export function lireDxfHorsFil(texte: string): TravailDxf<IssueLectureDxf> {
  return travail<IssueLectureDxf>(
    { genre: "lecture", texte },
    (arret) => {
      const r = lireDxfMurs(texte, arret);
      return r ? { genre: "fini", resultat: r } : null;
    },
    (r) => (r.genre === "lecture" && r.resultat ? { genre: "fini", resultat: r.resultat } : { genre: "erreur", message: "lecture" }),
  );
}

export function calculerMursDxf(lecture: LectureDxfMurs, calques: readonly string[], metresParUnite: number, reglages: ReglagesDxfMurs): CalculDxf {
  return travail<IssueDxf>(
    { genre: "recherche", lecture, calques, metresParUnite, reglages },
    (arret) => {
      const t0 = performance.now();
      return { genre: "fini", resultat: detecterMursDxf(lecture, calques, metresParUnite, reglages, arret), ms: Math.round(performance.now() - t0) };
    },
    (r) => (r.genre === "recherche" ? { genre: "fini", resultat: r.resultat, ms: r.ms } : { genre: "erreur", message: "recherche" }),
  );
}
