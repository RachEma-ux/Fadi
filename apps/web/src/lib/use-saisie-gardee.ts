import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { UnSeulEnvoi, avisEcart, avisEcartSansValeur, cleDeDemande, demandePour, memeContenu, saisiePour, viderBrouillonGarde, type Egal, type EtatSaisie, type SaisieGardee } from "./saisie-gardee";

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
 * Formulaire que le serveur ne connaît pas encore, gardé sous `cle` quand son panneau est fermé. `utiles` : les champs
 * dont le contenu vaut d'être repris (un choix de liste seul n'est pas une saisie) ; les autres sont gardés avec eux.
 */
export function useFormulaireGarde<T extends object>(cle: string, vide: T, utiles: readonly (keyof T)[]) {
  const [s, changer] = useBrouillonGarde<T>(cle, vide, (v) => utiles.some((k) => !memeContenu(v[k], vide[k])));
  return {
    s,
    changer,
    modifier: (champs: Partial<T>) => changer((c) => ({ ...c, ...champs })),
    champ: <K extends keyof T>(k: K) => (valeur: T[K]) => changer((c) => ({ ...c, [k]: valeur })),
    /** Abandon voulu (« Annuler »). */
    vider: () => changer(vide),
    /** Identifiant de demande : le même tant que ce contenu n'a pas été accepté, panneau fermé ou non. */
    demande: (contenu: unknown) => cleDeDemande(cle, contenu),
    /** Envoi accepté : `false` si la saisie a changé depuis (elle reste, le panneau aussi). */
    accepte: (envoyee: T) => { demandePour(cle).demande = null; return viderBrouillonGarde<T>(cle, (c) => memeContenu(c, envoyee)); },
  };
}

/**
 * Fiche que le serveur connaît, modifiée dans un panneau et gardée sous `cle` quand il est fermé. Un champ changé ailleurs
 * et pas ici est repris ; changé des deux côtés, il figure dans `ecarts` et la saisie reste (`libelles` : le nom de chaque champ).
 */
export function useFicheGardee<T extends object>(cle: string, serveur: T, libelles: Readonly<Record<keyof T, string>>) {
  const { etat, controle } = useSaisieGardee<T>(serveur, { cle, egal: memeContenu, champs: true });
  const autre = etat.autre?.valeur;
  return {
    s: etat.saisie,
    changer: (f: (courant: T) => T) => controle.taper(f(controle.etat().saisie)),
    champ: <K extends keyof T>(k: K) => (valeur: T[K]) => controle.taper({ ...controle.etat().saisie, [k]: valeur }),
    ecarts: autre ? (Object.keys(libelles) as (keyof T)[]).filter((k) => !memeContenu(autre[k], etat.base[k]) && !memeContenu(autre[k], etat.saisie[k]))
      .map((k) => { const [a, s] = [autre[k], etat.saisie[k]]; return typeof a === "string" && typeof s === "string" ? avisEcart(libelles[k], a, s) : avisEcartSansValeur(libelles[k]); }) : [],
    /** Abandon voulu (« Annuler »). */
    vider: () => controle.reprendre(serveur),
    /** Envoi accepté : `recue`, ce que le serveur porte maintenant. `false` si la saisie a changé depuis (elle reste, le panneau aussi). */
    enregistree: (envoyee: T, recue: T = envoyee) => { controle.enregistree(envoyee, recue); return controle.propre(); },
  };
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
