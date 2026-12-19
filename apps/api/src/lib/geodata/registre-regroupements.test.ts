import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Executeur, SourceConnexions } from "./archive-fichiers.js";
import { chargerRegroupements, chargerRegroupementsDans, lireMetierRegroupements, lireReferencesRegroupements, type FichiersRegroupements } from "./registre-regroupements.js";

const octetsRegistre = Buffer.from('{"registre":"synthétique"}');
const shaRegistre = createHash("sha256").update(octetsRegistre).digest("hex");
const blob = createHash("sha1").update(`blob ${octetsRegistre.length}\0`).update(octetsRegistre).digest("hex");
const json = (contenu: unknown) => Buffer.from(JSON.stringify(contenu));

function documents() {
  return {
    natures: {
      schema: "fadi/registre-natures/1",
      definitions: [
        { code: "N01", libelle: "Nature A", qualification: "Qualification du témoin A" },
        { code: "N02", libelle: "Nature B", qualification: "Qualification du témoin B" },
        { code: "N07", libelle: "Nature C", qualification: "Qualification du témoin C" },
      ],
      references: [
        { source_id: "ESSAI-A", nature: "N02", origine: "maquette témoin (principale)",
          natures_supplementaires: ["N07"], natures_supplementaires_origine: "prototype témoin (supplémentaire)" },
        { source_id: "ESSAI-B", nature: "inconnue", origine: "concept témoin (inconnue)" },
      ],
    },
    metier: {
      schema: "fadi-proposition/vue-metier/1",
      statut: "proposition_soumise_validation",
      blob_registre: blob,
      domaines: [{ id: "M01", nom: "Domaine témoin" }],
      rattachements: [{ code: "A04.01", domaines_metier: ["M01"], regle: "exception explicite à valider" }],
    },
    referentiels: {
      referentiels: [{
        nom: "Référentiel d’essai", referentiel: "Nature du référentiel", sous_familles: ["A04.01"],
        pistes: [
          { rang: 1, source_id: "ESSAI-B", libelle: "Piste B" },
          { rang: 2, source_id: "ESSAI-A", libelle: "Piste A" },
        ],
      }],
    },
  };
}

function fichiers(jeu = documents()): FichiersRegroupements {
  return { natures: json(jeu.natures), metier: json(jeu.metier), referentiels: json(jeu.referentiels) };
}

function executeur(options: { registreAbsent?: boolean; precedent?: string; provoquerEchec?: boolean; archiveDeja?: boolean; empreinteRegistre?: string; registreIncoherent?: boolean } = {}) {
  const requetes: { sql: string; valeurs: unknown[] }[] = [];
  let liberee = false;
  const client = {
    async query(sql: string, valeurs: unknown[] = []) {
      requetes.push({ sql, valeurs });
      if (sql.includes("FROM geodata_registre_chargements c")) {
        const rows = options.registreAbsent ? [] : [{ empreinte: options.empreinteRegistre ?? shaRegistre, contenu: octetsRegistre }];
        return { rows, rowCount: rows.length };
      }
      if (sql.includes("AS coherent")) return { rows: [{ coherent: !options.registreIncoherent }], rowCount: 1 };
      if (sql.includes("SELECT id FROM geodata_registre_sources")) {
        return { rows: [{ id: "ESSAI-A" }, { id: "ESSAI-B" }], rowCount: 2 };
      }
      if (sql.includes("SELECT code FROM geodata_registre_sous_familles")) return { rows: [{ code: "A04.01" }], rowCount: 1 };
      if (sql.includes("SELECT empreinte FROM geodata_registre_regroupements_chargements")) {
        const rows = options.precedent ? [{ empreinte: options.precedent }] : [];
        return { rows, rowCount: rows.length };
      }
      if (sql.includes("INSERT INTO geodata_fichiers")) return { rows: [], rowCount: options.archiveDeja ? 0 : 1 };
      if (sql.includes("SELECT 1 FROM geodata_fichiers")) return { rows: [{ un: 1 }], rowCount: 1 };
      if (sql.includes("INSERT INTO geodata_registre_regroupements_chargements")) return { rows: [{ id: "1" }], rowCount: 1 };
      if (sql.includes("INSERT INTO geodata_registre_sources_natures") && options.provoquerEchec) throw new Error("écriture interrompue");
      return { rows: [], rowCount: 0 };
    },
    release() { liberee = true; },
  };
  return {
    client: client as unknown as Executeur,
    pool: { connect: async () => client } as unknown as SourceConnexions,
    requetes,
    liberee: () => liberee,
    insertions: () => requetes.filter((r) => r.sql.startsWith("INSERT INTO")),
    lignes: (table: string) => JSON.parse(requetes.find((r) => r.sql.startsWith(`INSERT INTO ${table} (`))!.valeurs[1] as string) as unknown[],
  };
}

describe("SRC-0d — import des regroupements Source", () => {
  it("archive les octets, garde chaque provenance et conserve l’ordre des pistes", async () => {
    const ex = executeur();
    const livraison = fichiers();
    const bilan = await chargerRegroupementsDans(ex.client, livraison);
    expect(bilan).toMatchObject({ etat: "charge", references: 2, affectationsNature: 3, liensMetier: 1, referentiels: 1 });
    expect(ex.lignes("geodata_registre_sources_natures")).toEqual([
      { source_id: "ESSAI-A", rang: 1, nature: "N02", provenance: "maquette témoin (principale)" },
      { source_id: "ESSAI-A", rang: 2, nature: "N07", provenance: "prototype témoin (supplémentaire)" },
      { source_id: "ESSAI-B", rang: 1, nature: null, provenance: "concept témoin (inconnue)" },
    ]);
    expect(ex.lignes("geodata_registre_projection_metier")).toEqual([
      { sous_famille: "A04.01", domaine: "M01", regle: "exception explicite à valider", etat: "à valider" },
    ]);
    expect(ex.lignes("geodata_registre_referentiels_pistes")).toMatchObject([
      { rang: 1, source_id: "ESSAI-B" }, { rang: 2, source_id: "ESSAI-A" },
    ]);
    const archives = ex.insertions().filter((r) => r.sql.startsWith("INSERT INTO geodata_fichiers"));
    expect(archives.map((r) => r.valeurs[3])).toEqual([livraison.natures, livraison.metier, livraison.referentiels, octetsRegistre]);
    expect(archives[0]!.valeurs[0]).toMatch(/^registre\/archives-regroupements\/[0-9a-f]{64}\/natures.json$/);
    expect(archives.every((r) => r.sql.includes("archive_le, retire_le"))).toBe(true);
    const generation = ex.insertions().find((r) => r.sql.includes("statut_metier"));
    expect(generation?.valeurs[2]).toBe(archives[3]!.valeurs[0]);
    expect(generation?.valeurs.at(-1)).toBe("proposition_soumise_validation");
  });

  it("importe la matrice validée comme une nouvelle génération et conserve la règle métier", async () => {
    const livraison = fichiers();
    const proposition = documents().metier;
    const initial = await chargerRegroupementsDans(executeur().client, livraison);
    const ex = executeur({ precedent: initial.empreinte });
    livraison.metier = json({
      ...proposition, schema: "fadi/vue-metier/1", statut: "validee",
      validation: { date: "2026-12-09", origine: "Décision d’essai", blob_proposition: blob },
      rattachements: [{ ...proposition.rattachements[0], regle: "exception explicite" }],
    });
    const validee = await chargerRegroupementsDans(ex.client, livraison);
    expect(validee.empreinte).not.toBe(initial.empreinte);
    expect(ex.lignes("geodata_registre_projection_metier")).toEqual([
      { sous_famille: "A04.01", domaine: "M01", regle: "exception explicite", etat: "validé" },
    ]);
    expect(ex.insertions().find((r) => r.sql.includes("statut_metier"))?.valeurs.at(-1)).toBe("validee");
  });

  it("relit le même chargement sans ajouter d’archive, de génération ou de journal", async () => {
    const livraison = fichiers();
    const initial = await chargerRegroupementsDans(executeur().client, livraison);
    const ex = executeur({ precedent: initial.empreinte });
    expect(await chargerRegroupementsDans(ex.client, livraison)).toMatchObject({ etat: "inchange" });
    expect(ex.insertions()).toEqual([]);
  });

  it("une correction produit une autre adresse d’archive et réutilise les documents inchangés", async () => {
    const initial = executeur();
    const avant = await chargerRegroupementsDans(initial.client, fichiers());
    const jeu = documents();
    jeu.natures.references[0]!.origine = "Correction justifiée du témoin";
    const corrige = executeur({ precedent: avant.empreinte, archiveDeja: true });
    expect(await chargerRegroupementsDans(corrige.client, fichiers(jeu))).toMatchObject({ etat: "charge" });
    const chemins = (ex: typeof initial) => ex.insertions().filter((r) => r.sql.includes("INSERT INTO geodata_fichiers"))
      .map((r) => r.valeurs[0]);
    expect(chemins(corrige)[0]).not.toBe(chemins(initial)[0]);
    expect(chemins(corrige).slice(1)).toEqual(chemins(initial).slice(1));
    expect(corrige.requetes.some((r) => r.sql.startsWith("UPDATE geodata_fichiers"))).toBe(false);
  });

  it("refuse un registre absent, un code inconnu et un blob périmé avant toute écriture", async () => {
    const absent = executeur({ registreAbsent: true });
    await expect(chargerRegroupementsDans(absent.client, fichiers())).rejects.toThrow(/Charger le registre/);
    expect(absent.insertions()).toEqual([]);
    const inconnue = executeur();
    const jeu = documents();
    jeu.referentiels.referentiels[0]!.pistes[0]!.source_id = "INCONNUE";
    await expect(chargerRegroupementsDans(inconnue.client, fichiers(jeu))).rejects.toThrow(/code inconnu/);
    expect(inconnue.insertions()).toEqual([]);
    const perime = executeur();
    const ancienne = documents();
    ancienne.metier.blob_registre = "0".repeat(40);
    await expect(chargerRegroupementsDans(perime.client, fichiers(ancienne))).rejects.toThrow(/registre courant archivé/);
    expect(perime.insertions()).toEqual([]);
    const provenanceBrute = executeur({ empreinteRegistre: "0".repeat(64) });
    await expect(chargerRegroupementsDans(provenanceBrute.client, fichiers())).rejects.toThrow(/registre courant archivé/);
    expect(provenanceBrute.insertions()).toEqual([]);
    const concurrence = executeur({ registreIncoherent: true });
    await expect(chargerRegroupementsDans(concurrence.client, fichiers())).rejects.toThrow(/ne correspondent pas/);
    expect(concurrence.insertions()).toEqual([]);
  });

  it("refuse un doublon de nature ou une provenance supplémentaire absente", async () => {
    const ex = executeur();
    const double = documents();
    double.natures.references[0]!.natures_supplementaires = ["N02"];
    await expect(chargerRegroupementsDans(ex.client, fichiers(double))).rejects.toThrow(/doublon/);
    const incomplet = documents();
    const natures = { ...incomplet.natures, references: incomplet.natures.references.map(({ natures_supplementaires_origine: _origine, ...ligne }) => ligne) };
    await expect(chargerRegroupementsDans(ex.client, { ...fichiers(incomplet), natures: json(natures) })).rejects.toThrow(/provenance supplémentaire/);
    expect(ex.requetes).toEqual([]);
  });

  it("annule et libère la transaction si le rangement échoue après archivage", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "fadi-src-regroupements-"));
    try {
      const registre = join(dossier, "registre");
      mkdirSync(registre);
      const f = fichiers();
      writeFileSync(join(registre, "natures.json"), f.natures);
      writeFileSync(join(registre, "matrice-metier.json"), f.metier);
      writeFileSync(join(registre, "referentiels-logiques.json"), f.referentiels);
      const ex = executeur({ provoquerEchec: true });
      await expect(chargerRegroupements(ex.pool, dossier)).rejects.toThrow(/écriture interrompue/);
      expect(ex.requetes[0]?.sql).toBe("BEGIN");
      expect(ex.requetes.at(-1)?.sql).toBe("ROLLBACK");
      expect(ex.requetes.some((r) => r.sql === "COMMIT")).toBe(false);
      expect(ex.liberee()).toBe(true);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});

describe("SRC-0e — disponibilité de la matrice courante", () => {
  it("ne lit pas les liens métier de la génération historique quand la livraison est indisponible", async () => {
    const ex = executeur();
    const generation = {
      id: "1", empreinte: "historique", registreEmpreinte: shaRegistre, chargeLe: new Date(),
      statutMetier: "proposition_soumise_validation", metierDisponible: false,
    };
    expect(await lireMetierRegroupements(ex.client, generation)).toEqual({
      statut: null, domaines: [], motif: "matrice_metier_non_disponible",
    });
    expect(ex.requetes).toEqual([]);
    await lireReferencesRegroupements(ex.client, generation);
    expect(ex.requetes[0]?.valeurs).toEqual(["1", false, generation.statutMetier]);
  });

  it("projette des domaines uniques sans perdre les liens métier qui les justifient", async () => {
    const statut = "proposition_soumise_validation";
    const liensMetier = [
      { sousFamille: "A04.01", domaine: "M01", statut, regle: "exception explicite à valider", etat: "à valider" },
      { sousFamille: "A04.02", domaine: "M01", statut, regle: "héritage famille à valider", etat: "à valider" },
    ];
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "ESSAI-A", liensMetier }] });
    const resultats = await lireReferencesRegroupements({ query } as Executeur, {
      id: "1", empreinte: "courante", registreEmpreinte: shaRegistre, chargeLe: new Date(),
      statutMetier: statut, metierDisponible: true,
    });
    expect(query).toHaveBeenCalledWith(expect.any(String), ["1", true, statut]);
    expect(resultats).toEqual([{ id: "ESSAI-A", domainesMetier: ["M01"], liensMetier }]);
  });
});
