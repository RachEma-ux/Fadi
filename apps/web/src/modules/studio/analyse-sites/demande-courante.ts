import type { MesureRefusee } from "./variantes-client";

/** Issue d'une demande : retenue seulement si elle est encore la demande courante, jamais interrompue. */
export type IssueDemande<T> =
  | { retenue: true; ok: true; valeur: T }
  | { retenue: true; ok: false; erreur: unknown }
  | { retenue: false };

/**
 * L16-5 · Course des demandes d'un calcul Studio 05 (ratios, mobilité, profil, contraintes). Lancer une demande
 * interrompt la précédente ; la réponse ou l'erreur d'une demande qui n'est plus la courante est ignorée, de sorte
 * qu'une ancienne demande ne remplace jamais la nouvelle. `annuler` est l'action de la personne (état « annulée ») ;
 * `oublier` sert quand les paramètres changent (aucun état d'annulation, le résultat est simplement retiré).
 */
export class DemandeCourante {
  #courante: AbortController | null = null;
  #annulee = false;

  get enCours(): boolean { return this.#courante !== null; }
  get annulee(): boolean { return this.#annulee; }

  async lancer<T>(appel: (signal: AbortSignal) => Promise<T>): Promise<IssueDemande<T>> {
    this.#courante?.abort();
    const controleur = new AbortController();
    this.#courante = controleur;
    this.#annulee = false;
    const retenue = () => this.#courante === controleur && !controleur.signal.aborted;
    try {
      const valeur = await appel(controleur.signal);
      return retenue() ? { retenue: true, ok: true, valeur } : { retenue: false };
    } catch (erreur) {
      return retenue() ? { retenue: true, ok: false, erreur } : { retenue: false };
    } finally {
      if (this.#courante === controleur) this.#courante = null;
    }
  }

  /** Annulation demandée : vrai si une demande était en cours. */
  annuler(): boolean {
    const courante = this.#courante;
    if (!courante) return false;
    this.#courante = null;
    this.#annulee = true;
    courante.abort();
    return true;
  }

  /** Paramètres changés ou panneau fermé : la demande en cours est interrompue, sans état d'annulation. */
  oublier(): void {
    const courante = this.#courante;
    this.#courante = null;
    this.#annulee = false;
    courante?.abort();
  }
}

/** Refus de mesures de variantes, rattachés à l'étude qui les a rendus. */
export type RefusSignales = { etude: string; refus: MesureRefusee[] };

/** Seuls les refus rendus pour l'étude courante s'affichent : un refus tardif d'une autre étude n'y passe jamais. */
export function refusDeLEtude(signales: RefusSignales | null, idEtude: string | undefined): MesureRefusee[] {
  return signales && idEtude !== undefined && signales.etude === idEtude ? signales.refus : [];
}
