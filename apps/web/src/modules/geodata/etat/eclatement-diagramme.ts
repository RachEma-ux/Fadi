/** Durée de confort de l'aperçu. Les distances viennent du diagramme ou de la commande. */
export const DUREE_ECLATEMENT_MS = 220;

export function decalagesEclates(rangs: readonly number[], espacementM: number): number[] | null {
  if (!Number.isFinite(espacementM) || espacementM < 0 || rangs.some(r => !Number.isSafeInteger(r) || r < 0))
    return null;
  const decalages = rangs.map(rang => espacementM === 0 ? 0 : rang * espacementM);
  return decalages.every(Number.isFinite) ? decalages : null;
}

export interface HorlogeEclatement {
  maintenant(): number;
  demander(image: (instant: number) => void): number;
  annuler(image: number): void;
}

/** L'état suivi est celui de la dernière pose appliquée. Une demande plus
 * récente repart de cette pose et rend sans effet les images précédentes. */
export function animerEclatement(horloge: HorlogeEclatement, appliquer: (espacementM: number) => void) {
  let courantM = 0;
  let image: number | null = null;
  let generation = 0;
  let liberee = false;

  function annuler() {
    generation++;
    if (image !== null) horloge.annuler(image);
    image = null;
  }

  function avancer(espacementM: number) {
    if (espacementM === courantM) return;
    courantM = espacementM;
    appliquer(courantM);
  }

  return {
    fixer(espacementM: number, mouvementReduit: boolean): boolean {
      if (liberee || !Number.isFinite(espacementM) || espacementM < 0) return false;
      annuler();
      if (mouvementReduit || espacementM === courantM) {
        avancer(espacementM);
        return true;
      }

      const initialM = courantM;
      const debut = horloge.maintenant();
      const demande = generation;
      const suivre = (instant: number) => {
        if (liberee || demande !== generation) return;
        image = null;
        const t = Math.max(0, (instant - debut) / DUREE_ECLATEMENT_MS);
        if (t >= 1) {
          avancer(espacementM);
          return;
        }
        const lisse = t * t * (3 - 2 * t);
        avancer(initialM + (espacementM - initialM) * lisse);
        if (!liberee && demande === generation) image = horloge.demander(suivre);
      };
      image = horloge.demander(suivre);
      return true;
    },
    liberer() {
      liberee = true;
      annuler();
    },
  };
}
