import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { SaisieGardee, UnSeulEnvoi, saisiePour, type Egal, type EtatSaisie } from "./saisie-gardee";

/**
 * Relie un champ à sa saisie gardée (`saisie-gardee.ts`). `valeur` : la valeur du serveur telle que l'écran l'afficherait.
 * `cle` (facultative) : garde une saisie non enregistrée si l'écran est quitté puis rouvert ; elle doit être unique et stable.
 * L'écran appelle `controle.taper(...)` à la frappe et `controle.soumettre(...)` à la validation.
 */
export function useSaisieGardee<T>(valeur: T, options: { cle?: string; egal?: Egal<T> } = {}): { etat: EtatSaisie<T>; controle: SaisieGardee<T> } {
  const [controle] = useState(() => (options.cle ? saisiePour(options.cle, valeur, options.egal) : new SaisieGardee(valeur, options.egal)));
  const etat = useSyncExternalStore(controle.abonner, controle.etat);
  // Avant l'affichage : la valeur relue ne clignote pas. `recevoir` est sans effet quand rien n'a changé.
  useLayoutEffect(() => { controle.recevoir(valeur); }, [controle, valeur]);
  return { etat, controle };
}

/** Un seul envoi à la fois pour un bouton qui crée : `disabled={enCours}` et `lancer(contenu, (cle) => …)`. */
export function useUnSeulEnvoi(): { enCours: boolean; lancer: UnSeulEnvoi["lancer"] } {
  const [enCours, setEnCours] = useState(false);
  const [verrou] = useState(() => new UnSeulEnvoi(setEnCours));
  return { enCours, lancer: verrou.lancer };
}
