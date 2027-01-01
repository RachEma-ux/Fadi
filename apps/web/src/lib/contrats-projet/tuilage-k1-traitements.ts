import { PLAFOND_POINTS_TERRAIN_SITE } from "@parcours/sandbox-planche-model";
import type { Traitements } from "../calcul/protocole-worker";
import { maillerTerrain, type DemandeTuilageTerrain, type ResultatTuilageTerrain } from "../moteur-3d/terrain-multiechelle";
import type { RepereK1, TerrainK1 } from "./contrat-geodata-k1";
import { grilleDuRecuK1, type RecuTerrainNumeriqueK1 } from "./recu-terrain-k1";

export const NATURE_TUILAGE_K1 = "tuilage-k1";

export interface ChargeTuilageK1 {
  readonly repere: RepereK1;
  readonly terrain: TerrainK1;
  readonly recu: RecuTerrainNumeriqueK1;
  readonly demande: DemandeTuilageTerrain;
}

export type ResultatCalculTuilageK1 =
  | ResultatTuilageTerrain
  | { readonly ok: false; readonly motif: "recu-incompatible" };

const incompatible = { ok: false, motif: "recu-incompatible" } as const;

function calculer({ repere, terrain, recu, demande }: ChargeTuilageK1): ResultatCalculTuilageK1 {
  const grille = grilleDuRecuK1(repere, terrain, recu);
  if (!grille) return incompatible;
  return maillerTerrain(grille, demande, PLAFOND_POINTS_TERRAIN_SITE);
}

export const TRAITEMENTS_TUILAGE_K1 = {
  [NATURE_TUILAGE_K1]: {
    executer: calculer,
    transfert(resultat: ResultatCalculTuilageK1) {
      return resultat.ok ? resultat.tuiles.flatMap(({ echantillons, positions, indices }) =>
        [echantillons.buffer, positions.buffer, indices.buffer].filter((b) => b instanceof ArrayBuffer)) : [];
    },
  },
} satisfies Traitements;
