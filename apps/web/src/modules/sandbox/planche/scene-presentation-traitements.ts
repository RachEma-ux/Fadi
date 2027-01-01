/**
 * Scène de présentation (CPT-027) : préparation des deux versions et compression de leur géométrie, branchées sur le
 * protocole commun des Workers (`lib/calcul/protocole-worker.ts`, ADR-COMPUTE-01). La même table sert au travailleur et à
 * l'exécution directe sans Worker : même code, mêmes octets.
 */
import { preparerScenePresentation, preparerScenesAbords, type ChoixAbords, type GltfDecompose, type Id, type ImagesMatiere, type Modele, type ScenePresentation, type ScenesAbords } from "@parcours/sandbox-planche-model";
import type { Traitements } from "../../../lib/calcul/protocole-worker";
import { compresserScene } from "./scene-compression";

export const NATURE_SCENE = "planche.presentation.scene";
export const NATURE_ABORDS = "planche.presentation.abords";
export const NATURE_COMPRESSION = "planche.presentation.compression";

export interface DemandeScene { readonly modele: Modele; readonly nom: string; readonly images?: ReadonlyMap<Id, ImagesMatiere> }
/** Les deux versions d'une publication, avec et sans les abords du projet (X-360). */
export interface DemandeAbords extends DemandeScene { readonly choix: ChoixAbords }

/** Tampons propres à la valeur rendue, chacun une fois. */
const tampons = (...octets: Uint8Array[]): Transferable[] => [...new Set(octets.map((o) => o.buffer as ArrayBuffer))];

export const TRAITEMENTS_SCENE: Traitements = {
  [NATURE_SCENE]: {
    executer: (d: DemandeScene): ScenePresentation => preparerScenePresentation(d.modele, { nom: d.nom, ...(d.images ? { images: d.images } : {}) }),
    transfert: (s: ScenePresentation) => tampons(s.complete.bin, s.allegee.bin),
  },
  [NATURE_ABORDS]: {
    executer: (d: DemandeAbords): ScenesAbords => preparerScenesAbords(d.modele, d.choix, { nom: d.nom, ...(d.images ? { images: d.images } : {}) }),
    transfert: (s: ScenesAbords) => tampons(s.avec.complete.bin, s.avec.allegee.bin, ...(s.sans.ok ? [s.sans.scene.complete.bin, s.sans.scene.allegee.bin] : [])),
  },
  [NATURE_COMPRESSION]: {
    executer: (s: GltfDecompose): Promise<Uint8Array> => compresserScene(s),
    transfert: (o: Uint8Array) => tampons(o),
  },
};
