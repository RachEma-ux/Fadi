/** Lecture d'une surface attestée : la demande native d'abord, puis une seule reprise avec le facteur rendu par le serveur. */
import { useEffect, useState } from "react";
import { verifierRecuSurface, type DemandeSurface, type RecuSurface } from "@parcours/geodata-model";
import { api, ErreurGeoData } from "../../client";
import type { SurfaceOuvrable } from "./surfaces-source";

export type LectureSurface = { readonly etat: "lecture" } | { readonly etat: "erreur"; readonly message: string } | { readonly etat: "pret"; readonly recu: RecuSurface };

export const messagesSurface = {
  reseau: "Le relief n’a pas pu être lu. Réessayez.",
  ferme: "Le relief relié n’est plus consultable. Relisez les données retenues.",
  vide: "Le relief ne donne aucune altitude dans la zone de cette donnée.",
  grand: "La zone de cette donnée est trop grande pour être lue en 3D.",
  recu: "La lecture reçue ne correspond pas au relief relié : rien n’est affiché.",
} as const;

export function messageLectureSurface(e: unknown): string {
  if (!(e instanceof ErreurGeoData)) return messagesSurface.reseau;
  if (e.statut === 422) return messagesSurface.vide;
  if (e.statut === 413) return messagesSurface.grand;
  return [403, 404, 409, 410].includes(e.statut) ? messagesSurface.ferme : messagesSurface.reseau;
}

export async function lireSurface(s: SurfaceOuvrable, signal: AbortSignal, lire: (d: DemandeSurface, signal: AbortSignal) => Promise<unknown> = api.terrainSurface): Promise<LectureSurface> {
  const demande = (facteur: number): DemandeSurface => ({ versionId: s.lien.versionId, empreinte: s.lien.empreinte, produit: s.lien.produit, emprise: s.emprise, facteur });
  let d = demande(1);
  try {
    let recu: unknown;
    try { recu = await lire(d, signal); } catch (e) {
      const facteur = e instanceof ErreurGeoData && e.code === "facteur_insuffisant" ? e.corps["facteurMinimal"] : null;
      if (!Number.isSafeInteger(facteur) || (facteur as number) <= 1) throw e;
      d = demande(facteur as number);
      recu = await lire(d, signal);
    }
    const r = verifierRecuSurface(recu, d);
    return r.ok ? { etat: "pret", recu: r.recu } : { etat: "erreur", message: messagesSurface.recu };
  } catch (e) { return { etat: "erreur", message: messageLectureSurface(e) }; }
}

export function useSurface(s: SurfaceOuvrable, essai: number): LectureSurface {
  const cle = JSON.stringify([s.lien.versionId, s.lien.empreinte, s.lien.produit, s.emprise, essai]);
  const [lecture, setLecture] = useState<{ cle: string; valeur: LectureSurface } | null>(null);
  useEffect(() => {
    const controle = new AbortController();
    void lireSurface(s, controle.signal).then((valeur) => { if (!controle.signal.aborted) setLecture({ cle, valeur }); });
    return () => controle.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé porte toute la demande : une relecture des retenues qui rend le même relief ne relit rien.
  }, [cle]);
  return lecture?.cle === cle ? lecture.valeur : { etat: "lecture" };
}
