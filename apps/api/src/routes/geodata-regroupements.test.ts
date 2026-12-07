/** PR-S1 : import et lecture sur la seule base de recette attestée DB-3, avec registre synthétique. */
import { createHash, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { transaction, type Executeur } from "../lib/geodata/acces.js";
import { CHEMIN_MATRICE_METIER, chargerRegroupementsDans, type FichiersRegroupements } from "../lib/geodata/registre-regroupements.js";
import { CHEMIN_REGISTRE_SOURCES, chargerRegistreDans } from "../lib/geodata/registre-sources.js";
import { inscrire } from "../test-helpers/inscription.js";

const API = "/geodata/api";
const app = createApp();
const suffixe = randomUUID().slice(0, 8);
const A = `source-essai-a-${suffixe}`;
const B = `source-essai-b-${suffixe}`;
const T1 = "Territoire d’essai A";
const T2 = "Territoire d’essai B";
const PRODUCTEUR_A = "Producteur témoin A / Producteur témoin B";
const PRODUCTEUR_B = "Producteur témoin B / Producteur témoin A";
const json = (valeur: unknown) => Buffer.from(JSON.stringify(valeur));

const sources = [
  { id: A, producteur: PRODUCTEUR_A, territoire_declare: T1 },
  { id: B, producteur: PRODUCTEUR_B, territoire_declare: T2 },
].map((source) => ({
  ...source, jeu_ou_service: "Produit documentaire synthétique", niveau_preuve: "Z", preuve: "Témoin",
  acces: "Non testé", formats: "Essai", licence_indicative: "Non qualifiée", limites: "Aucun accès",
  statut: "essai", verification_connecteur: "non_testee", couverture_effective: "inconnue", stockage_effectif: "inconnu",
  droits: {}, politique_candidate: [], taxonomie: ["Z91.01", "Z91.02"], autorisation_exploitation: false,
}));

const registre = json({
  schema: "fadi-geodata/source-registry-seed/2",
  "légende_preuves": { Z: "Documentée (synthétique)" },
  taxonomie: {
    domaines: { Z: "Domaine témoin" }, familles: { Z91: "Famille témoin" },
    sous_familles: [
      { code: "Z91.01", nom: "Sous-famille A", famille: "Z91", pistes_ordonnees: [A, B] },
      { code: "Z91.02", nom: "Sous-famille B", famille: "Z91", pistes_ordonnees: [B, A] },
    ],
  },
  sources,
});

const blob = createHash("sha1").update(`blob ${registre.length}\0`).update(registre).digest("hex");
const empreinteRegistre = createHash("sha256").update(registre).digest("hex");
const fichiers: FichiersRegroupements = {
  natures: json({
    schema: "fadi/registre-natures/1",
    definitions: [
      { code: "N01", libelle: "Opposable", qualification: "Témoin non établi" },
      { code: "N02", libelle: "Nature témoin A", qualification: "Essai" },
      { code: "N07", libelle: "Nature témoin B", qualification: "Essai" },
    ],
    references: [
      { source_id: A, nature: "N02", origine: "maquette témoin", natures_supplementaires: ["N07"],
        natures_supplementaires_origine: "prototype témoin" },
      { source_id: B, nature: "N07", origine: "concept témoin" },
    ],
  }),
  metier: json({
    schema: "fadi-proposition/vue-metier/1",
    statut: "proposition_soumise_validation",
    blob_registre: blob,
    domaines: [{ id: "M01", nom: "Domaine métier témoin" }],
    rattachements: [
      { code: "Z91.01", domaines_metier: ["M01"], regle: "exception explicite à valider" },
      { code: "Z91.02", domaines_metier: ["M01"], regle: "héritage famille à valider" },
    ],
  }),
  referentiels: json({
    referentiels: [{ nom: "Témoin", referentiel: "Référentiel témoin", sous_familles: ["Z91.01", "Z91.02"], pistes: [
      { rang: 1, source_id: B, libelle: "Piste B" }, { rang: 2, source_id: A, libelle: "Piste A" },
    ] }],
  }),
};

interface ArchiveAvant {
  chemin: string;
  role: string;
  source_cle: string | null;
  type_media: string;
  taille: string;
  empreinte: string;
  contenu: Buffer;
  archive_le: Date;
  retire_le: Date | null;
}

let registreCharge = false;
const cheminsLivres = [CHEMIN_REGISTRE_SOURCES, CHEMIN_MATRICE_METIER];
const archivesAvant = new Map<string, ArchiveAvant>();
let registreAvant: Buffer | undefined;
const a = request.agent(app);

async function livrerMatrice(ex: Executeur, contenu: Buffer) {
  const empreinte = createHash("sha256").update(contenu).digest("hex");
  await ex.query(
    `INSERT INTO geodata_fichiers (chemin, role, type_media, taille, empreinte, contenu)
     VALUES ($1, 'registre', 'application/json', $2, $3, $4)
     ON CONFLICT (chemin) DO UPDATE SET role = EXCLUDED.role, type_media = EXCLUDED.type_media,
       taille = EXCLUDED.taille, empreinte = EXCLUDED.empreinte, contenu = EXCLUDED.contenu,
       archive_le = now(), retire_le = NULL`,
    [CHEMIN_MATRICE_METIER, contenu.length, empreinte, contenu],
  );
}

beforeAll(async () => {
  const { rows } = await pool.query<ArchiveAvant>(
    "SELECT chemin, role, source_cle, type_media, taille, empreinte, contenu, archive_le, retire_le FROM geodata_fichiers WHERE chemin = ANY($1::text[])",
    [cheminsLivres],
  );
  for (const archive of rows) archivesAvant.set(archive.chemin, archive);
  const [charge] = (await pool.query<{ empreinte: string }>(
    "SELECT empreinte FROM geodata_registre_chargements ORDER BY charge_le DESC, empreinte LIMIT 1",
  )).rows;
  if (charge) {
    const archive = archivesAvant.get(CHEMIN_REGISTRE_SOURCES);
    if (!archive || archive.empreinte !== charge.empreinte) throw new Error("Registre de recette initial sans archive courante.");
    registreAvant = archive.contenu;
  }
  await transaction(async (ex) => {
    await chargerRegistreDans(ex, registre);
    await livrerMatrice(ex, fichiers.metier);
  });
  registreCharge = true;
  expect((await inscrire(a, `source-${suffixe}@example.com`, "correct-horse-battery")).status).toBe(201);
});

afterAll(async () => {
  try {
    if (!registreCharge) return;
    await transaction(async (ex) => {
      const archives = (await ex.query<{ fichier_registre: string; fichier_natures: string; fichier_metier: string; fichier_referentiels: string }>(
        `DELETE FROM geodata_registre_regroupements_chargements WHERE registre_empreinte = $1
         RETURNING fichier_registre, fichier_natures, fichier_metier, fichier_referentiels`,
        [empreinteRegistre],
      )).rows;
      if (registreAvant) await chargerRegistreDans(ex, registreAvant);
      // Seulement les lignes introduites par ce témoin. Les fichiers de suites API partagent la même base.
      await ex.query("DELETE FROM geodata_registre_liens WHERE empreinte_registre = $1", [empreinteRegistre]);
      await ex.query("DELETE FROM geodata_registre_sources WHERE empreinte_registre = $1", [empreinteRegistre]);
      await ex.query("DELETE FROM geodata_registre_sous_familles WHERE empreinte_registre = $1", [empreinteRegistre]);
      await ex.query("DELETE FROM geodata_registre_familles WHERE empreinte_registre = $1", [empreinteRegistre]);
      await ex.query("DELETE FROM geodata_registre_domaines WHERE empreinte_registre = $1", [empreinteRegistre]);
      await ex.query("DELETE FROM geodata_registre_niveaux_preuve WHERE empreinte_registre = $1", [empreinteRegistre]);
      await ex.query("DELETE FROM geodata_registre_chargements WHERE empreinte = $1", [empreinteRegistre]);
      await ex.query("DELETE FROM geodata_fichiers WHERE chemin = ANY($1::text[])", [archives.flatMap((ligne) => Object.values(ligne))]);
      for (const chemin of cheminsLivres) {
        const f = archivesAvant.get(chemin);
        if (f) {
          await ex.query(
            `UPDATE geodata_fichiers SET role = $2, source_cle = $3, type_media = $4, taille = $5,
               empreinte = $6, contenu = $7, archive_le = $8, retire_le = $9 WHERE chemin = $1`,
            [chemin, f.role, f.source_cle, f.type_media, f.taille, f.empreinte, f.contenu, f.archive_le, f.retire_le],
          );
        } else {
          await ex.query("DELETE FROM geodata_fichiers WHERE chemin = $1", [chemin]);
        }
      }
    });
  } finally {
    await pool.end();
  }
});

describe("SRC-0e — API de regroupement Source", () => {
  it("exige un compte et déclare explicitement le socle de regroupement absent", async () => {
    expect((await request(app).get(`${API}/registre/natures`)).status).toBe(401);
    await pool.query("DELETE FROM geodata_registre_regroupements_chargements WHERE registre_empreinte = $1", [empreinteRegistre]);
    const vide = await a.get(`${API}/registre/natures`);
    expect(vide.status).toBe(200);
    expect(vide.body).toEqual({ regroupements: null, motif: "regroupements_non_charges" });
  });

  it("réutilise l'import, sert les quatre routes, garde la preuve et ne déduit aucune couverture", async () => {
    const charge = () => transaction((ex) => chargerRegroupementsDans(ex, fichiers));
    await charge();
    const initial = await charge();
    expect(initial.etat).toBe("inchange");
    const invalide = json({ ...JSON.parse(fichiers.metier.toString("utf8")), blob_registre: "0".repeat(40) });
    await expect(transaction((ex) => chargerRegroupementsDans(ex, { ...fichiers, metier: invalide })))
      .rejects.toThrow(/registre courant archivé/);

    const natures = await a.get(`${API}/registre/natures`);
    expect(natures.status).toBe(200);
    expect(natures.body.regroupements.revision).toBe(initial.empreinte);
    expect(natures.headers["cache-control"]).toBe("private, no-store");
    expect(natures.body.natures).toEqual([
      expect.objectContaining({ code: "N01", references: 0, principales: 0 }),
      expect.objectContaining({ code: "N02", references: 1, principales: 1 }),
      expect.objectContaining({ code: "N07", references: 2, principales: 1 }),
    ]);
    const metier = await a.get(`${API}/registre/metier`);
    expect(metier.status).toBe(200);
    expect(metier.body).toMatchObject({
      statut: "proposition_soumise_validation",
      domaines: [{ code: "M01", rattachements: [
        { sousFamille: "Z91.01", famille: "Z91", regle: "exception explicite à valider", etat: "à valider" },
        { sousFamille: "Z91.02", famille: "Z91", regle: "héritage famille à valider", etat: "à valider" },
      ] }],
    });
    const referentiels = await a.get(`${API}/registre/referentiels`);
    expect(referentiels.status).toBe(200);
    expect(referentiels.body.referentiels[0].pistes.map((p: { sourceId: string }) => p.sourceId)).toEqual([B, A]);

    const selection = await a.get(`${API}/registre/selection`).query({ familles: "M01", natures: "N07", territoire: T1 });
    expect(selection.status).toBe(200);
    expect(selection.headers["server-timing"]).toMatch(/^geodata-selection;dur=/);
    expect(selection.body).toMatchObject({
      references: [{ id: A, natures: [
        { code: "N02", rang: 1, provenance: "maquette témoin" },
        { code: "N07", rang: 2, provenance: "prototype témoin" },
      ] }],
      compteurs: { references: 1, fournisseurs: null, libellesProducteursDeclares: 1, sousFamilles: 2, produits: null },
      pairesRecouvrement: 1,
      territoireFiltre: { libelle: T1, portee: "déclaré" },
    });
    expect(selection.body.references[0]).not.toHaveProperty("couvertureEffective");
    const n01 = await a.get(`${API}/registre/selection`).query({ natures: "N01" });
    expect(n01.body).toMatchObject({ references: [], motifs: ["opposabilite_non_attestee"] });
    expect((await a.get(`${API}/registre/selection`).query({ natures: "N07-non-valide" })).status).toBe(400);
    expect((await a.get(`${API}/registre-sources`)).body.registre.sources).toEqual([
      expect.objectContaining({ id: A, autorisation_exploitation: false }),
      expect.objectContaining({ id: B, autorisation_exploitation: false }),
    ]);

    const naturesCorrigees = JSON.parse(fichiers.natures.toString("utf8"));
    naturesCorrigees.references[0].origine = "Correction attestée du témoin";
    const nouvelle = await transaction((ex) => chargerRegroupementsDans(ex, { ...fichiers, natures: json(naturesCorrigees) }));
    expect(nouvelle.empreinte).not.toBe(initial.empreinte);
    const [preuves] = (await pool.query<{ natures: Buffer; registre: Buffer; historique: boolean }>(
      `SELECT n.contenu AS natures, r.contenu AS registre, n.retire_le IS NOT NULL AS historique
         FROM geodata_registre_regroupements_chargements c
         JOIN geodata_fichiers n ON n.chemin = c.fichier_natures
         JOIN geodata_fichiers r ON r.chemin = c.fichier_registre
        WHERE c.empreinte = $1 AND c.registre_empreinte = $2`,
      [initial.empreinte, empreinteRegistre],
    )).rows;
    expect(preuves).toEqual({ natures: fichiers.natures, registre, historique: true });
    // Un registre incohérent (en-tête et lignes d’import différents) ne peut pas servir une génération mixte.
    await pool.query("UPDATE geodata_registre_sources SET empreinte_registre = $1 WHERE id = $2", ["0".repeat(64), A]);
    try {
      expect((await a.get(`${API}/registre/selection`)).body).toEqual({
        regroupements: null, motif: "regroupements_non_charges",
      });
    } finally {
      await pool.query("UPDATE geodata_registre_sources SET empreinte_registre = $1 WHERE id = $2", [empreinteRegistre, A]);
    }
  });

  it("désactive la projection si la matrice livrée est retirée ou remplacée, et conserve les preuves", async () => {
    const generation = await transaction((ex) => chargerRegroupementsDans(ex, fichiers));
    const lireMetier = () => a.get(`${API}/registre/metier`);
    const selection = (familles: string) => a.get(`${API}/registre/selection`).query({ familles });
    const indisponible = { statut: null, motif: "matrice_metier_non_disponible" };
    expect((await lireMetier()).body.statut).toBe("proposition_soumise_validation");
    try {
      await pool.query("UPDATE geodata_fichiers SET retire_le = now() WHERE chemin = $1", [CHEMIN_MATRICE_METIER]);
      expect((await lireMetier()).body).toMatchObject({ ...indisponible, domaines: [], regroupements: { revision: generation.empreinte } });
      expect((await selection("M01")).body).toMatchObject({ metier: indisponible, references: [] });
      expect((await selection("M01,Z91")).body).toMatchObject({
        metier: indisponible, references: [
          { id: A, domainesMetier: [], liensMetier: [] }, { id: B, domainesMetier: [], liensMetier: [] },
        ],
      });
      expect((await a.get(`${API}/registre/natures`)).body.natures).toHaveLength(3);
      expect((await a.get(`${API}/registre/referentiels`)).body.referentiels).toHaveLength(1);

      const autreMatrice = Buffer.concat([fichiers.metier, Buffer.from("\n")]);
      await transaction((ex) => livrerMatrice(ex, autreMatrice));
      expect((await lireMetier()).body).toMatchObject({ ...indisponible, domaines: [] });
      expect((await selection("M01")).body).toMatchObject({ metier: indisponible, references: [] });

      const [archive] = (await pool.query<{ contenu: Buffer; retireLe: Date }>(
        `SELECT f.contenu, f.retire_le AS "retireLe"
           FROM geodata_registre_regroupements_chargements g JOIN geodata_fichiers f ON f.chemin = g.fichier_metier
          WHERE g.empreinte = $1 AND g.registre_empreinte = $2`,
        [generation.empreinte, empreinteRegistre],
      )).rows;
      expect(archive).toEqual({ contenu: fichiers.metier, retireLe: expect.any(Date) });
    } finally {
      await transaction((ex) => livrerMatrice(ex, fichiers.metier));
    }
    expect((await lireMetier()).body).toMatchObject({ statut: "proposition_soumise_validation", regroupements: { revision: generation.empreinte } });
    expect((await selection("M01")).body.references).toHaveLength(2);
  });

  it("expose le statut, la règle et l’état de chaque lien métier d’une référence sélectionnée", async () => {
    await transaction((ex) => chargerRegroupementsDans(ex, fichiers));
    const reponse = await a.get(`${API}/registre/selection`).query({ familles: "M01", territoire: T1 });
    const statut = "proposition_soumise_validation";
    expect(reponse.status).toBe(200);
    expect(reponse.body.metier).toEqual({ statut });
    expect(reponse.body.references).toHaveLength(1);
    expect(reponse.body.references[0]).toMatchObject({
      id: A, domainesMetier: ["M01"], liensMetier: [
        { sousFamille: "Z91.01", domaine: "M01", statut, regle: "exception explicite à valider", etat: "à valider" },
        { sousFamille: "Z91.02", domaine: "M01", statut, regle: "héritage famille à valider", etat: "à valider" },
      ],
    });
  });

  it("distingue le filtre documentaire de l’identité qualifiée des fournisseurs", async () => {
    await transaction((ex) => chargerRegroupementsDans(ex, fichiers));
    const toutes = await a.get(`${API}/registre/selection`);
    expect(toutes.status).toBe(200);
    expect(toutes.body.compteurs).toMatchObject({ references: 2, fournisseurs: null, libellesProducteursDeclares: 2 });
    const filtree = await a.get(`${API}/registre/selection`).query({ fournisseurs: PRODUCTEUR_A });
    expect(filtree.status).toBe(200);
    expect(filtree.body.references.map((reference: { id: string }) => reference.id)).toEqual([A]);
    expect(filtree.body.compteurs).toMatchObject({ references: 1, fournisseurs: null, libellesProducteursDeclares: 1 });
  });
});
