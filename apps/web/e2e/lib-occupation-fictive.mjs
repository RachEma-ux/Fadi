/** E17 · Occupation du sol FICTIVE pour la recette geodata-occupation-zone.mjs (base jetable seulement) : grille 6 × 6 de
 * deux classes (« Classe fictive A », « Classe fictive B ») et d'une cellule sans donnée, sur une emprise de 0,00012° autour
 * de l'origine, écrite par l'écriture commune des versions sous la clé lue par le serveur. Aucune donnée réelle. */
import { createHash, randomUUID } from "node:crypto";
import { tsImport } from "tsx/esm/api";

const sha = x => createHash("sha256").update(x).digest("hex");
const CLE = "esa-worldcover-mar-occupation-sol";
const DROITS = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "autorise",
  partage: "autorise", telechargement: "autorise", export: "autorise" };

export async function publierOccupationFictive() {
  const { ecrireVersion } = await tsImport("../../api/src/lib/geodata/versions.ts", import.meta.url);
  const { transaction } = await tsImport("../../api/src/lib/geodata/acces.ts", import.meta.url);
  const { pool } = await tsImport("../../api/src/db/client.ts", import.meta.url);
  try {
    if ((await pool.query("SELECT 1 FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id WHERE s.cle = $1 AND v.etat = 'publiee'", [CLE])).rows.length)
      throw new Error("Base non jetable : une occupation du sol est déjà publiée");
    const donnees = "recette-occupation-fictive/grille.txt";
    await pool.query(`INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu) VALUES ($1, 'donnees', $2, 'text/plain', $3, $4, $5)
      ON CONFLICT (chemin) DO UPDATE SET retire_le = NULL`, [donnees, CLE, Buffer.byteLength(donnees), sha(donnees), Buffer.from(donnees)]);
    // Grille 6 × 6 au pas de 0,00002° : 14 cellules A, 21 cellules B, une sans donnée (35 cellules au-dessus du seuil de 25).
    const e = 0.00006;
    const grille = { largeur: 6, hauteur: 6, emprise: [-e, -e, e, e], nodata: -1,
      valeurs: Float32Array.from({ length: 36 }, (_, i) => (i < 14 ? 10 : i < 35 ? 20 : -1)) };
    const classes = [{ valeur: 10, libelle: "Classe fictive A", couleur: "#2b8cbe" }, { valeur: 20, libelle: "Classe fictive B", couleur: "#7570b3" }];
    await transaction(async client => {
      const v = await ecrireVersion(client, {
        source: { cle: CLE, titre: "Occupation du sol fictive (recette)", producteur: "Producteur fictif (recette)", theme: "occupation", couverture: "Territoire fictif", description: "" },
        espaceId: null,
        version: {
          libelle: "Édition fictive", empreinte: sha(CLE + randomUUID()), fichierNom: null, fichierTaille: null, urlSource: null, recupereLe: null, periode: "2099",
          licence: "Licence fictive (recette)", attribution: "Attribution fictive (recette)", droits: DROITS, crsSource: "WGS 84", precision: "Pas fictif",
          transformations: [], synthetique: false, controles: { ok: true, empreinte: { calculee: sha(donnees) } },
        },
        couche: { titre: CLE, description: "", niveau: null, champCode: "code", champNom: "nom", proprietesExposees: [], styleDefaut: { mode: "simple", couleur: "#2b8cbe" } },
        superficie: false, preparePar: null, objets: [], indicateurs: [],
        raster: { grille, description: { unite: null, grandeur: "Occupation du sol", palette: "classes", min: 10, max: 20, classes, largeur: 6, hauteur: 6, emprise: grille.emprise } },
      });
      await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [v.versionId]);
    });
  } finally {
    await pool.end();
  }
}

/** Retire l'édition fictive en fin de recette : les recettes suivantes de la même base ne la lisent plus. */
export async function retirerOccupationFictive() {
  const { pool } = await tsImport("../../api/src/db/client.ts", import.meta.url);
  try {
    await pool.query(`UPDATE geodata_versions v SET etat = 'retiree', motif_retrait = 'Fin de la recette E17 (édition fictive)'
      FROM geodata_sources s WHERE v.source_id = s.id AND s.cle = $1 AND v.etat = 'publiee'`, [CLE]);
    await pool.query("UPDATE geodata_fichiers SET retire_le = now() WHERE chemin = 'recette-occupation-fictive/grille.txt'");
  } finally {
    await pool.end();
  }
}
