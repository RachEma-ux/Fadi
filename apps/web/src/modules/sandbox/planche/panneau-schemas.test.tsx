/** F18 · import d'un schéma JSON dans le panneau Schémas : bouton et icône, taille bornée avant lecture, motif lisible. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MAX_OCTETS_SCHEMA_IMPORT } from "@parcours/sandbox-planche-model";
import { lireFichierSchema, messageImportSchema, PanneauSchemas } from "./panneau-schemas";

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
});
