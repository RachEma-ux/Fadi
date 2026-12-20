/**
 * Image d'un champ environnemental (SU-6c) calculée hors du fil principal : Compute Engine, lot B8.1 (CE-08, extension au
 * SIG). Traitement branché sur le protocole commun des Workers (`lib/calcul/protocole-worker.ts`, ADR-COMPUTE-01). La
 * même table sert au travailleur (`champ-image.worker.ts`) et à l'exécution directe sans Worker : même code, mêmes octets
 * que `imageGrille` (essais de caractérisation `champ-image-hors-fil.test.ts`).
 *
 * Entrée : un pas tel que servi par l'API et les bornes de la couche ; sortie : l'image RGBA (ou null au niveau E0), dont
 * le tampon est transféré, jamais copié. Ni React ni DOM. Aucune donnée : la rampe reste une couleur d'interface.
 */
import type { Traitements } from "../../lib/calcul/protocole-worker";
import { grilleDuPas, imageGrille } from "./champs-ops";
import type { PasServi } from "./client";

export const NATURE_CHAMP_IMAGE = "geodata.champ-image";
/** Version de l'algorithme de l'image (rampe, sens des lignes, transparence) : à changer avec `imageGrille`. */
export const VERSION_CHAMP_IMAGE = "1";

export interface DemandeChampImage {
  readonly pas: PasServi;
  readonly bornes: { readonly min: number; readonly max: number };
}

export type ImageChamp = NonNullable<ReturnType<typeof imageGrille>>;

export interface ReponseChampImage {
  readonly image: ImageChamp | null;
  /** Durée du calcul seul (ms), mesurée là où il tourne. */
  readonly ms: number;
}

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const dimension = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/** Contrôle de la grille reçue : dimensions entières, valeurs et masque à la taille de la grille. Null = acceptée. */
function motifGrille(g: unknown): string | null {
  if (!objet(g)) return "grille absente";
  if (!dimension(g.width) || !dimension(g.height)) return "dimensions invalides";
  const n = g.width * g.height;
  if (g.values !== null && (!Array.isArray(g.values) || g.values.length !== n)) return "valeurs hors de la grille";
  if (g.mask !== undefined && g.mask !== null && (!Array.isArray(g.mask) || g.mask.length !== n)) return "masque hors de la grille";
  return null;
}

/** Contrôle d'une demande (entrée du travailleur) : null = acceptée, sinon motif. */
export function motifDemandeChampImage(d: unknown): string | null {
  if (!objet(d) || !objet(d.pas) || !objet(d.bornes)) return "demande invalide";
  const { min, max } = d.bornes;
  if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max) || min > max) return "bornes invalides";
  return "grille" in d.pas ? motifGrille(d.pas.grille) : (motifGrille(d.pas.u) ?? motifGrille(d.pas.v));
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
      const image = imageGrille(grilleDuPas(d.pas), d.bornes);
      return { image, ms: Math.round(performance.now() - t0) };
    },
    transfert: (r: ReponseChampImage): Transferable[] => (r.image ? [r.image.rgba.buffer] : []),
  },
};
