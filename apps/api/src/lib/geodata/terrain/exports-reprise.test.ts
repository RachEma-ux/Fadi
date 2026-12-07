/**
 * Reprise des exports après une perte de connexion (constat du 6 décembre 2026 sur `traiterUnExport`) : si l'accusé du
 * COMMIT se perd, effacer les octets laissait un export « prêt » sans fichier. Sans base : client simulé, volume réel.
 * Le chemin complet (COMMIT réussi ou annulé, puis relecture) est couvert sur base dans geodata-terrain-services.test.ts.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PoolClient } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reconcilierExports, traiterUnExport } from "./exports.js";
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
  const query = vi.fn(async (texte: string) => {
    requetes.push(texte);
    for (const [motif, r] of reponses) if (motif.test(texte)) { if (r instanceof Error) throw r; return { rows: r, rowCount: r.length }; }
    return { rows: [], rowCount: 0 };
  });
  return { c: { query } as unknown as PoolClient, requetes };
}

describe("reprise des exports après une perte de connexion", () => {
  it("connexion perdue pendant l'export : erreur remontée, octets gardés, aucun échec consigné ni ROLLBACK sur la connexion morte", async () => {
    repertoire("gdte_1");
    const { c, requetes } = client([
      [/FOR UPDATE SKIP LOCKED/, [{ id: "gdte_1", terrain_version_id: "v", format: "courbes-geojson", emprise: [0, 0, 1, 1], equidistance: 10 }]],
      [/geodata_terrain_versions/, perte()],
    ]);
    await expect(traiterUnExport(c, stockage)).rejects.toThrow(/Connection terminated/);
    expect(existsSync(join(racine, "exports", "gdte_1", "courbes.geojson"))).toBe(true);
    expect(requetes.some((r) => /etat = 'echec'/.test(r) || r === "ROLLBACK")).toBe(false);
  });

  const prise = (id: string) => [/^SELECT id, terrain_version_id/, [{ id, terrain_version_id: "v", format: "courbes-geojson", emprise: [0, 0, 1, 1], equidistance: 10 }]] as [RegExp, unknown[]];
  const controle = /^SELECT etat FROM geodata_terrain_exports WHERE id = \$1 FOR UPDATE SKIP LOCKED/;

  it("autre erreur : contrôle sous verrou de ligne, octets effacés et échec consigné", async () => {
    repertoire("gdte_2");
    const { c, requetes } = client([
      [controle, [{ etat: "en_attente" }]],
      [/FOR UPDATE SKIP LOCKED/, [{ id: "gdte_2", terrain_version_id: "v", format: "courbes-geojson", emprise: [0, 0, 1, 1], equidistance: 10 }]],
      [/geodata_terrain_versions/, new Error("version introuvable")],
    ]);
    expect(await traiterUnExport(c, stockage)).toBe(true);
    expect(existsSync(join(racine, "exports", "gdte_2"))).toBe(false);
    expect(requetes).toContain("ROLLBACK");
    const i = requetes.findIndex((r) => controle.test(r));
    expect(requetes[i - 1]).toBe("BEGIN");
    expect(requetes.findIndex((r) => /etat = 'echec'/.test(r))).toBeGreaterThan(i);
    expect(requetes.at(-1)).toBe("COMMIT");
  });

  // Revue de Dot sur #753 : après le ROLLBACK, un second travailleur peut prendre l'export et le terminer.
  it("autre erreur, export terminé entre-temps par un autre travailleur (« prêt ») : octets gardés, aucun échec", async () => {
    repertoire("gdte_3");
    const { c, requetes } = client([
      [controle, [{ etat: "pret" }]], prise("gdte_3"),
      [/geodata_terrain_versions/, new Error("version introuvable")],
    ]);
    expect(await traiterUnExport(c, stockage)).toBe(true);
    expect(existsSync(join(racine, "exports", "gdte_3", "courbes.geojson"))).toBe(true);
    expect(requetes.some((r) => /etat = 'echec'/.test(r))).toBe(false);
  });

  it("autre erreur, export en cours chez un autre travailleur (ligne verrouillée) : rien n'est effacé ni consigné", async () => {
    repertoire("gdte_4");
    const { c, requetes } = client([
      [controle, []], prise("gdte_4"),
      [/geodata_terrain_versions/, new Error("version introuvable")],
    ]);
    expect(await traiterUnExport(c, stockage)).toBe(true);
    expect(existsSync(join(racine, "exports", "gdte_4", "courbes.geojson"))).toBe(true);
    expect(requetes.some((r) => /etat = 'echec'/.test(r))).toBe(false);
  });

  it("autre erreur, contrôle coupé par la base : l'erreur remonte, octets gardés", async () => {
    repertoire("gdte_5");
    const { c, requetes } = client([
      [controle, perte()], prise("gdte_5"),
      [/geodata_terrain_versions/, new Error("version introuvable")],
    ]);
    await expect(traiterUnExport(c, stockage)).rejects.toThrow(/Connection terminated/);
    expect(existsSync(join(racine, "exports", "gdte_5", "courbes.geojson"))).toBe(true);
    expect(requetes.some((r) => /etat = 'echec'/.test(r))).toBe(false);
  });

  it("relecture : « prêt » gardé, « en attente » libre effacé, « en attente » verrouillé ailleurs gardé, sans export ou expiré effacé", async () => {
    for (const id of ["gdte_pret", "gdte_libre", "gdte_pris", "gdte_expire", "gdte_inconnu"]) repertoire(id);
    const { c, requetes } = client([
      [/FOR UPDATE SKIP LOCKED/, [{ id: "gdte_libre" }]],
      [/SELECT id, etat/, [{ id: "gdte_pret", etat: "pret" }, { id: "gdte_libre", etat: "en_attente" }, { id: "gdte_pris", etat: "en_attente" }, { id: "gdte_expire", etat: "expire" }]],
    ]);
    expect(await reconcilierExports(c, stockage)).toBe(3);
    const restants = ["gdte_pret", "gdte_libre", "gdte_pris", "gdte_expire", "gdte_inconnu"].filter((id) => existsSync(join(racine, "exports", id)));
    expect(restants).toEqual(["gdte_pret", "gdte_pris"]);
    expect(requetes[0]).toBe("BEGIN");
    expect(requetes.at(-1)).toBe("COMMIT");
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
