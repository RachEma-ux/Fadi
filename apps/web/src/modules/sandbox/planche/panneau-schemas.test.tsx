/** F18 · import d'un schéma JSON dans le panneau Schémas : bouton et icône, taille bornée avant lecture, motif lisible. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MAX_OCTETS_SCHEMA_IMPORT } from "@parcours/sandbox-planche-model";
import { brouillonNonApplique, lireFichierSchema, messageImportSchema, PanneauSchemas } from "./panneau-schemas";
import { t } from "../messages";

const schema = { version: 2, id: "volume", nom: "Volume", noeuds: [{ id: "un", type: "parametre", valeur: 1 },
  { id: "boite", type: "geometrie", forme: "boite", origine: ["un", "un", "un"], mesure: ["un", "un", "un"] }] };
const fichier = (texte: string, size = texte.length) => ({ size, text: vi.fn(async () => texte) });
const props = (lecture: boolean) => ({ schemas: {}, lecture, calcul: false, pret: true, raison: null, onBrouillon: vi.fn(), onAppliquer: vi.fn(() => true) });

describe("F18 · import d'un schéma", () => {
  it("un fichier trop lourd est refusé sans être lu", async () => {
    const f = fichier("{}", MAX_OCTETS_SCHEMA_IMPORT + 1);
    expect(await lireFichierSchema(f, [])).toEqual({ ok: false, raison: "taille" });
    expect(f.text).not.toHaveBeenCalled();
  });
  it("un schéma valide est reçu ; un identifiant pris est renommé et le message le dit", async () => {
    const r = await lireFichierSchema(fichier(JSON.stringify(schema)), ["volume"]);
    expect(r.ok && r.schema.id).toBe("volume-2");
    expect(messageImportSchema(r)).toContain("« volume-2 »");
    expect(messageImportSchema(r)).toContain("Rien n’a été calculé");
  });
  it("chaque refus a un motif lisible", async () => {
    expect(messageImportSchema({ ok: false, raison: "taille" })).toBe("Fichier refusé : il dépasse 64 Ko.");
    expect(messageImportSchema(await lireFichierSchema(fichier("pas du json"), []))).toBe("Fichier refusé : ce n’est pas un JSON lisible.");
    expect(messageImportSchema({ ok: false, raison: "cycle", noeud: "a" })).toBe("Fichier refusé : Ces connexions forment une boucle. (a)");
  });
  it("bouton Importer avec son icône à côté de l'exemple, absent en lecture seule", () => {
    const html = renderToStaticMarkup(createElement(PanneauSchemas, props(false)));
    expect(html).toMatch(/data-planche-schema-importer[^>]*>[\s\S]*?file-import[\s\S]*?Importer un schéma/);
    expect(html).toMatch(/type="file" accept="\.json,application\/json" hidden/);
    expect(renderToStaticMarkup(createElement(PanneauSchemas, props(true)))).not.toContain("data-planche-schema-importer");
  });
  it("un import qui remplacerait un brouillon non appliqué demande confirmation ; un brouillon enregistré ou vide, non", () => {
    const enregistre = schema as unknown as Parameters<typeof brouillonNonApplique>[0] & object;
    const schemas = { volume: { schema: enregistre } };
    expect(brouillonNonApplique(null, schemas)).toBe(false);
    expect(brouillonNonApplique({ ...enregistre, noeuds: [] }, {})).toBe(false);
    // Schéma enregistré vidé de ses nœuds, ou nouveau schéma seulement renommé : du travail aussi.
    expect(brouillonNonApplique({ ...enregistre, noeuds: [] }, schemas)).toBe(true);
    const neuf = { ...enregistre, id: "neuf", noeuds: [] };
    expect(brouillonNonApplique(neuf, schemas, neuf)).toBe(false);
    expect(brouillonNonApplique({ ...neuf, nom: "Le mien" }, schemas, neuf)).toBe(true);
    // Exemple laissé tel quel : rien à perdre.
    expect(brouillonNonApplique({ ...enregistre, id: "exemple" }, schemas, { ...enregistre, id: "exemple" })).toBe(false);
    expect(brouillonNonApplique(enregistre, schemas)).toBe(false);
    expect(brouillonNonApplique({ ...enregistre, nom: "Volume modifié" }, schemas)).toBe(true);
    // Relu avec ses clés dans un autre ordre, c'est le même schéma ; un nombre effacé est un changement.
    expect(brouillonNonApplique(Object.fromEntries(Object.entries(enregistre).reverse()) as unknown as typeof enregistre, schemas)).toBe(false);
    expect(brouillonNonApplique({ ...enregistre, noeuds: enregistre.noeuds.map((n) => n.type === "parametre" ? { ...n, valeur: NaN } : n) }, schemas)).toBe(true);
    expect(brouillonNonApplique({ ...enregistre, id: "neuf" }, schemas)).toBe(true);
    expect(t("planche.schemas.import-remplacer", { nom: "Volume" })).toBe("Le brouillon « Volume » n’est pas appliqué. L’import le remplace : ses changements seront perdus.");
    expect(t("planche.schemas.import-remplacer.oui", {}, "en")).toBe("Replace the draft");
    expect(t("planche.schemas.remplacer", { nom: "Volume", cible: t("planche.schemas.nouveau") })).toBe("Le brouillon « Volume » n’est pas appliqué. « Nouveau schéma » le remplace : ses changements seront perdus.");
    expect(t("planche.schemas.remplacer", { nom: "Volume", cible: "Example" }, "en")).toBe("The draft “Volume” has not been applied. “Example” replaces it: its changes will be lost.");
  });
});
