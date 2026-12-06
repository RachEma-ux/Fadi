/**
 * Matrice de disponibilité (SU-4) : chargement des correspondances et lecture, sans base (exécuteur simulé qui enregistre
 * les requêtes et rend des lignes synthétiques). Aucune importation de `db/client.ts` : hors garde DB-3.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { inventaireFichiers } from "./archive-fichiers.js";
import {
  CHEMIN_CORRESPONDANCES_DISPONIBILITE, SQL_CORRESPONDANCES_CHARGEES, SQL_LIENS, SQL_LIENS_FICHES, SQL_PAYS, SQL_PUBLICATIONS, SQL_REGISTRE_CHARGE,
  SQL_SOURCES, SQL_TAXO_DOMAINES, SQL_TAXO_FAMILLES, SQL_TAXO_SOUS_FAMILLES, SQL_TERRITOIRES_DECLARES, SQL_UNITE, chargerCorrespondancesDans,
  ligneBilanDisponibilite, lireDisponibilite,
} from "./disponibilite.js";

const DOSSIER = fileURLToPath(new URL("../../../../../docs/geodata/sources/", import.meta.url));
const octets = readFileSync(`${DOSSIER}${CHEMIN_CORRESPONDANCES_DISPONIBILITE}`);
const empreinte = createHash("sha256").update(octets).digest("hex");
const registre = JSON.parse(readFileSync(`${DOSSIER}registre/registre-universel-v2.json`, "utf8")) as { taxonomie: { sous_familles: { code: string }[] } };
const codes = registre.taxonomie.sous_familles.map((s) => ({ code: s.code }));

function executeurChargement(dernier: string | null, sousFamilles = codes) {
  const requetes: { sql: string; valeurs: unknown[] }[] = [];
  return {
    requetes,
    async query(sql: string, valeurs: unknown[] = []) {
      requetes.push({ sql, valeurs });
      if (sql.startsWith("SELECT code FROM geodata_registre_sous_familles")) return { rows: sousFamilles, rowCount: sousFamilles.length };
      if (sql.includes("FROM geodata_disponibilite_chargements")) return { rows: dernier ? [{ empreinte: dernier }] : [], rowCount: dernier ? 1 : 0 };
      return { rows: [], rowCount: 0 };
    },
  };
}

describe("correspondances de disponibilité : chargement (SU-4)", () => {
  it("le fichier livré est inventorié avec le rôle « registre » (archivé tel quel)", () => {
    expect(inventaireFichiers(DOSSIER).find((f) => f.chemin === CHEMIN_CORRESPONDANCES_DISPONIBILITE)).toMatchObject({ role: "registre", sourceCle: null });
  });

  it("premier chargement : archive, territoires déclarés, rattachements, retraits, chargement et journal", async () => {
    const ex = executeurChargement(null);
    const bilan = await chargerCorrespondancesDans(ex as never, octets);
    expect(bilan).toMatchObject({ etat: "charge", empreinte });
    expect(bilan.liens).toBeGreaterThan(0);
    const sql = ex.requetes.map((r) => r.sql).join("\n");
    for (const t of ["geodata_fichiers", "geodata_disponibilite_territoires", "geodata_disponibilite_fiches", "geodata_disponibilite_chargements", "geodata_journal"]) expect(sql).toContain(t);
    expect(sql).not.toMatch(/DELETE /);
    const liens = JSON.parse(ex.requetes.find((r) => r.sql.includes("INSERT INTO geodata_disponibilite_fiches"))!.valeurs[0] as string) as { justification: string }[];
    expect(liens.every((l) => l.justification.length > 0)).toBe(true);
    expect(ligneBilanDisponibilite(bilan)).toMatch(/^Correspondances de disponibilité : chargées/);
  });

  it("même empreinte : rien n'est réécrit ; registre absent ou sous-famille inconnue : rien n'est écrit", async () => {
    const meme = executeurChargement(empreinte);
    expect((await chargerCorrespondancesDans(meme as never, octets)).etat).toBe("inchange");
    expect(meme.requetes.some((r) => /INSERT INTO geodata_disponibilite_|UPDATE geodata_disponibilite_/.test(r.sql))).toBe(false);
    const sansRegistre = executeurChargement(null, []);
    await expect(chargerCorrespondancesDans(sansRegistre as never, octets)).rejects.toThrow(/registre universel absent/);
    expect(sansRegistre.requetes.some((r) => /INSERT|UPDATE/.test(r.sql))).toBe(false);
    const incomplet = executeurChargement(null, codes.filter((c) => c.code !== "D01.02"));
    await expect(chargerCorrespondancesDans(incomplet as never, octets)).rejects.toThrow(/Correspondances de disponibilité invalides/);
  });
});

/** Base simulée pour la lecture : lignes synthétiques par requête (aucune donnée réelle). */
function executeurLecture(lignes: Map<string, unknown[]>) {
  const requetes: { sql: string; valeurs: unknown[] }[] = [];
  return { requetes, async query(sql: string, valeurs: unknown[] = []) { requetes.push({ sql, valeurs }); const rows = lignes.get(sql) ?? []; return { rows, rowCount: rows.length }; } };
}
const droitsOk = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "autorise", partage: "autorise", telechargement: "autorise", export: "autorise" };
const base = () => new Map<string, unknown[]>([
  [SQL_UNITE, [{ nom: "Unité X", rang: 2 }]],
  [SQL_PAYS, [{ nom: "Pays AA" }]],
  [SQL_REGISTRE_CHARGE, [{ empreinte: "a".repeat(64) }]],
  [SQL_CORRESPONDANCES_CHARGEES, [{ empreinte: "b".repeat(64), date_fichier: "2026-12-05", non_rattachees: [], charge_le: "t" }]],
  [SQL_TAXO_DOMAINES, [{ code: "A", nom: "Dom" }]],
  [SQL_TAXO_FAMILLES, [{ code: "A01", domaine: "A", nom: "Fam" }]],
  [SQL_TAXO_SOUS_FAMILLES, [{ code: "A01.01", famille: "A01", nom: "SF1" }, { code: "A01.02", famille: "A01", nom: "SF2" }]],
  [SQL_LIENS, [{ sous_famille: "A01.02", source_id: "S1", ordre: 1 }]],
  [SQL_SOURCES, [{ id: "S1", producteur: "P", jeu_ou_service: "J", territoire_declare: "AA", licence_indicative: "CC BY-NC 4.0", niveau_preuve: "D", couverture_effective: "inconnue", url_documentaire: null, droits: {} }]],
  [SQL_TERRITOIRES_DECLARES, [{ valeur: "AA", portee: "pays", pays: ["AA"], justification: "j" }]],
  [SQL_LIENS_FICHES, [{ fiche_cle: "f1", sous_famille: "A01.01", justification: "j" }]],
  [SQL_PUBLICATIONS, [{ fiche: "f1", version_id: "v1", couche_id: "c1", titre: "T", producteur: "P", libelle: "L", periode: "2024", licence: "ODbL", attribution: "A", droits: droitsOk, qualification: "qualifiee", raster: false, emprise: '{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,0]]]}', objets_dans_territoire: true, emprise_intersecte: true }]],
]);

describe("matrice de disponibilité : lecture (SU-4)", () => {
  it("unité : matrice calculée, publication et déclaration distinguées, emprises rendues, paramètres liés", async () => {
    const ex = executeurLecture(base());
    const r = await lireDisponibilite(ex as never, { pays: "AA", code: "U1", rang: null }, false);
    if (r.etat !== "pret") throw new Error(r.etat);
    const cellules = r.matrice.domaines[0]!.familles[0]!.cellules;
    expect(cellules.map((c) => c.etat)).toEqual(["publie", "declare"]);
    expect(r.matrice.territoire).toEqual({ pays: "AA", code: "U1", rang: 2, nom: "Unité X" });
    expect(r.matrice.sources["S1"]!.commercial).toEqual({ etat: "refusee", motif: "licence-non-commerciale" });
    expect(r.emprises["v1"]).toMatchObject({ type: "Polygon" });
    expect(ex.requetes.find((q) => q.sql === SQL_PUBLICATIONS)!.valeurs).toEqual(["AA", "U1", 2, false]);
  });

  it("pays seul ; territoire absent → territoire-absent ; registre absent → registre-absent ; correspondances absentes → registre seul", async () => {
    const pays = await lireDisponibilite(executeurLecture(base()) as never, { pays: "AA", code: null, rang: null }, true);
    expect(pays.etat === "pret" && pays.matrice.territoire.nom).toBe("Pays AA");
    const sansUnite = base(); sansUnite.delete(SQL_UNITE);
    expect((await lireDisponibilite(executeurLecture(sansUnite) as never, { pays: "AA", code: "U9", rang: null }, false)).etat).toBe("territoire-absent");
    const sansRegistre = base(); sansRegistre.delete(SQL_REGISTRE_CHARGE);
    expect((await lireDisponibilite(executeurLecture(sansRegistre) as never, { pays: "AA", code: null, rang: null }, false)).etat).toBe("registre-absent");
    const sansCorresp = base(); sansCorresp.delete(SQL_CORRESPONDANCES_CHARGEES);
    const ex = executeurLecture(sansCorresp);
    const r = await lireDisponibilite(ex as never, { pays: "AA", code: null, rang: null }, false);
    if (r.etat !== "pret") throw new Error(r.etat);
    expect(r.correspondances).toBeNull();
    // Sans table de lecture des territoires déclarés, aucune déclaration n'est interprétée : candidat, jamais déclaré.
    expect(r.matrice.domaines[0]!.familles[0]!.cellules.map((c) => c.etat)).toEqual(["aucun", "candidat"]);
    expect(ex.requetes.some((q) => q.sql === SQL_PUBLICATIONS)).toBe(false);
  });

  it("requêtes de lecture : versions publiées, communes, consultables, sans effacement ni écriture", () => {
    expect(SQL_PUBLICATIONS).toMatch(/v\.etat = 'publiee'/);
    expect(SQL_PUBLICATIONS).toMatch(/v\.espace_id IS NULL/);
    expect(SQL_PUBLICATIONS).toMatch(/consultation' = 'autorise'/);
    expect(SQL_PUBLICATIONS).toMatch(/\$4::boolean OR v\.qualification = 'qualifiee'/);
    for (const q of [SQL_PUBLICATIONS, SQL_UNITE, SQL_PAYS, SQL_LIENS, SQL_SOURCES]) expect(q).not.toMatch(/INSERT|UPDATE|DELETE/);
  });
});

describe("premier rang du pays", () => {
  it("calculé sur les seules versions publiées et consultables (une version retirée ne fixe pas le rang)", () => {
    const sousRequete = SQL_PUBLICATIONS.slice(SQL_PUBLICATIONS.indexOf("SELECT min(t2.rang)"), SQL_PUBLICATIONS.indexOf("), pub AS"));
    expect(sousRequete).toContain("tv2.etat = 'publiee'");
    expect(sousRequete).toContain("tv2.espace_id IS NULL");
    expect(sousRequete).toContain("tv2.droits->>'consultation' = 'autorise'");
  });
});

