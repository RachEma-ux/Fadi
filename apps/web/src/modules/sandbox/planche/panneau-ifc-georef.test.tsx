import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { classesAExporter, modeleVide, type ConstatIfc } from "@parcours/sandbox-planche-model";
import { PanneauIfcStructure } from "./panneau-ifc";
import { SectionZeroProjet } from "./panneaux-l5";

const rien = () => undefined;
const panneau = (constats: readonly ConstatIfc[]) => renderToStaticMarkup(<PanneauIfcStructure {...({
  schema: "IFC4", onSchema: rien, format: "ifc", onFormat: rien, georef: true, onGeoref: rien, georefTexte: { possible: false, texte: "" },
  classes: classesAExporter(modeleVide()), constats, executer: rien, disponibilite: () => ({ disponible: true }), erreur: null, note: null,
} as unknown as ComponentProps<typeof PanneauIfcStructure>)} />);
const zero = (reference: number | null, qualite: ComponentProps<typeof SectionZeroProjet>["qualite"]) =>
  renderToStaticMarkup(<SectionZeroProjet reference={reference} qualite={qualite} lecture={false} erreur={false} onReference={rien} onQualite={rien} />);
const resume = (html: string) => (/<summary>(.*?)<\/summary>/s.exec(html)?.[1] ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

describe("Panneau IFC : ce qui manque se voit", () => {
  it("les baies modifiées sont pliées, leur nombre reste visible, chaque motif est compté", () => {
    const html = panneau([{ cle: "baies-modifiees", niveau: "attention", nombre: 4, motifs: [{ motif: "position-modifiee", nombre: 2 }, { motif: "mur-modifie", nombre: 1 }, { motif: "dimensions-modifiees", nombre: 1 }] }]);
    expect(html).toMatch(/<details(?![^>]* open)[^>]*data-planche-ifc-baies-modifiees="4"/);
    expect(resume(html)).toBe("Baies importées puis modifiées : 4");
    expect(html).toContain("Lien avec le mur non écrit, baie déplacée : 2");
    expect(html).toContain("Largeur et hauteur non écrites, baie modifiée : 1");
  });

  it("un export non géoréférencé, une estimation et un statut absent ont chacun leur ligne d'avertissement", () => {
    const html = panneau([{ cle: "vertical-absent", niveau: "attention" }, { cle: "valeurs-estimees", niveau: "attention", champs: ["altitude", "nord"] }, { cle: "statuts-non-precises", niveau: "attention", champs: ["nord"] }]);
    expect(html).toContain("Export non géoréférencé : système vertical non déclaré");
    expect(html).toContain("marquées dans l&#x27;IFC : altitude du ±0,00, nord");
    expect(html).toContain("marqué ainsi dans l&#x27;IFC : nord");
    expect(html.match(/est-attention/g)).toHaveLength(3);
  });
});

describe("±0,00 du projet", () => {
  it("plié par défaut, avec l'altitude telle que saisie, son système et son statut", () => {
    const html = zero(42.84, { systemeVertical: "EGM2008", statut: "estimee" });
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(resume(html)).toBe("±0,00 du projet 42,84 m, EGM2008, estimée");
    expect(html).not.toContain("est-alerte");
  });

  it("sans choix, le statut est « Non précisé » et l'avertissement reste visible une fois plié", () => {
    const html = zero(42.84, null);
    expect(resume(html)).toBe("±0,00 du projet 42,84 m, système vertical non déclaré, statut non précisé");
    expect(html).toContain("est-alerte");
    expect(html).toMatch(/<option value="" selected="">Non précisé/);
    expect(html).not.toContain("NGF");
    expect(resume(zero(null, null))).toBe("±0,00 du projet non déclarée");
  });
});
