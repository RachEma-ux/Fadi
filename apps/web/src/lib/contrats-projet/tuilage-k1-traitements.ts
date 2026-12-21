import { versDessin } from "@parcours/core-geometry";
import { PLAFOND_POINTS_TERRAIN_SITE } from "@parcours/sandbox-planche-model";
import type { Traitements } from "../calcul/protocole-worker";
import { maillerTerrain, type DemandeTuilageTerrain, type EchantillonTerrain, type ResultatTuilageTerrain } from "../moteur-3d/terrain-multiechelle";
import type { RepereK1, TerrainK1 } from "./contrat-geodata-k1";

export const NATURE_TUILAGE_K1 = "tuilage-k1";

/** Lecture numérique normalisée et attestée par l'hôte. Le format d'échange reste à GeoData. */
export interface RecuTerrainNumeriqueK1 extends Pick<TerrainK1, "versionId" | "empreinteVersion" | "produit" | "systemeVertical"> {
  readonly empreinteSite: string;
  readonly profils: readonly (readonly {
    readonly lon: number;
    readonly lat: number;
    readonly altitude: number | null;
  }[])[];
}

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
  if (repere.zero === null || !Array.isArray(recu.profils) || recu.profils.length !== terrain.profils.length) return incompatible;
  const emplacement = { longitude: repere.origine.lon, latitude: repere.origine.lat, nord: repere.nord };
  const grille: (EchantillonTerrain | null)[][] = [];
  for (let i = 0; i < terrain.profils.length; i++) {
    const attendu = terrain.profils[i]!;
    const lu = recu.profils[i];
    if (!Array.isArray(lu) || lu.length !== attendu.length) return incompatible;
    const rang: (EchantillonTerrain | null)[] = [];
    for (let j = 0; j < attendu.length; j++) {
      const p = attendu[j]!, q = lu[j];
      if (!q || q.lon !== p.lon || q.lat !== p.lat || (q.altitude !== null && (!p.couverte || !Number.isFinite(q.altitude)))) return incompatible;
      const z = q.altitude === null ? null : q.altitude - repere.zero;
      if (z !== null && !Number.isFinite(z)) return incompatible;
      rang.push(z === null ? null : { ...versDessin(emplacement, p.lon, p.lat), z });
    }
    grille.push(rang);
  }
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
