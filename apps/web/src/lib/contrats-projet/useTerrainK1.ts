import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { RepereDessinK1 } from "./comparaison-k1";
import type { RelireK1 } from "./lecture-k1";
import type { TerrainSceneA10 } from "./terrain-scene-a10";

export interface CommandeK1 { readonly ouvrir: (fichier: File) => void; readonly charge: boolean }
interface Lecture { readonly revision: object; readonly scene: TerrainSceneA10; readonly charge: boolean }
const absent: TerrainSceneA10 = { etat: "site-non-renseigne", tuiles: null, positionnement: null };
const nonAtteste: TerrainSceneA10 = { etat: "version-numerique-non-attestee", tuiles: null, positionnement: null };
/** Une relecture réussie vaut 60 s : au retour sur la page, la scène relue est reprise sans nouvel appel au serveur. */
const VALIDITE_RELECTURE_MS = 60_000;

/** Le fichier reste en mémoire dans une seule vue. Changement de révision ou de portée :
 * retirer immédiatement l'ancien maillage, même avant la fin de la requête précédente.
 * `dessin` est le repère de cette même révision : le document lui est comparé avant toute pose. */
export function useTerrainK1(revision: object, dessin: RepereDessinK1 | null, sitePresent: boolean, actif: boolean, resoudre: RelireK1) {
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const action = useRef<AbortController | null>(null);
  const fichier = useRef<File | null>(null);
  const derniere = useRef<{ readonly instant: number; readonly scene: TerrainSceneA10 } | null>(null);
  const repere = useRef(dessin);
  useLayoutEffect(() => { repere.current = dessin; });
  const ouvrir = useCallback((choix: File) => {
    if (!actif) return;
    action.current?.abort();
    const controle = new AbortController();
    action.current = controle;
    fichier.current = choix;
    derniere.current = null;
    setLecture({ revision, scene: nonAtteste, charge: true });
    const lire = async () => {
      if (choix.size > 8_000_000) throw new Error("Document K1 trop grand");
      const brut: unknown = JSON.parse(await choix.text());
      // Chargé à l'ouverture d'un document seulement : l'Atelier s'ouvre sans le modèle de la Planche (V03).
      const { ouvrirK1 } = await import("./lecture-k1");
      controle.signal.throwIfAborted();
      return ouvrirK1(brut, controle.signal, resoudre, repere.current);
    };
    void lire().catch(() => nonAtteste).then(scene => {
      if (controle.signal.aborted) return;
      setLecture({ revision, scene, charge: false });
      if (scene !== nonAtteste) derniere.current = { instant: Date.now(), scene };
    });
  }, [actif, revision, resoudre]);

  useLayoutEffect(() => {
    setLecture(null);
    if (!actif) return;
    const retirer = () => {
      action.current?.abort();
      if (fichier.current) setLecture({ revision, scene: nonAtteste, charge: false });
    };
    // Révision ou portée changée : cet effet est rejoué et la relecture précédente ne vaut plus.
    derniere.current = null;
    const relire = () => {
      if (document.hidden || !navigator.onLine) { retirer(); return; }
      if (!fichier.current) return;
      const d = derniere.current;
      if (d && Date.now() - d.instant < VALIDITE_RELECTURE_MS) setLecture({ revision, scene: d.scene, charge: false });
      else ouvrir(fichier.current);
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
  // G21-a : le document ouvert, pour une relecture au serveur au moment de fabriquer (droits courants).
  const documentOuvert = useCallback(() => (actif ? fichier.current : null), [actif]);
  return { scene: courante?.scene ?? (sitePresent ? nonAtteste : absent),
    commande: actif ? { ouvrir, charge: courante?.charge ?? false } : null, documentOuvert };
}
