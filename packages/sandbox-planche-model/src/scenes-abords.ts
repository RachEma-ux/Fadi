/**
 * X-360 : les deux versions d'une présentation composées à la publication (maquette visée le 25.12.2026).
 *
 * - « avec abords » : la scène préparée avec le terrain et les voisins choisis ; si les abords font dépasser le budget de
 *   la version allégée (téléphone) alors que la scène sans eux le tient, l'allégée part sans eux, et le rapport le dit.
 *   La version complète les garde toujours.
 * - « sans abords » : la scène préparée sans abords, puis sans aucun objet situé (`sceneSansSitues`) ; refusée avec son
 *   motif si elle ne se laisse pas filtrer.
 *
 * Pur : ni DOM ni Three.js. Même modèle et même choix, mêmes octets.
 */
import type { Modele } from "./geometrie-libre.js";
import { type ChoixAbords, type CreditAbord, creditsChoisis, etatAbords } from "./abords-presentation.js";
import { type CopieRefusee } from "./copie-sans-position.js";
import { sceneSansSitues } from "./presentation-sans-position.js";
import { BUDGET_TRIANGLES_ALLEGEE, glbDeScene, type GltfDecompose, preparerScenePresentation, type ScenePresentation } from "./scene-presentation.js";

export const SANS_ABORDS: ChoixAbords = { terrain: false, voisins: false };

export interface RapportAbords {
  readonly trianglesAllegeeAvec: number;
  readonly trianglesAllegeeSans: number;
  readonly budget: number;
  /** Les abords dépassaient le budget de l'allégée : elle part sans eux (la complète les garde). */
  readonly horsAllegee: boolean;
}

/** La scène ne porte aucun nœud marqué situé (`extras.situe`) ni racine d'abords. */
export function sceneSansObjetSitue(s: GltfDecompose): boolean {
  const noeuds = (s.json["nodes"] ?? []) as { extras?: { situe?: unknown; fadi?: { abords?: unknown } } }[];
  return !noeuds.some((n) => n.extras?.situe === true || n.extras?.fadi?.abords === true);
}

export const presentationSansObjetSitue = (s: ScenePresentation): boolean => sceneSansObjetSitue(s.complete) && sceneSansObjetSitue(s.allegee);

export interface ScenesAbords {
  /** Aucun contenu situé : la version « sans abords » n'est pas rangée (la marque suffit). */
  readonly aucunSitue: boolean;
  readonly avec: ScenePresentation;
  readonly sans: { readonly ok: true; readonly scene: ScenePresentation } | CopieRefusee;
  readonly credits: readonly CreditAbord[];
  readonly rapport: RapportAbords;
}

export function preparerScenesAbords(m: Modele, choix: ChoixAbords, o: Omit<NonNullable<Parameters<typeof preparerScenePresentation>[1]>, "abords"> = {}): ScenesAbords {
  const budget = o.budget ?? BUDGET_TRIANGLES_ALLEGEE;
  const avecBrut = preparerScenePresentation(m, { ...o, abords: choix });
  const sansBrut = preparerScenePresentation(m, { ...o, abords: SANS_ABORDS });
  const horsAllegee = !avecBrut.rapport.budgetAtteint && sansBrut.rapport.budgetAtteint;
  const avec: ScenePresentation = horsAllegee
    ? { ...avecBrut, allegee: sansBrut.allegee, rapport: { ...avecBrut.rapport, trianglesAllegee: sansBrut.rapport.trianglesAllegee, ecartAllegee: sansBrut.rapport.ecartAllegee, maillagesGardes: sansBrut.rapport.maillagesGardes, budgetAtteint: true } }
    : avecBrut;
  const complete = sceneSansSitues(glbDeScene(sansBrut.complete));
  const allegee = complete.ok ? sceneSansSitues(glbDeScene(sansBrut.allegee)) : complete;
  const sans = complete.ok && allegee.ok ? { ok: true as const, scene: { ...sansBrut, complete: complete.scene, allegee: allegee.scene } } : (!complete.ok ? complete : (allegee as CopieRefusee));
  return {
    aucunSitue: presentationSansObjetSitue(avecBrut),
    avec,
    sans,
    credits: creditsChoisis(etatAbords(m), choix),
    rapport: { trianglesAllegeeAvec: avecBrut.rapport.trianglesAllegee, trianglesAllegeeSans: sansBrut.rapport.trianglesAllegee, budget, horsAllegee },
  };
}
