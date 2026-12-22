import { type Modele, type Scene, appliquerEtatScene } from "@parcours/sandbox-planche-model";

/** Même contenu ; les parties partagées entre deux versions du dessin ne sont pas parcourues. */
function memeContenu(a: unknown, b: unknown, saufCles: ReadonlySet<string> | null = null): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  for (const cle of new Set([...Object.keys(x), ...Object.keys(y)])) if (!saufCles?.has(cle) && !memeContenu(x[cle], y[cle])) return false;
  return true;
}

/** Ce qu'une vignette ne montre jamais : la liste des scènes, les feuilles et la présentation. Tout le reste compte. */
const HORS_IMAGE = new Set(["scenes", "reglages", "feuilles", "planDeVol", "parcoursVisite", "presentation"]);
const REGLAGES_HORS_IMAGE = new Set(["dossiersScenes"]);

/** Les deux versions donnent-elles la même image ? Une version relue du serveur est un autre objet au même contenu. */
export function memeDessin(a: Modele, b: Modele): boolean {
  return a === b || (memeContenu(a.racine, b.racine) && memeContenu(a.definitions, b.definitions)
    && memeContenu(a.annotations ?? {}, b.annotations ?? {}, HORS_IMAGE)
    && memeContenu(a.annotations?.reglages ?? {}, b.annotations?.reglages ?? {}, REGLAGES_HORS_IMAGE));
}

/** Le même, une fois posé l'état de la scène (balises, coupes, objets masqués) : choisir une scène ne périme pas les autres. */
export const memeDessinPourScene = (a: Modele, b: Modele, scene: Scene): boolean =>
  a === b || memeDessin(scene.etat ? appliquerEtatScene(a, scene.etat) : a, scene.etat ? appliquerEtatScene(b, scene.etat) : b);
