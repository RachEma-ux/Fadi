/**
 * Compteur d'occupation d'une extension de la Planche (`docs/planche/extensions-limites.md`).
 *
 * Un seul compteur par extension : tout temps pendant lequel la page travaille à cause d'elle y entre, par `occuper`,
 * quelle que soit la porte (message lu, demande servie, événement envoyé, action d'un panneau, geste d'outil). Après
 * chaque travail, une sonde mesure aussi ce qui le suit : tâches déjà en file, puis deux images dessinées. Rien n'est
 * forfaitaire, et un même instant ne compte qu'une fois.
 *
 * Au plafond, le compteur se bloque ; seule `relancer`, appelée par un bouton de la Planche, le remet à zéro.
 */
import { BORNES_EXTENSION } from "@parcours/sandbox-planche-model";

/** Le temps de la page ; remplacé dans les tests par une horloge simulée. */
export interface TempsPage {
  readonly maintenant: () => number;
  /** Appelle `suite` quand les tâches déjà en file sont faites. */
  readonly apresTaches: (suite: () => void) => void;
  /** Appelle `suite` à la prochaine image, avec l'heure de son début ; absent : la page ne dessine pas (tests, serveur). */
  readonly image?: (suite: (debut: number) => void) => void;
}

const tempsNavigateur = (): TempsPage => ({
  maintenant: () => performance.now(),
  apresTaches: (suite) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      suite();
    };
    port2.postMessage(null);
  },
  ...(typeof requestAnimationFrame === "function" ? { image: (suite: (debut: number) => void) => void requestAnimationFrame(suite) } : {}),
});

export interface CompteurOccupation {
  /** Fait un travail pour l'extension et compte sa durée, puis ce que la page fait à sa suite. */
  readonly occuper: <T>(travail: () => T) => T;
  /** Temps pris à la page dans la fenêtre glissante (ms). */
  readonly dansFenetre: () => number;
  /** Temps pris à la page depuis le début (ms). */
  readonly total: () => number;
  readonly bloque: () => boolean;
  /** Geste de la personne, et lui seul : le compteur repart de zéro. */
  readonly relancer: () => void;
  /** Ce qui arrête l'extension quand le plafond est atteint. */
  surPlafond: () => void;
}

/** Finesse de la fenêtre glissante. */
const CASES = 40;
/** Images mesurées après un travail : la première dessine, la seconde rattrape les effets de la première. */
const IMAGES = 2;

export function creerCompteurOccupation(o: { readonly plafondMs?: number; readonly fenetreMs?: number; readonly temps?: TempsPage } = {}): CompteurOccupation {
  const plafond = o.plafondMs ?? BORNES_EXTENSION.plafondOccupationMs;
  const dureeCase = (o.fenetreMs ?? BORNES_EXTENSION.fenetreOccupationMs) / CASES;
  const temps = o.temps ?? tempsNavigateur();
  let cases: { readonly rang: number; ms: number }[] = [];
  let total = 0;
  let bloque = false;
  /** Fin du dernier instant compté : deux mesures qui se recouvrent ne comptent qu'une fois. */
  let compteJusque = -Infinity;
  let profondeur = 0;
  let sondeTaches = false;
  let sondeImages = false;
  /** Images encore à mesurer ; un travail fait pendant la sonde en redemande. */
  let images = 0;

  const dansFenetre = () => {
    const rang = Math.floor(temps.maintenant() / dureeCase);
    cases = cases.filter((c) => c.rang > rang - CASES);
    return cases.reduce((somme, c) => somme + c.ms, 0);
  };
  const compter = (depuis: number) => {
    const fin = temps.maintenant();
    const ms = fin - Math.max(depuis, compteJusque);
    compteJusque = fin;
    if (ms <= 0) return;
    total += ms;
    const rang = Math.floor(fin / dureeCase);
    const derniere = cases[cases.length - 1];
    if (derniere?.rang === rang) derniere.ms += ms;
    else cases.push({ rang, ms });
    if (bloque || dansFenetre() <= plafond) return;
    bloque = true;
    compteur.surPlafond();
  };
  const sonder = () => {
    if (sondeTaches) return;
    sondeTaches = true;
    const depart = temps.maintenant();
    temps.apresTaches(() => {
      sondeTaches = false;
      compter(depart);
      if (sondeImages) return;
      sondeImages = true;
      suivante();
    });
  };
  const suivante = () => {
    if (images-- <= 0 || !temps.image) {
      sondeImages = false;
      return;
    }
    temps.image((debut) => {
      const arrivee = temps.maintenant();
      // Ce que cette image a déjà fait avant nous : son début ne peut précéder ce qui est déjà compté.
      compter(Math.min(debut, arrivee));
      temps.apresTaches(() => {
        compter(arrivee);
        suivante();
      });
    });
  };
  const compteur: CompteurOccupation = {
    occuper: (travail) => {
      const debut = temps.maintenant();
      profondeur++;
      try {
        return travail();
      } finally {
        if (--profondeur === 0) {
          images = IMAGES;
          compter(debut);
          sonder();
        }
      }
    },
    dansFenetre,
    total: () => total,
    bloque: () => bloque,
    relancer: () => {
      bloque = false;
      cases = [];
    },
    surPlafond: () => undefined,
  };
  return compteur;
}
