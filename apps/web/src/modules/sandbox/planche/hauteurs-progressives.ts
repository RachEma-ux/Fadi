import { useEffect, useState } from "react";
import { hauteurDejaLue, type MesureLocal, type Modele } from "@parcours/sandbox-planche-model";

/** Temps donné au calcul avant de rendre la main à l'écran (ms). */
const TRANCHE = 16;

/**
 * Hauteurs libres calculées local par local, entre deux images : l'écran reste libre. Chacune est gardée tant que le dessin
 * ne change pas ; taper dans un champ n'en relance aucune. Rend le nombre de locaux déjà lus, et si un local l'est.
 */
export function useHauteurs(modele: Modele, lignes: readonly MesureLocal[]) {
  const [, avancer] = useState(0);
  const lu = (l: MesureLocal): boolean => l.etat !== "ferme" || hauteurDejaLue(modele, l.local);
  const lus = lignes.filter(lu).length;
  useEffect(() => {
    const restent = lignes.filter((l) => !lu(l));
    if (restent.length === 0) return;
    let minuterie = 0;
    const calculer = (): void => {
      const debut = performance.now();
      while (restent.length > 0 && performance.now() - debut < TRANCHE) void restent.shift()!.plusBasse;
      avancer((n) => n + 1);
      if (restent.length > 0) minuterie = window.setTimeout(calculer, 0);
    };
    minuterie = window.setTimeout(calculer, 0);
    return () => window.clearTimeout(minuterie);
  }, [modele, lignes]); // eslint-disable-line react-hooks/exhaustive-deps
  return { lu, lus, pret: lus === lignes.length };
}
