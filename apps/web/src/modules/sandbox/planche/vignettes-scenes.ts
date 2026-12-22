type DemandeVignette = { id: string; revision: string };
type PlanifierVignette = (job: () => void) => () => void;

const planifierImage: PlanifierVignette = job => {
  const image = requestAnimationFrame(job);
  return () => cancelAnimationFrame(image);
};

/** Pause entre deux captures (ms) : la vue et le défilement répondent entre deux vignettes. */
export const PAUSE_VIGNETTES = 150;

/** Démarre après une pause, et attend encore tant que la personne tourne, déplace ou zoome la vue. */
export function planifierApresPause(occupee: () => boolean, pause = PAUSE_VIGNETTES): PlanifierVignette {
  return job => {
    let image: (() => void) | undefined;
    let minuterie: ReturnType<typeof setTimeout>;
    const attendre = () => {
      minuterie = setTimeout(() => {
        if (occupee()) attendre();
        else image = planifierImage(job);
      }, pause);
    };
    attendre();
    return () => {
      clearTimeout(minuterie);
      image?.();
    };
  };
}

/**
 * Sérialise les captures du moteur natif, avec un démarrage au plus par
 * image. Les blobs sont éphémères ; leur éventuelle URL appartient à l'UI.
 * Une capture déjà commencée n'est pas interrompue : sa réponse est ignorée
 * si la scène disparaît, si sa demande change ou si la file est annulée.
 */
export function creerFileVignettesScenes({
  capturer,
  publier,
  planifier = planifierImage,
}: {
  capturer: (id: string, revision: string) => Promise<Blob | null>;
  publier: (id: string, revision: string, blob: Blob | null) => void;
  planifier?: PlanifierVignette;
}) {
  const demandes = new Map<string, DemandeVignette>();
  const attente = new Map<string, DemandeVignette>();
  let annulerImage: (() => void) | undefined;
  let enCours = false;
  let disposee = false;

  function programmer() {
    if (disposee || enCours || annulerImage || !attente.size) return;
    annulerImage = planifier(() => {
      annulerImage = undefined;
      const prochaine = attente.values().next().value;
      if (!prochaine || disposee) return;
      attente.delete(prochaine.id);
      enCours = true;
      void executer(prochaine);
    });
  }

  async function executer(demande: DemandeVignette) {
    const { id, revision } = demande;
    try {
      let blob: Blob | null = null;
      try {
        blob = await capturer(id, revision);
      } catch {
        // Une capture indisponible ne bloque pas les suivantes.
      }
      if (demandes.get(id) === demande) publier(id, revision, blob);
    } finally {
      enCours = false;
      programmer();
    }
  }

  function annulerSiVide() {
    if (attente.size) return;
    annulerImage?.();
    annulerImage = undefined;
  }

  function annuler() {
    demandes.clear();
    attente.clear();
    annulerSiVide();
  }

  return {
    demander(id: string, revision: string, forcer = false) {
      if (disposee || (!forcer && demandes.get(id)?.revision === revision)) return;
      if (attente.get(id)?.revision === revision) return;
      const demande = { id, revision };
      demandes.set(id, demande);
      attente.set(id, demande);
      programmer();
    },
    oublier(id: string) {
      demandes.delete(id);
      attente.delete(id);
      annulerSiVide();
    },
    /** Retire une demande qui n'a pas commencé ; une capture en cours va au bout. */
    retirerAttente(id: string): boolean {
      if (!attente.has(id)) return false;
      demandes.delete(id);
      attente.delete(id);
      annulerSiVide();
      return true;
    },
    annuler,
    disposer() {
      disposee = true;
      annuler();
    },
  };
}
