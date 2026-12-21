import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ouvrirK1, type RelireK1 } from "./lecture-k1";
import type { TerrainSceneA10 } from "./terrain-scene-a10";

export interface CommandeK1 { readonly ouvrir: (fichier: File) => void; readonly charge: boolean }
interface Lecture { readonly revision: object; readonly scene: TerrainSceneA10; readonly charge: boolean }
const absent: TerrainSceneA10 = { etat: "site-non-renseigne", tuiles: null, positionnement: null };
const nonAtteste: TerrainSceneA10 = { etat: "version-numerique-non-attestee", tuiles: null, positionnement: null };

/** Le fichier reste en mémoire dans une seule vue. Changement de révision ou de portée :
 * retirer immédiatement l'ancien maillage, même avant la fin de la requête précédente. */
export function useTerrainK1(revision: object, sitePresent: boolean, actif: boolean, resoudre: RelireK1) {
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const action = useRef<AbortController | null>(null);
  const fichier = useRef<File | null>(null);
  const ouvrir = useCallback((choix: File) => {
    if (!actif) return;
    action.current?.abort();
    const controle = new AbortController();
    action.current = controle;
    fichier.current = choix;
    setLecture({ revision, scene: nonAtteste, charge: true });
    const lire = async () => {
      if (choix.size > 8_000_000) throw new Error("Document K1 trop grand");
      const brut: unknown = JSON.parse(await choix.text());
      controle.signal.throwIfAborted();
      return ouvrirK1(brut, controle.signal, resoudre);
    };
    void lire().catch(() => nonAtteste).then(scene => {
      if (!controle.signal.aborted) setLecture({ revision, scene, charge: false });
    });
  }, [actif, revision, resoudre]);

  useLayoutEffect(() => {
    setLecture(null);
    if (!actif) return;
    const retirer = () => {
      action.current?.abort();
      if (fichier.current) setLecture({ revision, scene: nonAtteste, charge: false });
    };
    const relire = () => {
      if (document.hidden || !navigator.onLine) retirer();
      else if (fichier.current) ouvrir(fichier.current);
    };
    document.addEventListener("visibilitychange", relire);
    window.addEventListener("offline", retirer);
    window.addEventListener("online", relire);
    window.addEventListener("pageshow", relire);
    return () => {
      action.current?.abort();
      fichier.current = null;
      document.removeEventListener("visibilitychange", relire);
      window.removeEventListener("offline", retirer);
      window.removeEventListener("online", relire);
      window.removeEventListener("pageshow", relire);
    };
  }, [actif, ouvrir, revision]);
  const courante = actif && lecture?.revision === revision ? lecture : null;
  return { scene: courante?.scene ?? (sitePresent ? nonAtteste : absent),
    commande: actif ? { ouvrir, charge: courante?.charge ?? false } : null };
}
