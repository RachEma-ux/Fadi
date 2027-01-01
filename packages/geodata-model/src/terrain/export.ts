/**
 * Export d'un relief (GWS-409) : emprise ramenée au relief, budget de points et motifs d'échec dits à l'écran. Logique
 * pure, partagée par le serveur et l'écran.
 */
import { espacementMetrique } from "./analyse.js";

export type EmpriseExport = readonly [number, number, number, number];

/** Au plus 25 millions de points dans un GeoTIFF exporté. */
export const LIMITE_POINTS_EXPORT = 25_000_000;
/** Fond mondial lu à la demande : chaque cellule exportée vient de la source distante, dont le budget est partagé (GWS-448). */
export const LIMITE_POINTS_EXPORT_DISTANT = 4_000_000;

export interface MesureExport {
  /** Emprise demandée, ramenée à celle du relief (degrés WGS 84). */
  readonly emprise: EmpriseExport;
  readonly largeurM: number;
  readonly hauteurM: number;
  /** Plus grande surface exportable au pas du relief (km²). */
  readonly limiteKm2: number;
}

/** Partie de l'emprise que le relief couvre, avec sa mesure ; `null` si elles ne se touchent pas. */
export function mesurerExport(demandee: EmpriseExport, relief: EmpriseExport, pasM: number, limitePoints: number = LIMITE_POINTS_EXPORT): MesureExport | null {
  const emprise: EmpriseExport = [Math.max(demandee[0], relief[0]), Math.max(demandee[1], relief[1]), Math.min(demandee[2], relief[2]), Math.min(demandee[3], relief[3])];
  if (!(emprise[2] > emprise[0] && emprise[3] > emprise[1])) return null;
  const degre = espacementMetrique((emprise[1] + emprise[3]) / 2, 1, 1);
  return { emprise, largeurM: (emprise[2] - emprise[0]) * degre.pasX, hauteurM: (emprise[3] - emprise[1]) * degre.pasY, limiteKm2: (limitePoints * pasM * pasM) / 1e6 };
}

export const exportTropGrand = (m: MesureExport): boolean => (m.largeurM * m.hauteurM) / 1e6 > m.limiteKm2;

/** Ce qu'un export en échec dit à la personne, avec le geste à faire quand il y en a un. */
export const MOTIFS_ECHEC_EXPORT = Object.freeze({
  "aucune-courbe": "Aucune courbe de niveau dans cette emprise : agrandissez-la ou choisissez une équidistance plus petite.",
  "relief-retire": "Ce relief n'est plus publié : affichez la version en cours, puis préparez l'export de nouveau.",
  "droit-retire": "Les droits de ce relief ne permettent plus l'export.",
  "source-indisponible": "Le fond mondial n'a pas répondu : préparez l'export de nouveau plus tard.",
  "site-prive": "Un site privé est actif : le fond mondial n'est pas lu, rien n'est exporté. Un relief importé reste exportable.",
  "sans-valeur": "Le fond mondial n'a aucune altitude dans cette emprise : rien à exporter.",
  "pas-differents": "Le fond mondial change de pas dans cette emprise : choisissez une emprise d'un seul côté de la limite, ou exportez les courbes.",
  "interrompu": "La préparation a été interrompue plusieurs fois : préparez l'export de nouveau.",
  "inconnu": "La préparation a échoué. Rien n'a été produit : préparez l'export de nouveau ou réduisez l'emprise.",
} as const);

/** Motif gardé en base rendu lisible ; un message technique n'est jamais montré. */
export function motifEchecExport(garde: string | null): string | null {
  if (garde === null) return null;
  if ((Object.values(MOTIFS_ECHEC_EXPORT) as string[]).includes(garde)) return garde;
  return garde.startsWith("Abandonné après") ? MOTIFS_ECHEC_EXPORT.interrompu : MOTIFS_ECHEC_EXPORT.inconnu;
}
