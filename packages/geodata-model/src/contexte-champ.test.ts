import { describe, expect, it } from "vitest";
import type { CoucheChampScalaire } from "./champs-recit.js";
import { contexteChamp, qualifierLecture } from "./contexte-champ.js";

const grille = { x0: 0, y0: 0, dx: 2, dy: 4, width: 2, height: 2, values: [0, 2, null, 1] };
const debut = "2024-01-01T00:00:00Z", fin = "2024-01-02T00:00:00Z";
const couche: CoucheChampScalaire = { id: "c", revision: "r", sorte: "scalaire", unite: "K", repere: { crs: "local", axes: "x-est_y-nord" },
  resultat: { id: "r", revision: "1", unit: "K", nature: "observed", value: null, inputs: [{datasetId:"d",versionId:"v",artifactId:"a",rightsDecisionIds:["q"]}], methodologyRef:"m",qualityReportId:"q" },
  pas: [debut, fin].map(instant => ({instant, grille})) };

describe("qualification du champ Studio 05", () => {
  it.each([["scenario","E0",false,false],["derived","E1",true,false],["modelled","E2",true,true],["observed","E3",true,true]] as const)(
    "%s : niveau, valeur et animation", (nature,niveau,valeurs,animation) => {
      const c = contexteChamp({...couche, resultat:{...couche.resultat,nature}});
      expect(c).toMatchObject({niveau,animation});
      expect(qualifierLecture(c,2,4,fin,4).valeurs).toBe(valeurs);
      expect(c.grille).not.toHaveProperty("values");
    });
  it("sépare territoire, période et échelle", () => {
    const c=contexteChamp(couche);
    expect(qualifierLecture(c,0,0,"2024-01-01",4).periode).toBe(false);
    expect(qualifierLecture(c,-1,2,debut,4)).toEqual({territoire:false,periode:true,echelle:true,valeurs:false});
    expect(qualifierLecture(c,0,0,"2026-01-01T00:00:00Z",4)).toEqual({territoire:true,periode:false,echelle:true,valeurs:false});
    expect(qualifierLecture(c,0,0,debut,3)).toEqual({territoire:true,periode:true,echelle:false,valeurs:false});
  });
  it("une seule grille interdit l’animation même en E3", () => {
    expect(contexteChamp({...couche,pas:couche.pas.slice(0,1)}).animation).toBe(false);
  });
});
