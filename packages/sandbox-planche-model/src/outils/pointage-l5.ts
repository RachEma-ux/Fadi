/**
 * Cas 2 du catalogue, lot 5 (n° 110) — Course solaire depuis un point : un clic dans la vue donne le point
 * d'observation (accroché comme pour les autres outils) ; l'interface trace alors la course solaire et les masques
 * formés par les objets de la Planche. Rien n'est modifié ; l'outil marche aussi en consultation.
 */
import { machinePointage } from "./pointage-l8.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { intersectionPlanDeTravail } from "../reperes.js";
import { contexteSaisie, mesures } from "./commun-formes.js";
import { vueModif } from "./commun-modif.js";
import type { MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_COURSE_SOLAIRE = "pointage-course-solaire";
export const CONSIGNES_COURSE_SOLAIRE = ["Course solaire : cliquez le point d'observation (une fenêtre, un jardin) ; les objets de la Planche forment les masques."] as const;

export const MACHINE_COURSE_SOLAIRE = machinePointage(ID_COURSE_SOLAIRE, {
  consignes: () => CONSIGNES_COURSE_SOLAIRE,
  fin: (pts) => ({ etat: { points: [], inference: null, erreur: null }, pointObserve: pts[0]!, outil: "selection" }),
});

/**
 * Famille F17 « Analyses », lot 2 : rayon du diagramme solaire 3D réglé dans la vue. On glisse la poignée (ou on clique
 * un point) : le rayon est la distance horizontale du point de base au point visé sur le plan du sol ; on peut aussi le
 * taper dans Mesures. Affichage seul : rien n'est modifié, l'outil marche aussi en consultation.
 */
export const ID_DIAGRAMME_SOLAIRE = "pointage-diagramme-solaire";
export const CONSIGNES_DIAGRAMME_SOLAIRE = ["Diagramme solaire 3D : glissez la poignée bleue pour régler le rayon (ou tapez-le dans Mesures). Affichage seul, le modèle n'est pas modifié."] as const;

export interface EtatDiagrammeSolaire {
  readonly glisse: boolean;
  readonly erreur: string | null;
}

const SOL = { origine: { x: 0, y: 0, z: 0 }, normale: { x: 0, y: 0, z: 1 } } as const;
const rayonVise = (r: Rayon): number | null => {
  const p = intersectionPlanDeTravail(r.origine, r.direction, SOL);
  return p ? Math.hypot(p.x, p.y) : null;
};

export const MACHINE_DIAGRAMME_SOLAIRE: MachineOutil<EtatDiagrammeSolaire> = {
  id: ID_DIAGRAMME_SOLAIRE,
  initial: () => ({ glisse: false, erreur: null }),
  traiter(etat, ev, ctx): Transition<EtatDiagrammeSolaire> {
    switch (ev.genre) {
      case "appui":
      case "glisser":
      case "clic": {
        if (ev.genre === "glisser" && !etat.glisse) return { etat };
        const r = rayonVise(ev.rayon);
        const glisse = ev.genre !== "clic";
        return r === null ? { etat: { glisse, erreur: null } } : { etat: { glisse, erreur: null }, rayonDiagrammeSolaire: r };
      }
      case "relache":
        return { etat: { ...etat, glisse: false } };
      case "saisie": {
        const res = analyserSaisie(ev.texte, contexteSaisie("longueur", ctx));
        if (res.genre !== "longueur") return { etat: { ...etat, erreur: res.genre === "erreur" ? res.message : `Saisie « ${ev.texte} » non reconnue.` } };
        return { etat: { glisse: false, erreur: null }, rayonDiagrammeSolaire: Math.abs(res.valeur) };
      }
      case "echap":
        return { etat: { glisse: false, erreur: null }, outil: "selection" };
      default:
        return { etat };
    }
  },
  vue(etat, ctx): VueOutil {
    return vueModif({ consigne: CONSIGNES_DIAGRAMME_SOLAIRE[0], mesures: mesures("Rayon", "", contexteSaisie("longueur", ctx)), ctx, erreur: etat.erreur });
  },
};

/**
 * Famille F17 « Analyses », socle 0 : pas de la grille d'analyse réglé dans la vue. On glisse la poignée bleue (ou on
 * clique) : l'interface coupe le rayon par le plan de la première face choisie, le pas est la distance au premier point
 * de la grille ; on peut aussi le taper dans Mesures. Affichage seul : rien n'est modifié.
 */
export const ID_PAS_GRILLE = "pointage-pas-grille";
export const CONSIGNES_PAS_GRILLE = ["Heures d'ensoleillement : glissez la poignée bleue pour régler le pas de la grille (ou tapez-le dans Mesures). Échap pour finir."] as const;
export const MACHINE_PAS_GRILLE: MachineOutil<EtatDiagrammeSolaire> = {
  id: ID_PAS_GRILLE,
  initial: () => ({ glisse: false, erreur: null }),
  traiter(etat, ev, ctx): Transition<EtatDiagrammeSolaire> {
    switch (ev.genre) {
      case "appui":
      case "glisser":
      case "clic": {
        if (ev.genre === "glisser" && !etat.glisse) return { etat };
        return { etat: { glisse: ev.genre !== "clic", erreur: null }, rayonPasGrille: ev.rayon };
      }
      case "relache":
        return { etat: { ...etat, glisse: false } };
      case "saisie": {
        const res = analyserSaisie(ev.texte, contexteSaisie("longueur", ctx));
        if (res.genre !== "longueur") return { etat: { ...etat, erreur: res.genre === "erreur" ? res.message : `Saisie « ${ev.texte} » non reconnue.` } };
        return { etat: { glisse: false, erreur: null }, pasGrille: Math.abs(res.valeur) };
      }
      case "echap":
        return { etat: { glisse: false, erreur: null }, outil: "selection" };
      default:
        return { etat };
    }
  },
  vue(etat, ctx): VueOutil {
    return vueModif({ consigne: CONSIGNES_PAS_GRILLE[0], mesures: mesures("Pas", "", contexteSaisie("longueur", ctx)), ctx, erreur: etat.erreur });
  },
};
/**
 * F06, lot 1 — Cote d'aplatissement du fond DAO relevée sur un point : un clic dans la vue (accroché comme pour les autres
 * outils) donne le point ; le panneau Contrôle en tire la cote, puis l'outil précédent revient. Rien n'est modifié.
 */
export const ID_COTE_FOND_DAO = "pointage-cote-fond-dao";
export const CONSIGNES_COTE_FOND_DAO = ["Cote d'aplatissement : cliquez un point ; sa cote sera celle du fond DAO."] as const;

export const MACHINE_COTE_FOND_DAO = machinePointage(ID_COTE_FOND_DAO, {
  consignes: () => CONSIGNES_COTE_FOND_DAO,
  fin: (pts) => ({ etat: { points: [], inference: null, erreur: null }, pointDesigne: pts[0]!, outilPrecedent: true }),
});
