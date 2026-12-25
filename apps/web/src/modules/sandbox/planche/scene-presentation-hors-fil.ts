/**
 * Scène de présentation hors du fil principal (CPT-027). Panneau, lecteur et publication partagent un travailleur, créé à
 * la première demande.
 *
 * Résultats gardés : la scène d'un dessin (même modèle, même nom) et la compression d'une version se calculent une fois.
 * Un modèle de la Planche ne change jamais sur place, chaque pas en crée un autre : son identité vaut sa révision. Les
 * clés sont faibles, un dessin abandonné libère sa scène. Un échec n'est jamais gardé.
 */
import type { GltfDecompose, Modele, ScenePresentation } from "@parcours/sandbox-planche-model";
import { HoteWorker } from "../../../lib/calcul/hote-worker";
import { executerDirectement } from "../../../lib/calcul/protocole-worker";
import { NATURE_COMPRESSION, NATURE_SCENE, TRAITEMENTS_SCENE, type DemandeScene } from "./scene-presentation-traitements";

/** Borne de sûreté choisie par Fadi, pas une mesure. */
export const DELAI_SCENE_MS = 120_000;

export interface PreparateurScene {
  scene(m: Modele, nom: string): Promise<ScenePresentation>;
  /** .glb à géométrie compressée (meshopt) d'une version de la scène. */
  compresser(s: GltfDecompose): Promise<Uint8Array>;
}

export function creerPreparateurScene(hote: Pick<HoteWorker, "demander">): PreparateurScene {
  const scenes = new WeakMap<Modele, { nom: string; scene: Promise<ScenePresentation> }>();
  const compressees = new WeakMap<GltfDecompose, Promise<Uint8Array>>();
  return {
    scene(m, nom) {
      const gardee = scenes.get(m);
      if (gardee?.nom === nom) return gardee.scene;
      const scene = hote.demander<ScenePresentation>(NATURE_SCENE, { modele: m, nom } satisfies DemandeScene);
      const entree = { nom, scene };
      scenes.set(m, entree);
      scene.catch(() => { if (scenes.get(m) === entree) scenes.delete(m); });
      return scene;
    },
    compresser(s) {
      const gardee = compressees.get(s);
      if (gardee) return gardee;
      const octets = hote.demander<Uint8Array>(NATURE_COMPRESSION, s);
      compressees.set(s, octets);
      octets.catch(() => { compressees.delete(s); });
      return octets;
    },
  };
}

export const sceneHorsFil = creerPreparateurScene(new HoteWorker({
  creer: () => new Worker(new URL("./scene-presentation.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-scene" }),
  delaiMs: DELAI_SCENE_MS,
  direct: executerDirectement(TRAITEMENTS_SCENE),
}));
