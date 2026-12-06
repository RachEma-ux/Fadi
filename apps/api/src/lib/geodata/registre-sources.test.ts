/**
 * Registre universel des sources (SU-1) : chargement et requêtes, sans base (exécuteur simulé qui enregistre les requêtes).
 * La recette sur base réelle est consignée dans `docs/workstreams/geodata/source-universelle/SU-1/HISTORIQUE.md`.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { inventaireFichiers } from "./archive-fichiers.js";
import { CHEMIN_REGISTRE_SOURCES, chargerRegistreDans, ligneBilanRegistreSources, requeteSources } from "./registre-sources.js";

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
