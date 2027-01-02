import { describe, expect, it } from "vitest";
import { direReleve, relever } from "./unites-site-controle.js";

describe("comptage des unités du site", () => {
  it("ne dit que des nombres, dans un ordre fixe, et sa limite", () => {
    const lignes = direReleve({ sites: { deg: 1, ft: 2, corrige: 3 }, etape01: {}, etudes: { revisions: 5, etudes: 4 } });
    expect(lignes).toHaveLength(4);
    expect(lignes[0]).toContain("2 pieds, 1 degrés, 3 revenue au mètre");
    expect(lignes[1]).toContain("aucune incohérence");
    expect(lignes[2]).toContain("4, en 5 révisions");
    expect(lignes[3]).toContain("Rien n’a été modifié");
  });

  it("n'exécute que des lectures et ne rend que des comptes", async () => {
    const vues: string[] = [];
    const releve = await relever({ query: (sql) => { vues.push(sql); return Promise.resolve({ rows: sql.includes("studio05") ? [{ revisions: 0, etudes: 0 }] : [{ categorie: "ft", nombre: 1 }] }); } });
    expect(vues).toHaveLength(3);
    for (const sql of vues) {
      expect(sql).toMatch(/^(SELECT|WITH)/);
      expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|nom|sommets|vertices)\b/);
    }
    expect(releve).toEqual({ sites: { ft: 1 }, etape01: { ft: 1 }, etudes: { revisions: 0, etudes: 0 } });
  });
});
