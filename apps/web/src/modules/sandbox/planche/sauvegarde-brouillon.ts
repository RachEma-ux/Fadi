/** Écritures locales ordonnées : seul le dernier état demandé peut être annoncé enregistré. */
import type { Modele } from "@parcours/sandbox-planche-model";
import { enregistrerBrouillon } from "./brouillon";

export type EtatSauvegarde = "chargement" | "attente" | "enregistrement" | "enregistre" | "erreur";

/** Dernière annonce de l'enregistrement local ; `modele` = le dessin réellement écrit, pour « enregistre ». */
export interface AnnonceSauvegarde { readonly etat: EtatSauvegarde; readonly modele: Modele | null }

/**
 * État montré à l'écran : « enregistré » ne vaut que pour le dessin écrit. Dès que le dessin affiché n'est plus celui-là
 * (saisie, annulation, rétablissement), il est « en attente », dans le même affichage que le changement lui-même.
 * `suivi` = le dessin est chargé et modifiable (en lecture seule, rien ne s'enregistre).
 */
export const etatPour = (a: AnnonceSauvegarde, modele: Modele, suivi: boolean): EtatSauvegarde =>
  suivi && a.etat === "enregistre" && a.modele !== modele ? "attente" : a.etat;

/** Quitter la page perdrait-il un changement ? (avertissement du navigateur) */
export const changementEnAttente = (a: AnnonceSauvegarde, modele: Modele, suivi: boolean): boolean => {
  const etat = etatPour(a, modele, suivi);
  return etat !== "enregistre" && etat !== "chargement";
};

export function creerSauvegardeBrouillon(
  annoncer: (etat: EtatSauvegarde, modele: Modele | null) => void,
  ecrire: (modele: Modele) => Promise<void> = enregistrerBrouillon,
) {
  let version = 0;
  let file = Promise.resolve();
  return {
    modifier() { annoncer("attente", null); return ++version; },
    sauver(modele: Modele, ticket: number) {
      file = file.then(async () => {
        if (ticket !== version) return;
        annoncer("enregistrement", null);
        try {
          await ecrire(modele);
          if (ticket === version) annoncer("enregistre", modele);
        } catch {
          if (ticket === version) annoncer("erreur", null);
        }
      });
      return file;
    },
    /** Page qui se ferme ou passe en arrière-plan : écrit sans attendre ; un changement annoncé juste après ne l'annule pas. */
    async ecrireMaintenant(modele: Modele) {
      const ticket = ++version;
      try {
        await ecrire(modele);
        if (ticket === version) annoncer("enregistre", modele);
      } catch {
        if (ticket === version) annoncer("erreur", null);
      }
    },
    invalider() { version++; },
  };
}
