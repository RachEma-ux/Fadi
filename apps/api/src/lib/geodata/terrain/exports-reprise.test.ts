/**
 * Reprise des exports après une perte de connexion (constat X1 du 6 décembre 2026 : un accusé d'écriture perdu ne doit
 * pas effacer les octets d'un export « prêt ») et bail des prises (lot B5 : prise courte, plafond, travail hors
 * transaction). Sans base : client simulé, volume réel. Le chemin complet (écriture réussie ou non dont l'accusé se perd,
 * bail, plafond, relecture) est couvert sur base dans geodata-terrain-services.test.ts (CI, garde DB-3).
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PoolClient } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reconcilierExports, SQL_PRENDRE_EXPORT, TENTATIVES_EXPORT_MAX, traiterUnExport } from "./exports.js";
import { ficheSynthetique } from "./fixtures-synthetiques.js";
import { StockageTerrain } from "./stockage.js";

let racine: string;
let stockage: StockageTerrain;
beforeEach(async () => {
  racine = mkdtempSync(join(tmpdir(), "fadi-exports-reprise-"));
  stockage = new StockageTerrain(racine);
  await stockage.preparer();
});
afterEach(() => rmSync(racine, { recursive: true, force: true }));

const repertoire = (id: string) => {
  mkdirSync(join(racine, "exports", id), { recursive: true });
  writeFileSync(join(racine, "exports", id, "courbes.geojson"), "{}");
};
const perte = () => Object.assign(new Error("Connection terminated unexpectedly"), { code: "57P01" });

/** Client simulé : `reponses` associe un motif de requête à ses lignes (ou à une erreur levée). */
function client(reponses: [RegExp, unknown[] | Error][]) {
  const requetes: string[] = [];
  const query = vi.fn(async (texte: string, _parametres?: unknown[]) => {
    requetes.push(texte);
    for (const [motif, r] of reponses) if (motif.test(texte)) { if (r instanceof Error) throw r; return { rows: r, rowCount: r.length }; }
    return { rows: [], rowCount: 0 };
  });
  return { c: { query } as unknown as PoolClient, requetes, query };
}

const pris = (id: string, tentatives = 0) => ({ id, terrain_version_id: "v", format: "courbes-geojson", emprise: [0, 0, 1, 1], equidistance: 10, tentatives });

describe("durée de disponibilité des exports terrain (B6d)", () => {
  it.each([
    ["par défaut", undefined, 24],
    ["configurée", { dureeHeures: 6 }, 6],
  ] as const)("lie la durée %s à la publication", async (_cas, options, heures) => {
    const declaration = ficheSynthetique();
    const source = {
      id: "v", cle: declaration["cle"], produit: declaration["produit"], niveau: declaration["niveau"],
      etat: "publie", declaration, entete: { geographique: false, pas: [0.25, 0.25] },
      reference_verticale: declaration["referenceVerticale"], etat_le: new Date("2026-01-01T00:00:00Z"),
      srid_natif: 2056,
    };
    const { c, query } = client([
      [/FOR UPDATE SKIP LOCKED/, [pris("gdte_duree")]],
      [/FROM geodata_terrain_versions v/, [source]],
      [/SELECT DISTINCT equidistance/, [{ e: 10 }]],
      [/ST_AsGeoJSON\(ST_Transform/, [{ altitude: 10, geom: '{"type":"LineString","coordinates":[[6,46],[7,47]]}' }]],
      [/SET etat = 'pret'/, [{}]],
    ]);

    expect(await traiterUnExport(c, stockage, options)).toBe(true);
    const publication = query.mock.calls.find(([texte]) => texte.includes("SET etat = 'pret'"));
    expect(publication).toBeDefined();
    const [texte, valeurs] = publication!;
    const parametre = /expire_le = now\(\) \+ make_interval\(hours\s*=>\s*\$(\d+)::(?:int|integer)\)/.exec(texte)?.[1];
    expect(parametre, texte).toBeDefined();
    expect(valeurs?.[Number(parametre) - 1]).toBe(heures);
  });

  it.each([
    [undefined, 24],
    ["1", 1],
    ["6", 6],
    ["2147483647", 2_147_483_647],
  ] as const)("lit la durée d'export %s", async (valeur, heures) => {
    const { lireDureeExportsTerrainHeures } = await import("./exports.js");
    expect(lireDureeExportsTerrainHeures(valeur)).toBe(heures);
  });

  it.each(["", " ", "0", "-1", "1.5", "6h", "0x10", "2e1", "2147483648"])("refuse explicitement une durée invalide %j", async (valeur) => {
    const { lireDureeExportsTerrainHeures } = await import("./exports.js");
    expect(() => lireDureeExportsTerrainHeures(valeur)).toThrow(/GEODATA_TERRAIN_EXPORT_DUREE_HEURES/);
  });
});

describe("reprise des exports après une perte de connexion (X1) et bail des prises (B5)", () => {
  it("prise en transaction courte : tentative comptée, bail et jeton posés, puis travail hors transaction", async () => {
    const { c, requetes } = client([
      [/FOR UPDATE SKIP LOCKED/, [pris("gdte_0")]],
      [/geodata_terrain_versions/, new Error("version introuvable")],
    ]);
    await traiterUnExport(c, stockage);
    expect(requetes.slice(0, 4).map((r) => r.split(" ")[0])).toEqual(["BEGIN", "SELECT", "UPDATE", "COMMIT"]);
    expect(requetes[2]).toMatch(/tentatives = tentatives \+ 1, bail_expire_le = now\(\) \+ make_interval.*bail_jeton = \$3/);
    // Aucune transaction ouverte pendant la fabrication (constat X3) : plus de BEGIN après la prise.
    expect(requetes.slice(4).filter((r) => r === "BEGIN")).toEqual([]);
  });

  it("connexion perdue pendant l'export : erreur remontée, octets gardés, aucun échec consigné", async () => {
    repertoire("gdte_1");
    const { c, requetes } = client([
      [/FOR UPDATE SKIP LOCKED/, [pris("gdte_1")]],
      [/geodata_terrain_versions/, perte()],
    ]);
    await expect(traiterUnExport(c, stockage)).rejects.toThrow(/Connection terminated/);
    expect(existsSync(join(racine, "exports", "gdte_1", "courbes.geojson"))).toBe(true);
    expect(requetes.some((r) => /etat = 'echec'/.test(r))).toBe(false);
  });

  it("autre erreur : octets de la prise effacés, échec consigné par le seul détenteur du jeton", async () => {
    const { c, requetes } = client([
      [/FOR UPDATE SKIP LOCKED/, [pris("gdte_2", 1)]],
      [/geodata_terrain_versions/, new Error("version introuvable")],
    ]);
    expect(await traiterUnExport(c, stockage)).toBe(true);
    expect(existsSync(join(racine, "exports", "gdte_2", "2"))).toBe(false);
    const echec = requetes.find((r) => /etat = 'echec'/.test(r));
    expect(echec).toMatch(/AND bail_jeton = \$2/);
  });

  // Revue de Dot sur #753 (course entre deux travailleurs) : un autre travailleur qui a repris l'export après expiration
  // du bail travaille dans son propre répertoire ; l'échec de cette prise n'efface que le sien.
  it("autre erreur, export repris par un autre travailleur : seul le répertoire de cette prise part", async () => {
    mkdirSync(join(racine, "exports", "gdte_6", "3"), { recursive: true });
    writeFileSync(join(racine, "exports", "gdte_6", "3", "courbes.geojson"), "{}");
    const { c, requetes } = client([
      [/FOR UPDATE SKIP LOCKED/, [pris("gdte_6", 1)]],
      [/geodata_terrain_versions/, new Error("version introuvable")],
    ]);
    expect(await traiterUnExport(c, stockage)).toBe(true);
    expect(existsSync(join(racine, "exports", "gdte_6", "2"))).toBe(false);
    expect(existsSync(join(racine, "exports", "gdte_6", "3", "courbes.geojson"))).toBe(true);
    expect(requetes.find((r) => /etat = 'echec'/.test(r))).toMatch(/AND bail_jeton = \$2/);
  });

  it(`plafond : un export déjà pris ${TENTATIVES_EXPORT_MAX} fois sans issue est abandonné, motif consigné, octets effacés`, async () => {
    repertoire("gdte_3");
    const { c, requetes } = client([[/FOR UPDATE SKIP LOCKED/, [pris("gdte_3", TENTATIVES_EXPORT_MAX)]]]);
    expect(await traiterUnExport(c, stockage)).toBe(true);
    expect(requetes.find((r) => /etat = 'echec'/.test(r))).toBeDefined();
    expect(requetes.some((r) => /geodata_terrain_versions/.test(r))).toBe(false);
    expect(existsSync(join(racine, "exports", "gdte_3"))).toBe(false);
  });

  it("file vide ou exports sous bail actif : rien n'est pris (la requête de prise écarte les baux actifs)", async () => {
    const { c } = client([]);
    expect(await traiterUnExport(c, stockage)).toBe(false);
    expect(SQL_PRENDRE_EXPORT).toMatch(/bail_expire_le IS NULL OR bail_expire_le < now\(\)/);
  });

  it("relecture : « prêt » gardé, « en attente » sans prise effacé, « en attente » sous bail gardé, sans export ou expiré effacé", async () => {
    for (const id of ["gdte_pret", "gdte_libre", "gdte_pris", "gdte_expire", "gdte_inconnu"]) repertoire(id);
    const { c, requetes } = client([
      [/FOR UPDATE SKIP LOCKED/, [{ id: "gdte_libre", tentatives: 1 }]],
      [/SELECT id, etat/, [{ id: "gdte_pret", etat: "pret" }, { id: "gdte_libre", etat: "en_attente" }, { id: "gdte_pris", etat: "en_attente" }, { id: "gdte_expire", etat: "expire" }]],
    ]);
    expect(await reconcilierExports(c, stockage)).toBe(3);
    const restants = ["gdte_pret", "gdte_libre", "gdte_pris", "gdte_expire", "gdte_inconnu"].filter((id) => existsSync(join(racine, "exports", id)));
    expect(restants).toEqual(["gdte_pret", "gdte_pris"]);
    expect(requetes.find((r) => /FOR UPDATE SKIP LOCKED/.test(r))).toMatch(/bail_expire_le IS NULL OR bail_expire_le < now\(\)/);
    expect(requetes[0]).toBe("BEGIN");
    // Revue de Dot sur #753 : l'export libre est repris par la relecture (jeton remplacé, bail court) avant l'effacement,
    // et ce bail est validé avant que les octets partent ; il est rendu ensuite.
    const reprise = requetes.findIndex((r) => /SET bail_jeton = \$2/.test(r));
    const commit = requetes.indexOf("COMMIT");
    expect(reprise).toBeGreaterThan(0);
    expect(commit).toBeGreaterThan(reprise);
    expect(requetes.at(-1)).toMatch(/SET bail_jeton = NULL, bail_expire_le = NULL WHERE id = ANY\(\$1\) AND bail_jeton = \$2/);
  });

  it("relecture : les octets d'un export repris ne partent qu'après la validation de la reprise", async () => {
    repertoire("gdte_libre");
    let presentAuCommit: boolean | undefined;
    const requetes: string[] = [];
    const query = vi.fn(async (texte: string) => {
      requetes.push(texte);
      if (texte === "COMMIT") presentAuCommit = existsSync(join(racine, "exports", "gdte_libre"));
      if (/FOR UPDATE SKIP LOCKED/.test(texte)) return { rows: [{ id: "gdte_libre", tentatives: 1 }], rowCount: 1 };
      if (/SELECT id, etat/.test(texte)) return { rows: [{ id: "gdte_libre", etat: "en_attente" }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    expect(await reconcilierExports({ query } as unknown as PoolClient, stockage)).toBe(1);
    expect(presentAuCommit).toBe(true);
    expect(existsSync(join(racine, "exports", "gdte_libre"))).toBe(false);
  });

  it("relecture : coupure pendant la reprise, rien n'est effacé", async () => {
    repertoire("gdte_libre");
    const { c } = client([[/FOR UPDATE SKIP LOCKED/, perte()]]);
    await expect(reconcilierExports(c, stockage)).rejects.toThrow(/Connection terminated/);
    expect(existsSync(join(racine, "exports", "gdte_libre"))).toBe(true);
  });

  // Revue de Codex A sur #753 (ccfddf88) : si le bail court de la relecture expire pendant l'effacement, une prise
  // suivante peut déjà écrire ; la génération est figée à la reprise.
  it("relecture : seules les prises révolues partent, une prise plus récente que la reprise est gardée", async () => {
    for (const k of ["1", "2", "3"]) {
      mkdirSync(join(racine, "exports", "gdte_g", k), { recursive: true });
      writeFileSync(join(racine, "exports", "gdte_g", k, "courbes.geojson"), "{}");
    }
    writeFileSync(join(racine, "exports", "gdte_g", "ancien.geojson"), "{}");
    const { c } = client([
      [/FOR UPDATE SKIP LOCKED/, [{ id: "gdte_g", tentatives: 2 }]],
      [/SELECT id, etat/, [{ id: "gdte_g", etat: "en_attente" }]],
    ]);
    expect(await reconcilierExports(c, stockage)).toBe(1);
    expect(readdirSync(join(racine, "exports", "gdte_g"))).toEqual(["3"]);
  });

  it("relecture : un effacement impossible est journalisé et isolé, les autres exports sont nettoyés, le bail est rendu", async () => {
    for (const id of ["gdte_a", "gdte_b"]) repertoire(id);
    const refus = Object.assign(new Error("permission denied"), { code: "EACCES" });
    const s2 = Object.assign(Object.create(Object.getPrototypeOf(stockage) as object) as StockageTerrain, stockage, {
      entreesExport: async (id: string) => { if (id === "gdte_a") throw refus; return stockage.entreesExport(id); },
    });
    const journal: string[] = [];
    const { c, requetes } = client([
      [/FOR UPDATE SKIP LOCKED/, [{ id: "gdte_a", tentatives: 1 }, { id: "gdte_b", tentatives: 1 }]],
      [/SELECT id, etat/, [{ id: "gdte_a", etat: "en_attente" }, { id: "gdte_b", etat: "en_attente" }]],
    ]);
    expect(await reconcilierExports(c, s2, (l) => journal.push(l))).toBe(1);
    expect(existsSync(join(racine, "exports", "gdte_a", "courbes.geojson"))).toBe(true);
    expect(existsSync(join(racine, "exports", "gdte_b"))).toBe(false);
    expect(journal).toEqual([expect.stringMatching(/gdte_a.*EACCES/)]);
    expect(requetes.at(-1)).toMatch(/SET bail_jeton = NULL, bail_expire_le = NULL/);
  });

  it("relecture sans répertoire : aucune requête", async () => {
    const { c, requetes } = client([]);
    expect(await reconcilierExports(c, stockage)).toBe(0);
    expect(requetes).toEqual([]);
  });

  it("relecture coupée par la base : rien n'est effacé, l'erreur remonte", async () => {
    repertoire("gdte_x");
    const { c } = client([[/SELECT id, etat/, perte()]]);
    await expect(reconcilierExports(c, stockage)).rejects.toThrow(/Connection terminated/);
    expect(existsSync(join(racine, "exports", "gdte_x"))).toBe(true);
  });
});
