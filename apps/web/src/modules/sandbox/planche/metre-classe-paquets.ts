import { useEffect, useMemo, useState } from "react";
import { calculerMetreClasse, preparerMesuresClassees, type Modele, type PorteeMetre, type RapportMetreClasse } from "@parcours/sandbox-planche-model";

/** Durée d'un paquet : l'écran garde la main entre deux. */
export const DUREE_PAQUET_MS = 8;

/** Mène la préparation par paquets ; rend de quoi l'abandonner. `finie` n'est jamais appelée après l'abandon. */
export function menerPreparation(etapes: Iterator<void, void>, finie: () => void,
  env: { maintenant: () => number; plusTard: (f: () => void) => void } = { maintenant: () => performance.now(), plusTard: (f) => { setTimeout(f); } }): () => void {
  let abandonnee = false;
  const paquet = () => {
    if (abandonnee) return;
    const debut = env.maintenant();
    do {
      if (etapes.next().done) { finie(); return; }
    } while (env.maintenant() - debut < DUREE_PAQUET_MS);
    env.plusTard(paquet);
  };
  env.plusTard(paquet);
  return () => { abandonnee = true; };
}

/**
 * Métré classé du modèle affiché, ou `null` tant qu'il se calcule : jamais un total partiel, jamais celui du modèle
 * précédent. Après une modification, seuls les objets changés se mesurent : le résultat vient sans attente.
 */
export function useMetreClasse(modele: Modele, portee: PorteeMetre): RapportMetreClasse | null {
  const preparation = useMemo(() => {
    const etapes = preparerMesuresClassees(modele);
    return { etapes, immediate: etapes.next().done === true };
  }, [modele]);
  const [prepare, setPrepare] = useState<Modele | null>(null);
  useEffect(() => preparation.immediate ? undefined : menerPreparation(preparation.etapes, () => setPrepare(modele)), [modele, preparation]);
  const pret = preparation.immediate || prepare === modele;
  return useMemo(() => pret ? calculerMetreClasse(modele, portee) : null, [pret, modele, portee]);
}
