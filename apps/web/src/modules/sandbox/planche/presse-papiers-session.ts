/**
 * Dessiner à plusieurs : le serveur renumérote un objet créé ici quand d'autres en ont créé un avant lui. Le numéro d'avant
 * désigne alors l'objet d'une autre personne. La copie en attente et la sélection suivent l'objet, jamais le numéro.
 */
import { numeroSuivi, renumeroterPlages, type Modele, type PlageRenumerotee } from "@parcours/sandbox-planche-model";

/** `autreDessin` : les numéros de la copie ne désignent plus les objets du dessin affiché ; seul le contenu copié compte. */
export interface PressePapiers {
  readonly ids: readonly string[];
  readonly dans: string | undefined;
  readonly source: Modele;
  readonly autreDessin?: true;
}

/** Copie en attente quand un dessin enregistré par la session remplace celui de l'écran. */
export function suivrePressePapiers(pp: PressePapiers, plages: readonly PlageRenumerotee[]): PressePapiers {
  const siennes = plages.filter((p) => pp.source.prochainId > p.de);
  if (pp.autreDessin || !siennes.length) return pp;
  // Une création refusée n'a pas de numéro enregistré : la copie garde son propre contenu.
  if (siennes.some((p) => p.decalage === null)) return { ...pp, autreDessin: true };
  return {
    ids: pp.ids.map((id) => numeroSuivi(id, siennes) ?? id),
    dans: pp.dans === undefined ? undefined : numeroSuivi(pp.dans, siennes) ?? pp.dans,
    source: renumeroterPlages(pp.source, siennes),
  };
}

/** Objets choisis à l'écran : ceux d'une création refusée ne le sont plus. */
export const suivreSelection = (ids: readonly string[], plages: readonly PlageRenumerotee[]): readonly string[] =>
  plages.length ? ids.flatMap((id) => numeroSuivi(id, plages) ?? []) : ids;
