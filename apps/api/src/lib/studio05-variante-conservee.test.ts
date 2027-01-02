import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import { definitionContrainteVariante, sqlBordVariante } from "./geodata/contrainte-variante.js";
import { definitionRatioVariante, sqlRatioVariante } from "./geodata/ratio-variante.js";
import { definitionContrainteVariante2, definitionRatioVariante2, sqlBordVarianteConservee, sqlRatioVarianteConservee } from "./studio05-variante-conservee.js";

vi.mock("../db/client.js", () => ({ pool: {}, db: {} }));

const empreinte = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
/** Requête sans la seule clause qui choisit le contour de la variante. */
const sansContour = (sql: string) => sql.replace(/(variante AS MATERIALIZED \(\n[^\n]*\n)[\s\S]*?\n\), (source|voisins)/, "$1), $2");

it("la révision 2 ne change que la provenance du contour", () => {
  expect(sansContour(sqlRatioVarianteConservee)).toBe(sansContour(sqlRatioVariante));
  expect(sansContour(sqlBordVarianteConservee)).toBe(sansContour(sqlBordVariante));
  for (const sql of [sqlRatioVarianteConservee, sqlBordVarianteConservee]) {
    expect(sql).toContain("studio05_contours");
    expect(sql).toContain("z.espace_id=$1 AND z.nature='zone' AND z.etat='active'");
  }
  const { version, geometrieVariante, provenanceContour, nonEvalue, limites, ...reste } = definitionRatioVariante2;
  const { version: _v, nonEvalue: n1, limites: l1, ...reste1 } = definitionRatioVariante;
  expect([version, reste]).toEqual([2, reste1]);
  expect(nonEvalue).not.toBe(n1);
  expect(limites.slice(0, l1.length)).toEqual(l1);
  expect(geometrieVariante).toBe(definitionContrainteVariante2.geometrieVariante);
  expect(provenanceContour).toContain("copie gardée");
  expect(definitionContrainteVariante2).toMatchObject({ id: definitionContrainteVariante.id, version: 2, mesure: "emprise-couche-sur-variante, révision 2" });
});

it("fige le texte soumis à l'admission : toute modification demande une nouvelle décision", () => {
  expect([empreinte(definitionRatioVariante2), empreinte(definitionContrainteVariante2)]).toEqual([
    "7b2b8e342fdb8e264b1e9e453dfcb57a0b9520c3079c64cb06ae51a29f4ce93e", "ba5935b976495729cb1d8e74877b24c593501a6faf5e7f5d74726b7d146314fb",
  ]);
});
