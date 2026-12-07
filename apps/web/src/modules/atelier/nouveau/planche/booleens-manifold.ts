/**
 * Adaptateur manifold-3d (Apache-2.0, D-013, MO-4) pour les outils de solides du lot 6 : chargé À LA DEMANDE (jamais
 * au chemin d'ouverture), version épinglée dans `package.json`, synchrone une fois le module WASM initialisé.
 * Les maillages échangés sont ceux du noyau (`Maillage`, coordonnées monde) ; les identifiants de face d'origine
 * (`facesParTriangle`) sont transmis à manifold (`faceID`) et relus sur le résultat quand il les conserve.
 * Résultat déclaré « booléen de maillage » : jamais exact au sens B-Rep.
 */
import type { AdaptateurBooleens } from "@parcours/planche-model";
import { chargerManifold, memoriserSaufEchec, operationsBooleennes } from "../../../../lib/calcul/manifold";

let chargement: Promise<AdaptateurBooleens> | null = null;

/**
 * Charge manifold-3d (une seule fois pour la page, noyau partagé `lib/calcul/manifold.ts`, ADR-COMPUTE-01) et retourne
 * l'adaptateur synchrone.
 */
export function chargerBooleens(): Promise<AdaptateurBooleens> {
  // Après un échec de chargement, la demande suivante réessaie (noyau et adaptateur).
  return memoriserSaufEchec(() => chargement, (p) => { chargement = p; }, () => chargerManifold().then((M) => operationsBooleennes(M)));
}
