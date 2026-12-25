/** Résumés d'une ligne des sections de l'outil Parcelle : état réel de la parcelle ouverte, « Non évalué » quand la donnée manque. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error module .mjs du script d'extraction, sans déclaration de types
import { adapterAffichage, REMPLACEMENTS_AFFICHAGE, VUE_OUVERTURE } from "../../scripts/parcelle-affichage.mjs";
// @ts-expect-error module .mjs du script d'extraction, sans déclaration de types
import { adapterDepartVide, REMPLACEMENTS_DEPART_VIDE } from "../../scripts/parcelle-depart-vide.mjs";
// @ts-expect-error module .mjs du script d'extraction, sans déclaration de types
import { adapterResumes, resumesParcelle } from "../../scripts/parcelle-resumes.mjs";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../public/parcelle/index.html"), "utf8");
const lisible = (r: Record<string, string>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.replace(/[\u202f\u00a0]/g, " ")]));

const vierge = {
  name: "Ma parcelle", crs: "EPSG:26191", points: [{ id: "B1", x: "", y: "" }], frontage: { roads: [], customDistances: [] },
  design: { metricConfirmed: false, reference: "" },
  display: { labels: true, shapes: true, dimensions: true, lambertArea: true, roadAxis: true, roads: false },
  dossier: {
    parcel: { officialArea: "", constraints: [{ label: "", value: "", reference: "" }], sources: [{ reference: "", url: "" }, { reference: "", url: "" }] },
    construction: { dimensions: [{ value: "" }, { value: "" }], sources: [{ reference: "", url: "" }] },
  },
};

describe("résumés des sections de Parcelle", () => {
  it("couvre chaque section pliable de l'outil", () => {
    const sections = [...html.matchAll(/<details id="([^"]+)"[^>]*data-panel-fold/g)].map((m) => m[1]);
    expect(sections.length).toBeGreaterThan(10);
    expect(Object.keys(resumesParcelle({ parcelle: vierge, mesures: null, site: undefined, nombreParcelles: 0 })).sort()).toEqual([...sections].sort());
  });

  it("projet sans parcelle : « Aucune parcelle enregistrée », tout le reste « Non évalué »", () => {
    const { "fold-my-parcels": compte, ...reste } = resumesParcelle({ parcelle: vierge, mesures: null, site: undefined, nombreParcelles: 0 });
    expect(compte).toBe("Aucune parcelle enregistrée");
    expect([...new Set(Object.values(reste))]).toEqual(["Non évalué"]);
  });

  it("exemple ouvert : son nom est précédé de « Exemple »", () => {
    const parcelle = { ...vierge, name: "Lot 118 · El Mansouria", points: [{ x: 1, y: 2 }] };
    expect(resumesParcelle({ parcelle, mesures: null, site: undefined, nombreParcelles: 0, exemple: true })["open-file-panel"]).toBe("Exemple · Lot 118 · El Mansouria");
  });

  it("parcelle vierge : « Non évalué » partout où la donnée manque, rien n'est inventé", () => {
    const r = resumesParcelle({ parcelle: vierge, mesures: null, site: { commune: "", country: "" }, nombreParcelles: 1 });
    for (const id of ["open-file-panel", "site-info-panel", "fold-vertices", "fold-frontage", "fold-regulatory", "fold-draw", "fold-parcel", "fold-parcel-dimensions",
      "fold-parcel-constraints", "fold-parcel-sources", "fold-construction", "fold-construction-dimensions", "fold-construction-sources"]) expect(r[id], id).toBe("Non évalué");
    expect(r["fold-my-parcels"]).toBe("1 parcelle enregistrée");
    expect(r["fold-reference"]).toBe("Lambert Nord Maroc · EPSG:26191");
    expect(r["design-source-panel"]).toBe("À confirmer : référentiel et source");
  });

  it("parcelle renseignée : comptes et mesures réels", () => {
    const parcelle = structuredClone(vierge) as Record<string, any>;
    Object.assign(parcelle, { name: "Lot 118", crs: "EPSG:2154", points: [{ x: 1, y: 2 }, { x: 0, y: 0 }, { x: 3, y: 4 }], design: { metricConfirmed: true, reference: "Plan du 3 mars" } });
    parcelle.frontage = { roads: [{ regulatory: { axis: 10, alignment: null } }, { regulatory: { axis: 0, alignment: null } }], customDistances: [{ regulatory: null }] };
    parcelle.dossier.parcel.constraints = [{ label: "Servitude", value: "" }];
    parcelle.dossier.parcel.sources[0].reference = "TF 12";
    parcelle.dossier.construction.dimensions[0].value = "0";
    const r = lisible(resumesParcelle({ parcelle, mesures: { surface: 1345.55, perimetre: 152.04 }, site: { commune: "Mansouria", country: "Maroc" }, nombreParcelles: 2 }));
    expect(r).toMatchObject({
      "fold-my-parcels": "2 parcelles enregistrées", "open-file-panel": "Lot 118", "site-info-panel": "Mansouria, Maroc",
      "design-source-panel": "Référentiel et source renseignés", "fold-reference": "Lambert-93 · EPSG:2154", "fold-vertices": "3 bornes · contour fermé",
      "fold-frontage": "2 voies riveraines", "fold-regulatory": "2 distances réglementaires renseignées", "fold-draw": "Contour tracé sur la carte",
      "fold-display": "5 couches affichées sur 6", "fold-parcel": "1 345,55 m² calculés", "fold-parcel-dimensions": "1 345,55 m² · périmètre 152,04 m",
      "fold-parcel-constraints": "1 contrainte renseignée", "fold-parcel-sources": "1 source référencée sur 2",
      "fold-construction": "1 dimension renseignée sur 2", "fold-construction-dimensions": "1 dimension renseignée sur 2", "fold-construction-sources": "Non évalué",
    });
    expect(resumesParcelle({ parcelle, mesures: null, site: undefined, nombreParcelles: 1 })["fold-vertices"]).toBe("3 bornes · contour non valide");
  });

  it("le document porte l'adaptation ; un point d'ancrage absent fait échouer l'extraction", () => {
    expect(html).toContain('<style id="fold-summary-style">');
    expect(html.match(/const resumesParcelle=function/g)).toHaveLength(1);
    expect(() => adapterResumes("<html></html>")).toThrow(/point d'ancrage/);
    expect(html).toContain(VUE_OUVERTURE);
    for (const [, remplacement] of REMPLACEMENTS_AFFICHAGE as [string, string][]) expect(html).toContain(remplacement);
    expect(() => adapterAffichage("<html></html>")).toThrow(/point d'ancrage/);
    for (const [, remplacement] of REMPLACEMENTS_DEPART_VIDE as [string, string][]) expect(html).toContain(remplacement);
    expect(() => adapterDepartVide("<html></html>")).toThrow(/point d'ancrage/);
  });
});
