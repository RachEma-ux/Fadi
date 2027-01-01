/**
 * Scène de présentation hors du fil principal (CPT-027). Panneau, lecteur et publication partagent un travailleur, créé à
 * la première demande.
 *
 * Résultats gardés : la scène du dernier dessin demandé (même modèle, même nom) et la compression d'une version se
 * calculent une fois. Un modèle de la Planche ne change jamais sur place, chaque pas en crée un autre : son identité vaut
 * sa révision. Une seule scène est gardée, sinon l'historique d'annulation les garderait toutes. Un échec n'est jamais gardé.
 */
import type { ChoixAbords, GltfDecompose, Id, ImagesMatiere, Modele, ScenePresentation, ScenesAbords } from "@parcours/sandbox-planche-model";
import { HoteWorker } from "../../../lib/calcul/hote-worker";
import { executerDirectement } from "../../../lib/calcul/protocole-worker";
import { NATURE_ABORDS, NATURE_COMPRESSION, NATURE_SCENE, TRAITEMENTS_SCENE, type DemandeAbords, type DemandeScene } from "./scene-presentation-traitements";

/** Borne de sûreté choisie par Fadi, pas une mesure. */
export const DELAI_SCENE_MS = 120_000;

export interface PreparateurScene {
  /** `images` : images des matières, préparées par la page (elles demandent son canevas). */
  scene(m: Modele, nom: string, images?: ReadonlyMap<Id, ImagesMatiere>): Promise<ScenePresentation>;
  /** Les deux versions d'une publication, avec et sans les abords : celles du dernier dessin et du dernier choix sont gardées. */
  abords(m: Modele, choix: ChoixAbords, nom: string, images?: ReadonlyMap<Id, ImagesMatiere>): Promise<ScenesAbords>;
  /** .glb à géométrie compressée (meshopt) d'une version de la scène. */
  compresser(s: GltfDecompose): Promise<Uint8Array>;
}

export function creerPreparateurScene(hote: Pick<HoteWorker, "demander">): PreparateurScene {
  let gardee: { m: Modele; nom: string; scene: Promise<ScenePresentation> } | null = null;
  let abordsGardes: { m: Modele; nom: string; choix: ChoixAbords; scenes: Promise<ScenesAbords> } | null = null;
  const compressees = new WeakMap<GltfDecompose, Promise<Uint8Array>>();
  return {
    scene(m, nom, images) {
      if (gardee?.m === m && gardee.nom === nom) return gardee.scene;
      const scene = hote.demander<ScenePresentation>(NATURE_SCENE, { modele: m, nom, ...(images ? { images } : {}) } satisfies DemandeScene, { chargeImmuable: true });
      const entree = { m, nom, scene };
      gardee = entree;
      scene.catch(() => { if (gardee === entree) gardee = null; });
      return scene;
    },
    abords(m, choix, nom, images) {
      const g = abordsGardes;
      if (g?.m === m && g.nom === nom && g.choix.terrain === choix.terrain && g.choix.voisins === choix.voisins) return g.scenes;
      const scenes = hote.demander<ScenesAbords>(NATURE_ABORDS, { modele: m, nom, choix, ...(images ? { images } : {}) } satisfies DemandeAbords, { chargeImmuable: true });
      const entree = { m, nom, choix, scenes };
      abordsGardes = entree;
      scenes.catch(() => { if (abordsGardes === entree) abordsGardes = null; });
      return scenes;
    },
    compresser(s) {
      const faits = compressees.get(s);
      if (faits) return faits;
      const octets = hote.demander<Uint8Array>(NATURE_COMPRESSION, s, { chargeImmuable: true });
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
