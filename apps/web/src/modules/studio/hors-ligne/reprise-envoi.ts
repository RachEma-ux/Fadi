/**
 * Reprise des enveloppes au retour du réseau (E-16 du 22.12.2026, studio-hors-ligne.mjs:157).
 *
 * Le retour du réseau n'est signalé qu'une fois (passage « hors ligne → en ligne »). Un enregistrement lancé hors ligne
 * reste « en cours » après l'échec de son POST, le temps de conserver l'enveloppe sur l'appareil : un retour signalé
 * pendant ce temps ne doit pas être perdu, sinon l'enveloppe reste « en attente » sans plus jamais repartir. Il est
 * noté, puis l'envoi repart une seule fois à la fin de l'envoi en cours, si l'on est toujours en ligne et qu'une
 * enveloppe attend encore (un 409, une session expirée ou un refus retirent l'enveloppe : rien ne repart). Pur.
 */
export interface RepriseEnvoi {
  /** Retour du réseau : « envoyer » tout de suite, « attendre » la fin de l'envoi en cours, ou « rien ». */
  retourEnLigne(etat: { enveloppe: boolean; envoiEnCours: boolean }): "envoyer" | "attendre" | "rien";
  /** Fin d'un envoi : vrai s'il faut relancer l'envoi maintenant (au plus une fois par retour noté). */
  finEnvoi(etat: { enveloppe: boolean; enLigne: boolean; actif: boolean }): boolean;
}

export function creerRepriseEnvoi(): RepriseEnvoi {
  let notee = false;
  return {
    retourEnLigne({ enveloppe, envoiEnCours }) {
      if (!enveloppe) return "rien";
      if (envoiEnCours) { notee = true; return "attendre"; }
      return "envoyer";
    },
    finEnvoi({ enveloppe, enLigne, actif }) {
      if (!notee) return false;
      notee = false;
      // Réseau reperdu avant la fin : le prochain retour (nouveau passage hors ligne → en ligne) relancera.
      return actif && enveloppe && enLigne;
    },
  };
}
