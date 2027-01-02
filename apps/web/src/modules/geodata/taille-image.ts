/**
 * GEO-105 (X01) · Taille choisie de l'image exportée, calcul pur.
 *
 * Le fichier fait exactement la largeur et la hauteur demandées, colonne de légende et attributions comprises. La carte est
 * redessinée à la taille qui lui reste, au même centre et au même zoom, avec assez de surface pour que toute la vue
 * affichée y figure : rien n'est étiré ni rogné. Une légende qui ne tient pas refuse la taille, avec la hauteur nécessaire.
 */
export interface TailleImage { readonly largeur: number; readonly hauteur: number }

export const TAILLES_IMAGE: readonly TailleImage[] = [{ largeur: 1920, hauteur: 1080 }, { largeur: 2560, hauteur: 1440 }, { largeur: 3840, hauteur: 2160 }];
/** Bornes de chaque côté, en pixels : en dessous la légende n'est plus lisible, au-delà les navigateurs refusent l'image. */
export const COTE_IMAGE_MIN = 480;
export const COTE_IMAGE_MAX = 8000;
/** Colonne de légende, en pixels à l'échelle 1 (textes de 11 à 15 pixels). */
export const LARGEUR_LEGENDE = 300;

export const tailleImageValide = (t: TailleImage): boolean =>
  [t.largeur, t.hauteur].every((c) => Number.isInteger(c) && c >= COTE_IMAGE_MIN && c <= COTE_IMAGE_MAX);

export interface CadreImage {
  /** Échelle des textes et de la légende. */
  readonly textes: number;
  /** Place de la carte dans l'image, en pixels de l'image. */
  readonly largeur: number;
  readonly hauteur: number;
  /** Taille à donner au conteneur de la carte (pixels CSS entiers) et pixels de l'image par pixel CSS. */
  readonly conteneur: TailleImage;
  readonly densite: number;
}

/**
 * Cadre de la carte dans une image de taille donnée. `bas` et `legende` donnent, pour une échelle de texte, la hauteur
 * de la bande des attributions et celle de la légende, en pixels de l'image.
 */
export function cadrerImage(taille: TailleImage, vue: TailleImage, bas: (textes: number) => number, legende: (textes: number) => number): CadreImage | { readonly hauteurMin: number } {
  // Textes à la mesure de l'image, jamais plus petits qu'à l'écran ; ramenés à leur taille normale si la légende est longue.
  const voulue = Math.max(1, Math.min(taille.largeur / 1280, taille.hauteur / 720));
  const textes = [voulue, 1].find((t) => Math.ceil(bas(t)) + Math.ceil(legende(t)) <= taille.hauteur);
  if (textes === undefined) return { hauteurMin: Math.ceil(bas(1)) + Math.ceil(legende(1)) };
  const largeur = taille.largeur - Math.round(LARGEUR_LEGENDE * textes);
  const hauteur = taille.hauteur - Math.ceil(bas(textes));
  const densite = Math.min(largeur / vue.largeur, hauteur / vue.hauteur);
  return {
    textes, largeur, hauteur, densite,
    // Arrondi au-dessus : le surplus, inférieur à un pixel CSS, est partagé entre les deux bords au dessin.
    conteneur: { largeur: Math.ceil(largeur / densite - 1e-6), hauteur: Math.ceil(hauteur / densite - 1e-6) },
  };
}
