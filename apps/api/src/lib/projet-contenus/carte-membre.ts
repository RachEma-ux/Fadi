/**
 * Carte montrée aux membres d'un projet : l'adresse d'une vue GeoData qui ne porte que les couches publiques et leurs
 * versions. Ni cadrage, ni carte enregistrée, ni zone d'étude, ni couche privée n'y entrent : la position n'est pas
 * retirée de la vue, elle n'y est jamais mise.
 *
 * Une couche publique peut pourtant dire la position à elle seule quand son emprise se limite aux abords d'un lieu.
 * Elle est signalée à l'auteur avant de montrer, avec sa taille ; Fadi ne la retire pas de sa propre initiative.
 */
import { ecrireAdresseVue, validerComposition } from "@parcours/geodata-model";
import type { CouchePublique } from "./depot.js";

/** Côté (km) en deçà duquel l'emprise d'une couche est signalée : l'ordre de grandeur d'une commune. */
export const EMPRISE_SIGNALEE_KM = 25;
const KM_PAR_DEGRE = 111.32;

/** Plus grand côté de l'emprise, en km ; `null` si l'emprise n'est pas connue. */
export function etendueKm(c: CouchePublique): number | null {
  if (c.ouest === null || c.sud === null || c.est === null || c.nord === null) return null;
  const milieu = ((c.sud + c.nord) / 2) * (Math.PI / 180);
  return Math.max((c.nord - c.sud) * KM_PAR_DEGRE, (c.est - c.ouest) * KM_PAR_DEGRE * Math.cos(milieu));
}

export interface CarteMembre {
  /** Fragment de l'adresse `/geodata` ; `null` : aucune couche publique, la carte n'a rien à montrer. */
  readonly fragment: string | null;
  readonly publiques: readonly string[];
  readonly privees: number;
  /** Couches publiques qui révèlent un lieu : titre et étendue (km), `null` si l'emprise n'est pas connue. */
  readonly situees: readonly { readonly titre: string; readonly km: number | null }[];
}

export function composerCarteMembre(composition: unknown, publiques: readonly CouchePublique[]): CarteMembre | null {
  const v = validerComposition(composition);
  if (!v.ok) return null;
  const parCle = new Map(publiques.map((c) => [`${c.id}|${c.version}`, c]));
  const gardees = v.composition.couches.flatMap((c) => {
    const couche = parCle.get(`${c.coucheId}|${c.versionId}`);
    return couche ? [{ composee: c, couche }] : [];
  });
  const situees = gardees.map(({ couche }) => ({ titre: couche.titre, km: etendueKm(couche) })).filter((c) => c.km === null || c.km < EMPRISE_SIGNALEE_KM);
  return {
    fragment: gardees.length
      ? ecrireAdresseVue({ camera: null, carteId: null, indicateur: null, couches: gardees.map(({ composee: c }) => ({ coucheId: c.coucheId, versionId: c.versionId, visible: c.visible, regrouper: c.regrouper === true })) })
      : null,
    publiques: gardees.map(({ couche }) => couche.titre),
    privees: v.composition.couches.length - gardees.length,
    situees,
  };
}

/** Identifiants des couches citées par une composition rangée, à chercher parmi les couches publiques. */
export function couchesCitees(composition: unknown): string[] {
  const v = validerComposition(composition);
  return v.ok ? v.composition.couches.map((c) => c.coucheId) : [];
}
