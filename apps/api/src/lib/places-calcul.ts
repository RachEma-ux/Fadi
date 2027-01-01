/**
 * Calculs simultanés de l'API, toutes files réunies : lecture de fichiers, métrés et émissions de documents (`lecture-a-part.ts`), contenus de
 * projet (`projet-contenus/lecture-isolee.ts`), triangulation des calques (`geodata/triangulation-isolee.ts`), solides exacts
 * (`noyau-exact.ts`). Chaque file garde sa propre borne ; ce compte commun évite que leurs calculs, ensemble, prennent
 * le processeur de l'API.
 */

/** Borne de sûreté choisie par Fadi, pas une mesure. Chaque file ne passe qu'un calcul à la fois : une autre garde une place à côté. */
export const PLACES_CALCUL = 2;
/** Attente d'une place au plus ; au-delà, la demande est à refaire. Au-dessus de ce que durent les calculs placés devant. */
export const ATTENTE_PLACE_MS = 60_000;

export interface OptionsPlace {
  readonly signal?: AbortSignal | undefined;
  readonly attenteMs?: number | undefined;
  /** Calcul de quelques secondes au plus, dont l'échéance court déjà : il n'attend pas, mais les autres l'attendent. */
  readonly sansAttendre?: boolean | undefined;
}

let prises = 0;
const attente: (() => void)[] = [];

/**
 * Fait un calcul dès qu'une place est libre, dans l'ordre des demandes, tout de suite s'il y en a une. La place est
 * rendue quelle que soit l'issue. `null` : demande abandonnée ou attente trop longue, le calcul n'a pas commencé.
 */
export function avecPlaceDeCalcul<T>(faire: () => Promise<T>, o: OptionsPlace = {}): Promise<T | null> {
  if (o.signal?.aborted) return Promise.resolve(null);
  const jouer = async (): Promise<T> => {
    prises += 1;
    try {
      return await faire();
    } finally {
      prises -= 1;
      while (attente.length && prises < PLACES_CALCUL) attente.shift()!();
    }
  };
  if (o.sansAttendre || prises < PLACES_CALCUL) return jouer();
  return new Promise((resolve) => {
    const cesser = () => {
      clearTimeout(minuterie);
      o.signal?.removeEventListener("abort", renoncer);
    };
    const entrer = () => {
      cesser();
      resolve(jouer());
    };
    const renoncer = () => {
      cesser();
      attente.splice(attente.indexOf(entrer), 1);
      resolve(null);
    };
    const minuterie = setTimeout(renoncer, o.attenteMs ?? ATTENTE_PLACE_MS);
    o.signal?.addEventListener("abort", renoncer, { once: true });
    attente.push(entrer);
  });
}

/** Calculs en cours et en attente. */
export const occupationCalcul = () => ({ enCours: prises, enAttente: attente.length });
