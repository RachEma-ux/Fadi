import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { UnSeulEnvoi, demandePour, memeContenu, saisiePour, type Egal, type EtatSaisie, type SaisieGardee } from "./saisie-gardee";

/**
 * Relie un champ à sa saisie gardée (`saisie-gardee.ts`). `valeur` : la valeur du serveur telle que l'écran l'afficherait.
 * `cle` nomme l'objet modifié (projet, étape, champ…), unique et stable : quand l'écran passe d'un objet à l'autre sans
 * être recréé, le champ prend la saisie du nouvel objet et celle du premier reste gardée sous sa clé.
 * `champs` : formulaire dont les champs se reprennent un à un quand le serveur change (`fusionnerChamps`).
 * L'écran appelle `controle.taper(...)` à la frappe et `controle.soumettre(...)` à la validation, et montre `etat.echec` et `etat.autre`.
 */
export function useSaisieGardee<T>(valeur: T, { cle, egal, champs }: { cle: string; egal?: Egal<T>; champs?: boolean }): { etat: EtatSaisie<T>; controle: SaisieGardee<T> } {
  const [lien, setLien] = useState(() => ({ cle, controle: saisiePour(cle, valeur, egal, champs) }));
  let { controle } = lien;
  if (lien.cle !== cle) {
    // Pendant le rendu : aucun affichage ne montre la saisie d'un autre objet.
    controle = saisiePour(cle, valeur, egal, champs);
    setLien({ cle, controle });
  }
  // Troisième argument : rendu sans navigateur (`renderToStaticMarkup`, essais et documents), le même état.
  const etat = useSyncExternalStore(controle.abonner, controle.etat, controle.etat);
  // Avant l'affichage : la valeur relue ne clignote pas. `recevoir` est sans effet quand rien n'a changé.
  useLayoutEffect(() => { controle.recevoir(valeur); }, [controle, valeur]);
  return { etat, controle };
}

/**
 * `useState` d'un texte que le serveur ne connaît pas encore : même usage, mais gardé sous `cle` (`cleBrouillonGarde`) quand
 * l'écran est quitté. `vide` : le formulaire à l'ouverture. `utile` : ce qui mérite d'être gardé, sinon tout écart avec `vide`
 * (une case cochée sans aucun texte n'est pas une saisie à reprendre).
 */
export function useBrouillonGarde<T>(cle: string, vide: T, utile?: (valeur: T) => boolean): [T, (suite: T | ((courant: T) => T)) => void] {
  const { etat, controle } = useSaisieGardee<T>(vide, { cle, egal: (a, b) => memeContenu(a, b) || (!!utile && !utile(a) && !utile(b)) });
  const changer = useCallback((suite: T | ((courant: T) => T)) => controle.taper(typeof suite === "function" ? (suite as (courant: T) => T)(controle.etat().saisie) : suite), [controle]);
  return [etat.saisie, changer];
}

/**
 * Un seul envoi à la fois pour un bouton qui crée : `disabled={enCours}` et `lancer(contenu, (cle) => …)`. `bouton` le nomme
 * dans toute l'application : sa demande restée sans réponse est retrouvée quand le panneau est fermé puis rouvert.
 */
export function useUnSeulEnvoi(bouton: string): { enCours: boolean; lancer: UnSeulEnvoi["lancer"] } {
  const [enCours, setEnCours] = useState(false);
  const [verrou] = useState(() => new UnSeulEnvoi(setEnCours, undefined, demandePour(bouton)));
  return { enCours, lancer: verrou.lancer };
}
