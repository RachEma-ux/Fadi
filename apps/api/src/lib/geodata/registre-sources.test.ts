/**
 * Registre universel des sources (SU-1) : chargement simulé et lecture sur données synthétiques en mémoire.
 * La recette sur base réelle est consignée dans `docs/workstreams/geodata/source-universelle/SU-1/HISTORIQUE.md`.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { calculerMatriceDisponibilite, lireDroits } from "@parcours/geodata-model";
import { inventaireFichiers } from "./archive-fichiers.js";
import { CHEMIN_REGISTRE_SOURCES, SQL_SOUS_FAMILLES, chargerRegistreDans, ligneBilanRegistreSources, requeteSources } from "./registre-sources.js";

const DOSSIER = fileURLToPath(new URL("../../../../../docs/geodata/sources/", import.meta.url));
const octets = readFileSync(`${DOSSIER}${CHEMIN_REGISTRE_SOURCES}`);
const empreinte = createHash("sha256").update(octets).digest("hex");

function executeur(dernier: string | null) {
  const requetes: { sql: string; valeurs: unknown[] }[] = [];
  return {
    requetes,
    async query(sql: string, valeurs: unknown[] = []) {
      requetes.push({ sql, valeurs });
      if (sql.includes("FROM geodata_registre_chargements")) return { rows: dernier ? [{ empreinte: dernier }] : [], rowCount: dernier ? 1 : 0 };
      return { rows: [], rowCount: 0 };
    },
  };
}

describe("registre universel des sources : chargement (SU-1)", () => {
  it("le fichier livré est inventorié avec le rôle « registre » (archivé tel quel)", () => {
    expect(inventaireFichiers(DOSSIER).find((f) => f.chemin === CHEMIN_REGISTRE_SOURCES)).toMatchObject({ role: "registre", sourceCle: null, typeMedia: "application/json" });
  });

  it("premier chargement : archive, taxonomie, sources, liens, retraits, chargement et journal ; aucune source activée", async () => {
    const ex = executeur(null);
    const bilan = await chargerRegistreDans(ex as never, octets);
    expect(bilan).toMatchObject({ etat: "charge", empreinte });
    expect(bilan.sources).toBeGreaterThan(0);
    const sql = ex.requetes.map((r) => r.sql).join("\n");
    for (const t of ["geodata_fichiers", "geodata_registre_niveaux_preuve", "geodata_registre_domaines", "geodata_registre_familles", "geodata_registre_sous_familles", "geodata_registre_sources", "geodata_registre_liens", "geodata_registre_chargements", "geodata_journal"]) expect(sql).toContain(t);
    const archive = ex.requetes.find((r) => r.sql.includes("INSERT INTO geodata_fichiers"))!;
    expect(archive.valeurs[3]).toBe(octets);
    const sources = ex.requetes.find((r) => r.sql.includes("INSERT INTO geodata_registre_sources"))!;
    const lignes = JSON.parse(sources.valeurs[0] as string) as { autorisationExploitation: boolean; texteRecherche: string }[];
    expect(lignes.every((l) => l.autorisationExploitation === false && l.texteRecherche.length > 0)).toBe(true);
    expect(ligneBilanRegistreSources(bilan)).toMatch(/^Registre universel des sources : chargé/);
  });

  it("même empreinte que le dernier chargement : rien n'est réécrit dans les tables", async () => {
    const ex = executeur(empreinte);
    expect((await chargerRegistreDans(ex as never, octets)).etat).toBe("inchange");
    expect(ex.requetes.some((r) => /INSERT INTO geodata_registre_|UPDATE geodata_registre_/.test(r.sql))).toBe(false);
  });

  it("un registre invalide n'écrit rien", async () => {
    const ex = executeur(null);
    await expect(chargerRegistreDans(ex as never, Buffer.from(JSON.stringify({ schema: "autre" })))).rejects.toThrow(/Registre des sources invalide/);
    expect(ex.requetes).toEqual([]);
  });
});

describe("registre universel des sources : requête filtrée", () => {
  it("sans filtre : sources courantes seulement", () => {
    const q = requeteSources({});
    expect(q.valeurs).toEqual([]);
    expect(q.sql).toContain("s.retire_le IS NULL");
    expect(q.sql).not.toContain("EXISTS");
  });
  it("filtres liés en paramètres, jamais concaténés", () => {
    const q = requeteSources({ domaine: "A", famille: "A01", sousFamille: "A01.01", niveauPreuve: "D", texte: "hcp" });
    expect(q.valeurs).toEqual(["D", "hcp", "A01.01", "A01", "A"]);
    expect(q.sql).toContain("s.niveau_preuve = $1");
    expect(q.sql).toContain("strpos(s.texte_recherche, $2)");
    expect(q.sql).toContain("left(sf.famille, 1) = $5");
    expect(q.sql).not.toContain("hcp");
  });
});

// Les deux fonctions JSON changent de nom sous SQLite. Jointures, filtres et ordre sont ceux de la requête livrée.
function lireSousFamilles(modifications = "") {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE geodata_registre_chargements (empreinte, charge_le);
      CREATE TABLE geodata_registre_sous_familles (code, famille, nom, ordre, exemples, limite_specifique,
        qualification, disponibilite, action, empreinte_registre, retire_le);
      CREATE TABLE geodata_registre_liens (sous_famille, source_id, ordre, empreinte_registre, retire_le);
      CREATE TABLE geodata_registre_sources (id, empreinte_registre, retire_le);
      INSERT INTO geodata_registre_chargements VALUES ('ancienne', 1), ('active', 2);
      INSERT INTO geodata_registre_sous_familles VALUES
        ('A01.01', 'A01', 'Test', 1, 'Attribut', 'Limite', 'Qualification', 'Disponibilité', 'Action', 'active', NULL),
        ('A01.02', 'A01', 'Vide', 2, NULL, NULL, NULL, NULL, NULL, 'active', NULL);
      INSERT INTO geodata_registre_sources VALUES ('A', 'active', NULL), ('B', 'active', NULL);
      INSERT INTO geodata_registre_liens VALUES ('A01.01', 'A', 2, 'active', NULL), ('A01.01', 'B', 1, 'active', NULL);
    `);
    if (modifications) db.exec(modifications);
    const sql = SQL_SOUS_FAMILLES.replace("jsonb_agg", "json_group_array").replace("jsonb_build_object", "json_object");
    return db.prepare(sql).all().map((ligne) => ({ ...ligne, pistes: JSON.parse(String(ligne.pistes)) }));
  } finally {
    db.close();
  }
}

describe("SRC-2b : pistes des sous-familles", () => {
  it("conserve l’ordre du registre même lorsque SU-4 classe la seconde piste en premier", () => {
    const matrice = calculerMatriceDisponibilite({
      territoire: { pays: "MA", code: null, rang: null, nom: "Test" },
      domaines: [{ code: "A", nom: "Test" }], familles: [{ code: "A01", domaine: "A", nom: "Test" }],
      sousFamilles: [{ code: "A01.01", famille: "A01", nom: "Test" }],
      liens: [{ sousFamille: "A01.01", source: "B", ordre: 1 }, { sousFamille: "A01.01", source: "A", ordre: 2 }],
      sources: ["A", "B"].map((id) => ({
        id, producteur: id, jeuOuService: id, territoireDeclare: id, licenceIndicative: "", niveauPreuve: "D",
        couvertureEffective: "inconnue", urlDocumentaire: null, droits: lireDroits({}),
      })),
      territoiresDeclares: [{ valeur: "A", portee: "mondial", pays: [], justification: "Test" }],
      liensFiches: [], publications: [],
    });
    expect(matrice.domaines[0]!.familles[0]!.cellules[0]!.entrees.map((e) => e.ref)).toEqual(["A", "B"]);
    expect(lireSousFamilles()[0]?.pistes).toEqual([{ source_id: "B", ordre: 1 }, { source_id: "A", ordre: 2 }]);
  });

  it("écarte tout lien ou source retiré sans renuméroter les pistes restantes", () => {
    const reste = [{ source_id: "A", ordre: 2 }];
    expect(lireSousFamilles("UPDATE geodata_registre_liens SET retire_le = 1 WHERE source_id = 'B'")[0]?.pistes).toEqual(reste);
    expect(lireSousFamilles("UPDATE geodata_registre_sources SET retire_le = 1 WHERE id = 'B'")[0]?.pistes).toEqual(reste);
    expect(lireSousFamilles("UPDATE geodata_registre_sous_familles SET retire_le = 1 WHERE code = 'A01.01'")).toHaveLength(1);
  });

  it("restitue les champs documentaires et conserve les champs manquants à null", () => {
    expect(lireSousFamilles()).toMatchObject([
      { code: "A01.01", exemples: "Attribut", limite_specifique: "Limite", qualification: "Qualification", disponibilite: "Disponibilité", action: "Action" },
      { code: "A01.02", exemples: null, limite_specifique: null, qualification: null, disponibilite: null, action: null, pistes: [] },
    ]);
  });

  it("ne mélange pas les révisions de sous-famille, de lien et de source", () => {
    const lignes = lireSousFamilles(`
      UPDATE geodata_registre_sources SET empreinte_registre = 'ancienne';
      UPDATE geodata_registre_liens SET empreinte_registre = 'ancienne' WHERE source_id = 'B';
      UPDATE geodata_registre_sous_familles SET empreinte_registre = 'ancienne' WHERE code = 'A01.02';
    `);
    expect(lignes).toMatchObject([{ code: "A01.01", pistes: [] }]);
  });
});
