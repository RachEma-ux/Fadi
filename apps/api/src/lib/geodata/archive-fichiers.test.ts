import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { archiverFichiers, inventaireFichiers, ligneBilanArchive, ROLES_FICHIER, VERROU_ARCHIVE } from "./archive-fichiers.js";

const DOSSIER = fileURLToPath(new URL("../../../../../docs/geodata/sources/", import.meta.url));

describe("archive en base des fichiers de données livrés (D-GD-29)", () => {
  const inventaire = inventaireFichiers(DOSSIER);
  const par = new Map(inventaire.map((f) => [f.chemin, f]));

  it("chaque fichier livré est inventorié, avec un rôle connu, sa taille et un type de média", () => {
    // Parcours indépendant de l'inventaire (récursif, fichiers cachés écartés) : tout fichier livré doit y être.
    const parcourir = (d: string, prefixe: string): string[] => readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith(".")).flatMap((e) => (e.isDirectory() ? parcourir(`${d}${e.name}/`, `${prefixe}${e.name}/`) : [`${prefixe}${e.name}`]));
    const fichiers = parcourir(DOSSIER, "");
    // Sources provisoires (D-GD-54) : hors inventaire par défaut (ni archivées en base sans GEODATA_SOURCES_PROVISOIRES).
    expect(inventaire.map((f) => f.chemin).sort()).toEqual(fichiers.filter((f) => !f.startsWith("provisoires/")).sort());
    for (const f of inventaire) {
      expect(ROLES_FICHIER).toContain(f.role);
      expect(f.taille).toBeGreaterThan(0);
      expect(f.typeMedia).not.toBe("application/octet-stream");
    }
  });

  it("une fiche est rattachée à sa clé ; les données qu'elle cite (fichier, indicateurs, annexes) à la même source", () => {
    for (const nom of readdirSync(DOSSIER).filter((f) => f.endsWith(".json"))) {
      const fiche = JSON.parse(readFileSync(`${DOSSIER}${nom}`, "utf8")) as { cle: string; version?: { fichier?: string } };
      expect(par.get(nom)).toMatchObject({ role: "fiche", sourceCle: fiche.cle });
      if (fiche.version?.fichier) expect(par.get(fiche.version.fichier)).toMatchObject({ role: "donnees", sourceCle: fiche.cle });
    }
    expect(par.get("donnees/hcp-rgph2024-douars.tsv")).toMatchObject({ role: "donnees", sourceCle: "hcp-rgph2024-population-communes" });
    expect(par.get("donnees/hcp-rgph2024-population-communes.csv")).toMatchObject({ role: "donnees", typeMedia: "text/csv" });
    // Fichiers d'origine fournis tels quels (D-GD-29, D-GD-43) : archivés avec la source qui les cite.
    expect(par.get("donnees/hcp-rgph2024-douars-origine.xlsx")).toMatchObject({ role: "donnees", sourceCle: "hcp-rgph2024-population-communes" });
    expect(par.get("donnees/mtnra-services-publics-2022-origine.xlsx")).toMatchObject({ role: "donnees", typeMedia: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  });

  it("correspondances, extraits sans fiche importable et retraits déclarés sont archivés aussi", () => {
    expect(par.get("correspondances/hcp-rgph2024-communes-manuel.csv")).toMatchObject({ role: "correspondance", sourceCle: null });
    expect(par.get("donnees/osm-extraits.json")).toMatchObject({ role: "extrait" });
    expect(par.get("donnees/osm-mar-communes.geojson")).toMatchObject({ role: "extrait", typeMedia: "application/geo+json" });
    expect(par.get("donnees/retraits-sources.json")).toMatchObject({ role: "declaration" });
    // Découpage administratif (D-GD-42) : fichier source du HCP tel quel, table des niveaux, entités, déclaration.
    expect(par.get("decoupage/originaux/hcp-rgph2024-population-legale.xlsx")).toMatchObject({ role: "decoupage", typeMedia: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    expect(par.get("decoupage/ma-niveaux.csv")).toMatchObject({ role: "decoupage", typeMedia: "text/csv" });
    expect(par.get("decoupage/hcp-rgph2024-entites.csv")).toMatchObject({ role: "decoupage" });
    // Fiches de référence des contours (D-GD-30) : archivées, jamais importées comme couches.
    expect(par.get("references/geoboundaries-mar-adm1.json")).toMatchObject({ role: "reference", sourceCle: "geoboundaries-mar-adm1" });
    // Registre des sources de prix immobiliers : archivé tel quel, jamais pris pour une fiche (lot P2).
    expect(par.get("prix/prix-sources.json")).toMatchObject({ role: "prix", sourceCle: null, typeMedia: "application/json" });
    // Catalogue Colorgram (CG-C) : paramètres d'ambiance et palettes de démonstration, données archivées telles quelles.
    expect(par.get("colorgram/ambiances.json")).toMatchObject({ role: "colorgram", sourceCle: null, typeMedia: "application/json" });
    expect(par.get("colorgram/palettes-demonstration.json")).toMatchObject({ role: "colorgram", sourceCle: null });
    // Champs environnementaux et récits (SU-6b) : archivés tels quels, chargés dans geodata_champs / geodata_recits.
    expect(par.get("champs/champs.json")).toMatchObject({ role: "champ", sourceCle: null, typeMedia: "application/json" });
    // Annexe des agrégats publiés FeenWay : citée par sa fiche, archivée avec elle.
    expect(par.get("donnees/feenway-barometre-casablanca-2026-10-30.csv")).toMatchObject({ role: "donnees", sourceCle: "feenway-barometre-casablanca" });
  });

  it("bilan lisible par l'import automatique", () => {
    expect(ligneBilanArchive({ ajoutes: 3, modifies: 1, inchanges: 2, retires: 0, octets: 10 })).toBe("Archive des fichiers : 3 ajouté(s), 1 modifié(s), 2 inchangé(s), 0 retiré(s).");
  });

  it("sources provisoires (D-GD-54) : inventoriées seulement si admises, fiche et données rattachées à leur source", () => {
    expect(inventaire.some((f) => f.chemin.startsWith("provisoires/"))).toBe(false);
    const avec = new Map(inventaireFichiers(DOSSIER, { provisoires: true }).map((f) => [f.chemin, f]));
    expect(avec.get("provisoires/feenway-prix-quartiers.json")).toMatchObject({ role: "fiche", sourceCle: "feenway-prix-quartiers" });
    expect(avec.get("provisoires/donnees/feenway-prix-quartiers.geojson")).toMatchObject({ role: "donnees", sourceCle: "feenway-prix-quartiers" });
    expect(avec.get("provisoires/donnees/feenway-prix-quartiers-origine.json")).toMatchObject({ role: "donnees", sourceCle: "feenway-prix-quartiers" });
  });

  /** Connexion simulée : journal des instructions ; `echec` fait échouer la première instruction qui le contient. */
  const simulee = (echec?: string, archives: { chemin: string; empreinte: string; retire: boolean }[] = [], contenuConforme = true) => {
    const sql: string[] = [];
    let liberee = false;
    const client = {
      query: async (texte: string) => {
        sql.push(texte.trim().split(/\s+/).slice(0, 3).join(" "));
        if (echec && texte.includes(echec)) throw new Error("coupure simulée");
        if (texte.startsWith("SELECT encode(sha256(contenu)")) return { rows: [{ conforme: contenuConforme }] };
        return { rows: texte.startsWith("SELECT chemin, empreinte") ? archives : [], rowCount: 0 };
      },
      release: () => { liberee = true; },
    } as unknown as PoolClient;
    return { sql, liberee: () => liberee, source: { connect: async () => client } };
  };

  it("BD-8.2 (constat B6) : archive en une transaction, sous verrou consultatif, connexion rendue", async () => {
    const s = simulee();
    const b = await archiverFichiers(s.source, DOSSIER);
    expect(b.ajoutes).toBe(inventaire.length);
    expect(s.sql[0]).toBe("BEGIN");
    expect(s.sql[1]).toBe("SELECT pg_advisory_xact_lock(hashtext($1))");
    expect(s.sql.at(-1)).toBe("COMMIT");
    expect(s.liberee()).toBe(true);
    expect(VERROU_ARCHIVE).toBe("geodata_fichiers");
  });

  it("BD-8.2 : un échec en cours de route annule tout (aucune archive partielle)", async () => {
    const s = simulee("UPDATE geodata_fichiers SET retire_le");
    await expect(archiverFichiers(s.source, DOSSIER)).rejects.toThrow("coupure simulée");
    expect(s.sql.at(-1)).toBe("ROLLBACK");
    expect(s.sql).not.toContain("COMMIT");
    expect(s.liberee()).toBe(true);
  });

  const sha = (contenu: string) => createHash("sha256").update(contenu).digest("hex");
  const lot = (nettoyer: (f: () => void) => void) => {
    const dossier = mkdtempSync(join(tmpdir(), "geodata-archive-"));
    nettoyer(() => rmSync(dossier, { recursive: true, force: true }));
    return {
      dossier,
      ecrire(chemin: string, contenu: string) {
        const fichier = join(dossier, chemin);
        mkdirSync(dirname(fichier), { recursive: true });
        writeFileSync(fichier, contenu);
      },
    };
  };

  it("vérifie une donnée adressée par son empreinte dès le premier archivage", async ({ onTestFinished }) => {
    const l = lot(onTestFinished);
    const chemin = `donnees/voirie-${sha("original")}-reponse.json`;
    l.ecrire(chemin, "original");
    const bon = simulee();
    await expect(archiverFichiers(bon.source, l.dossier)).resolves.toMatchObject({ ajoutes: 1 });
    expect(bon.sql).toContain("INSERT INTO geodata_fichiers");

    l.ecrire(chemin, "octets différents");
    const mauvais = simulee();
    await expect(archiverFichiers(mauvais.source, l.dossier)).rejects.toThrow("empreinte différente de celle du chemin");
    expect(mauvais.sql).not.toContain("INSERT INTO geodata_fichiers");
    expect(mauvais.sql.at(-1)).toBe("ROLLBACK");
  });

  it("refuse le remplacement d'une archive adressée, y compris après retrait", async ({ onTestFinished }) => {
    const l = lot(onTestFinished);
    const empreinte = sha("original");
    const chemin = `donnees/voirie-${empreinte}-reponse.json`;
    l.ecrire(chemin, "octets différents");
    const s = simulee(undefined, [{ chemin, empreinte, retire: true }]);
    await expect(archiverFichiers(s.source, l.dossier)).rejects.toThrow("remplacement refusé");
    expect(s.sql).not.toContain("INSERT INTO geodata_fichiers");
    expect(s.sql.at(-1)).toBe("ROLLBACK");
  });

  it("refuse de déclarer inchangée une archive active dont les octets divergent", async ({ onTestFinished }) => {
    const l = lot(onTestFinished);
    const empreinte = sha("original");
    const chemin = `donnees/voirie-${empreinte}-reponse.json`;
    l.ecrire(chemin, "original");
    const s = simulee(undefined, [{ chemin, empreinte, retire: false }], false);
    await expect(archiverFichiers(s.source, l.dossier)).rejects.toThrow("les octets archivés divergent");
    expect(s.sql).not.toContain("INSERT INTO geodata_fichiers");
    expect(s.sql.at(-1)).toBe("ROLLBACK");
  });

  it("protège un original déclaré même à chemin non adressé", async ({ onTestFinished }) => {
    const l = lot(onTestFinished);
    const chemin = "donnees/livre-origine.json";
    const ecrireFiche = (contenu: string) => l.ecrire("fiche.json", JSON.stringify({
      cle: "fiche", version: { annexes: { extrait: { origine: { fichier: chemin, empreinte: sha(contenu) } } } },
    }));
    ecrireFiche("original");
    l.ecrire(chemin, "nouveau contenu");
    await expect(archiverFichiers(simulee().source, l.dossier)).rejects.toThrow("empreinte différente de celle déclarée dans la fiche");

    ecrireFiche("nouveau contenu");
    const s = simulee(undefined, [{ chemin, empreinte: sha("original"), retire: false }]);
    await expect(archiverFichiers(s.source, l.dossier)).rejects.toThrow("remplacement refusé");
    expect(s.sql).not.toContain("INSERT INTO geodata_fichiers");
    expect(s.sql.at(-1)).toBe("ROLLBACK");
  });

  it("conserve les mises à jour des chemins mutables et n'écrase pas une archive identique", async ({ onTestFinished }) => {
    const l = lot(onTestFinished);
    const empreinte = sha("contenu initial");
    const adresses = [`donnees/voirie-${empreinte}-reponse.json`, "registre/fournisseurs.json", "donnees/derive.geojson", "fiche.json"];
    l.ecrire(adresses[0]!, "contenu initial");
    for (const adresse of adresses.slice(1)) l.ecrire(adresse, "{}");
    const s = simulee(undefined, adresses.map((chemin) => ({ chemin, empreinte, retire: false })));
    await expect(archiverFichiers(s.source, l.dossier)).resolves.toMatchObject({ modifies: 3, inchanges: 1 });
    expect(s.sql.filter((instruction) => instruction === "INSERT INTO geodata_fichiers")).toHaveLength(3);
    expect(s.sql.at(-1)).toBe("COMMIT");
  });
});
