/** PLA-110 : contexte relu par le serveur, préparé pour la vue 3D et sa liste. Rien n'est posé ni élevé sans cote relevée. */
import { useEffect, useState } from "react";
import {
  contexteDeLaSurface, positionLocaleSurface, THEMES_CONTEXTE, volumeExtrudable,
  type DemandeContexte, type ObjetContexte, type RecuContexte, type RecuSurface, type ThemeContexte,
} from "@parcours/geodata-model";
import { api } from "../../client";
import { contexteTroisD as m } from "./messages";

export interface VolumePose { readonly theme: ThemeContexte; readonly contour: readonly (readonly [number, number])[]; readonly bas: number; readonly haut: number }
export interface AncrePosee { readonly theme: ThemeContexte; readonly x: number; readonly y: number; readonly z: number }
export interface ThemePrepare {
  readonly theme: ThemeContexte | null;
  readonly poses: readonly { readonly code: string; readonly sansHauteur: number; readonly attribution: string; readonly licence: string }[];
  readonly refus: readonly { readonly code: string; readonly motif: string }[];
}
export interface ContextePrepare {
  readonly volumes: readonly VolumePose[];
  readonly ancres: readonly AncrePosee[];
  readonly themes: readonly ThemePrepare[];
  readonly tronque: boolean;
}

const motif = (o: Extract<ObjetContexte, { etat: "non-place" }>) => o.motif === "placement" && o.detail ? o.detail : m.motifs[o.motif];

/** Altitudes en mètres, dans la référence du relief ; la vue leur retranche la même base qu'au terrain. */
export function preparerContexte(c: RecuContexte, r: RecuSurface): ContextePrepare {
  const volumes: VolumePose[] = [], ancres: AncrePosee[] = [];
  const themes = [...THEMES_CONTEXTE, null].flatMap((theme): ThemePrepare[] => {
    const objets = c.objets.filter((o) => o.theme === theme);
    if (!objets.length) return [];
    const poses: ThemePrepare["poses"][number][] = [], refus: ThemePrepare["refus"][number][] = [];
    for (const o of objets) {
      const code = o.code ?? m.sansCode;
      if (o.etat === "non-place") { refus.push({ code, motif: motif(o) }); continue; }
      if (!theme) continue;
      ancres.push({ theme, ...positionLocaleSurface(r, o.position), z: o.altitude });
      for (const v of o.volumes) if (volumeExtrudable(v)) {
        volumes.push({ theme, bas: v.bas, haut: v.haut, contour: v.contour.map((p) => { const q = positionLocaleSurface(r, p); return [q.x, q.y] as const; }) });
      }
      poses.push({ code, sansHauteur: o.volumes.filter((v) => !volumeExtrudable(v)).length, attribution: o.attribution, licence: o.licence });
    }
    return [{ theme, poses, refus }];
  });
  return { volumes, ancres, themes, tronque: c.tronque };
}

export type LectureContexte = { readonly etat: "lecture" | "erreur" } | { readonly etat: "pret"; readonly contexte: ContextePrepare };

export async function lireContexte(d: DemandeContexte, recu: RecuSurface, signal: AbortSignal,
  lire: (d: DemandeContexte, signal: AbortSignal) => Promise<RecuContexte> = api.terrainContexte): Promise<LectureContexte> {
  try {
    const c = await lire(d, signal);
    return contexteDeLaSurface(c, recu) ? { etat: "pret", contexte: preparerContexte(c, recu) } : { etat: "erreur" };
  } catch { return { etat: "erreur" }; }
}

/** `null` : le relief est un MNS, qui porte déjà ce qui se trouve sur le sol. */
export function useContexte(emprise: DemandeContexte["emprise"], recu: RecuSurface, essai: number): LectureContexte | null {
  const [lecture, setLecture] = useState<LectureContexte>({ etat: "lecture" });
  const mnt = recu.produit === "MNT";
  useEffect(() => {
    if (!mnt) return;
    const controle = new AbortController();
    setLecture({ etat: "lecture" });
    void lireContexte({ versionId: recu.versionId, empreinte: recu.empreinte, emprise }, recu, controle.signal)
      .then((l) => { if (!controle.signal.aborted) setLecture(l); });
    return () => controle.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- le reçu porte la version, l'empreinte et la zone lues.
  }, [recu, mnt, essai]);
  return mnt ? lecture : null;
}
