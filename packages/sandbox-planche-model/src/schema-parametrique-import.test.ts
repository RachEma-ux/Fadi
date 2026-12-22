/** F18 · import d'un schéma JSON : validé avant tout effet, taille bornée, motif de refus lisible, rien d'exécuté. */
import { describe, expect, it } from "vitest";
import { compilerSchema } from "./schema-parametrique.js";
import { lireSchemaImporte, MAX_OCTETS_SCHEMA_IMPORT } from "./schema-parametrique-import.js";

const schema = { version: 2, id: "volume", nom: "Volume coté", noeuds: [
  { id: "zero", type: "parametre", valeur: 0 }, { id: "un", type: "parametre", valeur: 1 },
  { id: "boite", type: "geometrie", forme: "boite", origine: ["zero", "zero", "zero"], mesure: ["un", "un", "un"] },
] };

describe("F18 · lireSchemaImporte", () => {
  it("relit un schéma exporté tel quel (export → import)", () => {
    const exporte = compilerSchema(schema);
    if (!exporte.ok) throw new Error("témoin invalide");
    const r = lireSchemaImporte(JSON.stringify(exporte.schema, null, 2) + "\n", []);
    expect(r).toEqual({ ok: true, schema: exporte.schema, renomme: false });
  });
  it("accepte la marque d'ordre des octets en tête", () => {
    expect(lireSchemaImporte("\ufeff" + JSON.stringify(schema), []).ok).toBe(true);
  });
  it("un identifiant déjà pris reçoit un suffixe libre, le contenu ne change pas", () => {
    const r = lireSchemaImporte(JSON.stringify(schema), ["volume", "volume-2"]);
    expect(r.ok && r.schema.id).toBe("volume-3");
    expect(r.ok && r.renomme).toBe(true);
    expect(r.ok && [...r.schema.noeuds].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...schema.noeuds].sort((a, b) => a.id.localeCompare(b.id)));
  });
  it("refuse un fichier trop lourd avant de le lire", () => {
    const lourd = JSON.stringify({ ...schema, nom: "x" }) + " ".repeat(MAX_OCTETS_SCHEMA_IMPORT);
    expect(lireSchemaImporte(lourd, [])).toEqual({ ok: false, raison: "taille" });
    expect(lireSchemaImporte("é".repeat(MAX_OCTETS_SCHEMA_IMPORT / 2 + 1), [])).toEqual({ ok: false, raison: "taille" });
  });
  it("refuse un texte qui n'est pas du JSON", () => {
    expect(lireSchemaImporte("{version:2}", [])).toEqual({ ok: false, raison: "json" });
    expect(lireSchemaImporte("", [])).toEqual({ ok: false, raison: "json" });
  });
  it("refuse une clé inconnue, du code ou un prototype glissé dans le fichier", () => {
    expect(lireSchemaImporte(JSON.stringify({ ...schema, code: "planche.supprimer()" }), [])).toMatchObject({ ok: false, raison: "forme" });
    expect(lireSchemaImporte(`{"__proto__":{"x":1},${JSON.stringify(schema).slice(1)}`, [])).toMatchObject({ ok: false, raison: "forme" });
    const noeudScript = { ...schema, noeuds: [...schema.noeuds, { id: "s", type: "script", code: "x" }] };
    expect(lireSchemaImporte(JSON.stringify(noeudScript), [])).toMatchObject({ ok: false, raison: "forme" });
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
  it("donne le motif de la validation : référence absente, boucle, limite", () => {
    const orphelin = { ...schema, noeuds: [schema.noeuds[0], schema.noeuds[2]] };
    expect(lireSchemaImporte(JSON.stringify(orphelin), [])).toMatchObject({ ok: false, raison: "reference" });
    const boucle = { version: 2, id: "b", nom: "b", noeuds: [
      { id: "a", type: "calcul", operation: "addition", a: "c", b: "c" }, { id: "c", type: "calcul", operation: "addition", a: "a", b: "a" }] };
    expect(lireSchemaImporte(JSON.stringify(boucle), [])).toMatchObject({ ok: false, raison: "cycle" });
    const trop = { ...schema, noeuds: Array.from({ length: 65 }, (_, i) => ({ id: `p${i}`, type: "parametre", valeur: i })) };
    expect(lireSchemaImporte(JSON.stringify(trop), [])).toMatchObject({ ok: false, raison: "limite" });
  });
});
