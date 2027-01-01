/**
 * Image d'un champ environnemental (SU-6c) calculée hors du fil principal : Compute Engine, lot B8.1 (CE-08, extension au
 * SIG). Traitement branché sur le protocole commun des Workers (`lib/calcul/protocole-worker.ts`, ADR-COMPUTE-01). La
 * même table sert au travailleur (`champ-image.worker.ts`) et à l'exécution directe sans Worker : même code, mêmes octets
 * que `imageGrille` (essais de caractérisation `champ-image-hors-fil.test.ts`).
 *
 * Entrée : la grille d'un pas en tableaux typés (lot B8.1-c) et les bornes de la couche ; sortie : l'image RGBA (ou null au niveau E0), dont
 * le tampon est transféré, jamais copié. Ni React ni DOM. Aucune donnée : la rampe reste une couleur d'interface.
 */
import type { Traitements } from "../../lib/calcul/protocole-worker";
import { imageGrille, imageGrilleTypee, type GrilleTypee, type Rampe } from "./champs-ops";

export const NATURE_CHAMP_IMAGE = "geodata.champ-image";
/** Version de l'algorithme de l'image (rampe, sens des lignes, projection, transparence) : à changer avec `imageGrille`. */
export const VERSION_CHAMP_IMAGE = "4";

/** Lot B8.1-c : la grille du pas arrive en tableaux typés (copie propre à la demande, tampons transférés). */
export interface DemandeChampImage {
  readonly grille: GrilleTypee;
  readonly bornes: { readonly min: number; readonly max: number };
  readonly rampe?: Rampe;
}

export type ImageChamp = NonNullable<ReturnType<typeof imageGrille>>;

export interface ReponseChampImage {
  readonly image: ImageChamp | null;
  /** Durée du calcul seul (ms), mesurée là où il tourne. */
  readonly ms: number;
}

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const dimension = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/** Contrôle de la grille typée reçue : dimensions entières, valeurs et masque typés à la taille de la grille. Null = acceptée. */
function motifGrille(g: unknown): string | null {
  if (!objet(g)) return "grille absente";
  if (!dimension(g.width) || !dimension(g.height)) return "dimensions invalides";
  const n = g.width * g.height;
  if (g.values !== null && (!(g.values instanceof Float64Array) || g.values.length !== n)) return "valeurs hors de la grille";
  if (g.mask !== null && (!(g.mask instanceof Uint8Array) || g.mask.length !== n)) return "masque hors de la grille";
  if (!Number.isFinite(g.y0) || !Number.isFinite(g.dy) || (g.dy as number) <= 0) return "latitudes invalides";
  return null;
}

/** Contrôle d'une demande (entrée du travailleur) : null = acceptée, sinon motif. */
export function motifDemandeChampImage(d: unknown): string | null {
  if (!objet(d) || !objet(d.bornes)) return "demande invalide";
  const { min, max } = d.bornes;
  if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max) || min > max) return "bornes invalides";
  const { rampe } = d;
  if (rampe !== undefined) {
    if (!Array.isArray(rampe) || rampe.length < 2 || rampe.length > 10) return "rampe invalide";
    for (const couleur of rampe) {
      if (!Array.isArray(couleur) || couleur.length !== 3) return "rampe invalide";
      for (const canal of couleur) {
        if (typeof canal !== "number" || !Number.isInteger(canal) || canal < 0 || canal > 255) return "rampe invalide";
      }
    }
  }
  return motifGrille(d.grille);
}

/** Contrôle d'une réponse (EX-063, niveau 2) : image RGBA aux dimensions annoncées, ou null. Null = acceptée. */
export function motifReponseChampImage(v: unknown): string | null {
  if (!objet(v) || typeof v.ms !== "number" || !Number.isFinite(v.ms)) return "réponse invalide";
  if (v.image === null) return null;
  const i = v.image;
  if (!objet(i) || !dimension(i.largeur) || !dimension(i.hauteur) || !(i.rgba instanceof Uint8ClampedArray)) return "image invalide";
  return i.rgba.length === i.largeur * i.hauteur * 4 ? null : "image hors de ses dimensions";
}

export const TRAITEMENTS_CHAMP_IMAGE: Traitements = {
  [NATURE_CHAMP_IMAGE]: {
    executer: (d: DemandeChampImage): ReponseChampImage => {
      const motif = motifDemandeChampImage(d);
      if (motif) throw new Error(`Image du champ refusée : ${motif}.`);
      const t0 = performance.now();
      const image = imageGrilleTypee(d.grille, d.bornes, d.rampe);
      return { image, ms: Math.round(performance.now() - t0) };
    },
    transfert: (r: ReponseChampImage): Transferable[] => (r.image ? [r.image.rgba.buffer] : []),
  },
};
