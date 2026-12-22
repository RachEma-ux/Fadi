/** GEO-OSM · Stockage en base des mailles OpenStreetMap lues et du journal des requêtes (migration 0126). */
import type { CoucheOsm, ObjetOsm } from "@parcours/geodata-model";
import { requete } from "./acces.js";
import type { MailleStockee, StockageOsm } from "./osm-emprise.js";

const ligneVersMaille = (l: Record<string, unknown>): MailleStockee => ({
  maille: String(l["maille"]), etat: l["etat"] === "lue" ? "lue" : "non-evaluee", motif: (l["motif"] as string | null) ?? null,
  baseOsm: l["base_osm"] ? new Date(l["base_osm"] as string).toISOString() : null, lueLe: l["lue_le"] ? new Date(l["lue_le"] as string).toISOString() : null,
  tenteeLe: new Date(l["tentee_le"] as string).toISOString(), ficheEmpreinte: (l["fiche_empreinte"] as string | null) ?? null, nbObjets: Number(l["nb_objets"]), ecartes: Number(l["ecartes"]),
  objets: Array.isArray(l["objets"]) ? (l["objets"] as ObjetOsm[]) : [],
});

export const stockagePg: StockageOsm = {
  async lire(couche, mailles) {
    if (mailles.length === 0) return [];
    return (await requete(`SELECT maille, etat, motif, base_osm, lue_le, tentee_le, fiche_empreinte, nb_objets, ecartes, objets
      FROM geodata_osm_mailles WHERE couche = $1 AND maille = ANY($2)`, [couche, mailles])).map(ligneVersMaille);
  },
  async ecrireLue(couche, maille, l, t, ficheEmpreinte) {
    await requete(`INSERT INTO geodata_osm_mailles (couche, maille, etat, motif, base_osm, lue_le, tentee_le, fiche_empreinte, nb_objets, ecartes, objets)
      VALUES ($1, $2, 'lue', NULL, $3, $4, $4, $8, $5, $6, $7::jsonb)
      ON CONFLICT (couche, maille) DO UPDATE SET etat = 'lue', motif = NULL, base_osm = EXCLUDED.base_osm, lue_le = EXCLUDED.lue_le,
        tentee_le = EXCLUDED.tentee_le, fiche_empreinte = EXCLUDED.fiche_empreinte, nb_objets = EXCLUDED.nb_objets, ecartes = EXCLUDED.ecartes,
        objets = EXCLUDED.objets`,
      [couche, maille, l.baseOsm, t, l.objets.length, l.ecartes, JSON.stringify(l.objets), ficheEmpreinte]);
  },
  async ecrireNonEvaluee(couche, maille, motif, t) {
    await requete(`INSERT INTO geodata_osm_mailles (couche, maille, etat, motif, tentee_le) VALUES ($1, $2, 'non-evaluee', $3, $4)
      ON CONFLICT (couche, maille) DO UPDATE SET tentee_le = EXCLUDED.tentee_le,
        motif = CASE WHEN geodata_osm_mailles.etat = 'lue' THEN geodata_osm_mailles.motif ELSE EXCLUDED.motif END`,
      [couche, maille, motif, t]);
  },
  async requetesDepuis(depuis) {
    const [r] = await requete<{ n: string }>(`SELECT count(*) AS n FROM geodata_osm_requetes WHERE faite_le >= $1`, [depuis]);
    return Number(r?.n ?? 0);
  },
  async noterRequete(couche, statut, t, ficheEmpreinte) {
    await requete(`INSERT INTO geodata_osm_requetes (faite_le, couche, statut, fiche_empreinte) VALUES ($1, $2, $3, $4)`, [t, couche, statut, ficheEmpreinte]);
  },
};

/** Mailles lues d'une couche (pour l'emprise couverte annoncée au catalogue). */
export async function maillesLues(couche: CoucheOsm): Promise<string[]> {
  return (await requete<{ maille: string }>(`SELECT maille FROM geodata_osm_mailles WHERE couche = $1 AND etat = 'lue' ORDER BY maille LIMIT 2000`, [couche])).map((l) => l.maille);
}
