/** E55 · Jeux de population FICTIFS pour la recette geodata-population.mjs (base jetable seulement) : recensement à quatre
 * niveaux (royaume, région, province, deux communes, une troisième sans contour) et grille estimée de deux cellules, écrits par l'écriture commune des
 * versions (même chemin que l'import). Année fictive 2099 (le rapprochement exige « RGPH <année> »). Noms, contours et effectifs fabriqués, carrés de 1° près de l'origine : aucune
 * donnée réelle, aucune position de projet. Les clés sont celles que lit le serveur de démographie. */
import { createHash } from "node:crypto";
import { tsImport } from "tsx/esm/api";

const sha = x => createHash("sha256").update(x).digest("hex");
export const CLES_POPULATION = {
  royaume: "hcp-rgph2024-royaume", regions: "hcp-rgph2024-population-regions", provinces: "hcp-rgph2024-population-provinces",
  communes: "hcp-rgph2024-population-communes", worldpop: "worldpop-mar-population-2020",
};
const DROITS = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "autorise",
  partage: "autorise", telechargement: "autorise", export: "autorise" };

function recensement(unites) {
  return {
    objets: unites.map(({ code, nom, x: [a, b], population, region, province, sansContour }) => ({
      geometrie: { type: "Polygon", coordinates: [[[a, 0], [b, 0], [b, 1], [a, 1], [a, 0]]] },
      proprietes: { code, nom, pop: population, ...(region ? { region } : {}), ...(province ? { province } : {}),
        ...(sansContour === undefined ? {} : { entites_sans_contour: sansContour }) },
    })),
    indicateurs: [{ titre: "Population légale", unite: "personnes", periode: "RGPH 2099", denominateur: null, description: "",
      propriete: "pop", milieu: "ensemble", sexe: "ensemble", motifSiAbsente: "non-publiee" }],
  };
}

const MOTIF_RETRAIT = "Jeu fictif de recette, retiré à la fin du passage.";
const retirer = async pool => {
  // Une version publiée ne s'efface pas : elle est retirée, donc plus jamais lue.
  await pool.query(`UPDATE geodata_versions v SET etat = 'retiree', retiree_le = now(), motif_retrait = $2 FROM geodata_sources s
    WHERE s.id = v.source_id AND s.cle = ANY($1) AND s.titre LIKE 'Jeu fictif %' AND v.etat = 'publiee'`, [Object.values(CLES_POPULATION), MOTIF_RETRAIT]);
  await pool.query("DELETE FROM geodata_entites_administratives WHERE pays = 'XP' AND source = 'recette'");
  await pool.query("DELETE FROM geodata_pays WHERE code = 'XP' AND nom = 'Pays fictif'");
};

/** Retire les jeux fictifs et le découpage « XP », même après un échec : aucun effectif fabriqué ne reste publié. */
export async function retirerPopulationFictive() {
  const { pool } = await tsImport("../../api/src/db/client.ts", import.meta.url);
  try { await retirer(pool); } finally { await pool.end(); }
}

/** Publie les cinq jeux fictifs ; refuse une base qui porte déjà une vraie version d'une de ces sources (jamais d'écrasement). */
export async function publierPopulationFictive() {
  const passage = Date.now().toString(36);
  const { ecrireVersion } = await tsImport("../../api/src/lib/geodata/versions.ts", import.meta.url);
  const { transaction } = await tsImport("../../api/src/lib/geodata/acces.ts", import.meta.url);
  const { pool } = await tsImport("../../api/src/db/client.ts", import.meta.url);
  try {
    // Un passage interrompu a pu laisser ses jeux : ils sont retirés d'abord. Toute autre version arrête la recette.
    await retirer(pool);
    const { rows } = await pool.query("SELECT cle FROM geodata_sources WHERE cle = ANY($1) AND titre NOT LIKE 'Jeu fictif %'", [Object.values(CLES_POPULATION)]);
    if (rows.length) throw new Error("Base non jetable : sources de population déjà présentes (" + rows.map(r => r.cle).join(", ") + ")");
    if ((await pool.query("SELECT 1 FROM geodata_pays WHERE code = 'XP'")).rows.length) throw new Error("Base non jetable : pays fictif XP déjà présent");
    const archiver = async (chemin, cle) => pool.query(
      `INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu) VALUES ($1, 'donnees', $2, 'text/plain', $3, $4, $5)
       ON CONFLICT (chemin) DO NOTHING`, [chemin, cle, Buffer.byteLength(chemin), sha(chemin), Buffer.from(chemin)]);
    const publier = async (cle, contenu) => {
      const donnees = `recette-population-fictive/${cle}.txt`, tableau = `recette-population-fictive/${cle}.csv`;
      await archiver(donnees, cle);
      await archiver(tableau, cle);
      await transaction(async client => {
        const v = await ecrireVersion(client, {
          source: { cle, titre: `Jeu fictif ${cle}`, producteur: "Producteur fictif (recette)", theme: "population", couverture: "Territoire fictif", description: "" },
          espaceId: null,
          version: {
            libelle: "Édition fictive", empreinte: sha(cle + passage), fichierNom: null, fichierTaille: null, urlSource: null, recupereLe: null, periode: "Période fictive",
            licence: "Licence fictive (recette)", attribution: "Attribution fictive (recette)", droits: DROITS, crsSource: "WGS 84", precision: null, transformations: [],
            synthetique: false, controles: { ok: true, empreinte: { calculee: sha(donnees) }, tableau: { fichier: tableau, empreinte: sha(tableau) } },
          },
          couche: { titre: cle, description: "", niveau: null, champCode: "code", champNom: "nom", proprietesExposees: ["code", "nom"], styleDefaut: { mode: "simple", couleur: "#2b8cbe" } },
          superficie: false, preparePar: null, ...contenu,
        });
        await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [v.versionId]);
      });
    };
    await publier(CLES_POPULATION.royaume, recensement([{ code: "R", nom: "Royaume fictif", x: [0, 4], population: 1000 }]));
    await publier(CLES_POPULATION.regions, recensement([{ code: "01", nom: "Région fictive", x: [0, 4], population: 1000 }]));
    await publier(CLES_POPULATION.provinces, recensement([{ code: "011", nom: "Province fictive", x: [0, 4], population: 1000, region: "01", sansContour: 1 }]));
    await publier(CLES_POPULATION.communes, recensement([
      { code: "01101", nom: "Ville témoin", x: [0, 2], population: 900, region: "01", province: "011" },
      { code: "01102", nom: "Autre commune fictive", x: [2, 3], population: 0, region: "01", province: "011" },
    ]));
    // Découpage fictif (pays « XP » ; « ZZ » est celui du jeu de geodata.mjs, joué avant dans la même tranche) : une commune du recensement sans contour, donc absente du jeu publié des communes.
    await pool.query("INSERT INTO geodata_pays (code, nom) VALUES ('XP', 'Pays fictif')");
    await pool.query("INSERT INTO geodata_niveaux_administratifs (pays, code, rang, singulier, pluriel) VALUES ('XP', 'province', 2, 'Province', 'Provinces'), ('XP', 'commune', 3, 'Commune', 'Communes')");
    await pool.query(`INSERT INTO geodata_entites_administratives (pays, code, niveau, parent_code, nom, source) VALUES
      ('XP', '011', 'province', null, 'Province fictive', 'recette'), ('XP', '01101', 'commune', '011', 'Ville témoin', 'recette'),
      ('XP', '01103', 'commune', '011', 'Ville témoin sans contour', 'recette')`);
    const grille = { largeur: 2, hauteur: 1, emprise: [0, 0, 4, 1], nodata: -1, valeurs: Float32Array.of(7.5, -1) };
    await publier(CLES_POPULATION.worldpop, { objets: [], indicateurs: [], raster: { grille, description: {
      unite: "habitants/cellule", grandeur: "Population estimée", palette: "population", min: 0, max: 10, classes: null, largeur: 2, hauteur: 1, emprise: grille.emprise,
    } } });
  } finally {
    await pool.end();
  }
}
