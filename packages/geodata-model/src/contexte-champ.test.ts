import { describe, expect, it } from "vitest";
import { echantillonnerCoucheScalaire, validerCoucheChamp, type CoucheChampScalaire } from "./champs-recit.js";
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
  it("une estimation datée (E1) s’anime ; un seul pas, ou un résultat dérivé, non", () => {
    const estime = { ...couche, resultat: { ...couche.resultat, nature: "estimated" as const } };
    expect(contexteChamp(estime)).toMatchObject({ niveau: "E1", animation: true });
    expect(contexteChamp({ ...estime, pas: estime.pas.slice(0, 1) }).animation).toBe(false);
  });
  it("un cumul par période se lit à ses instants exacts, jamais entre deux", () => {
    const [p1, p2] = [{ debut: "2024-01-01", fin: "2024-01-01" }, { debut: "2024-01-02", fin: "2024-01-02" }];
    const c = { ...couche, pas: [{ instant: debut, grille, periode: p1 }, { instant: fin, grille, periode: p2 }] };
    expect(validerCoucheChamp(c)).toEqual([]);
    const contexte = contexteChamp(c), milieu = "2024-01-01T12:00:00Z";
    expect(contexte.parPeriode).toBe(true);
    expect(qualifierLecture(contexte, 0, 0, milieu, 4).periode).toBe(false);
    expect(qualifierLecture(contexte, 0, 0, fin, 4).periode).toBe(true);
    expect(echantillonnerCoucheScalaire(c, 2, 0, milieu)).toBeNull();
    expect(echantillonnerCoucheScalaire(c, 2, 0, fin)).toBe(2);
    expect(echantillonnerCoucheScalaire(couche, 2, 0, milieu)).toBe(2);
    expect(validerCoucheChamp({ ...c, pas: [{ instant: debut, grille, periode: p2 }] })).toEqual(["instant"]);
    expect(validerCoucheChamp({ ...c, pas: [{ instant: debut, grille, periode: { debut: "2024-01-01", fin: "2024-02-30" } }] })).toEqual(["instant"]);
  });
  it("projette les métadonnées et l’emprise d’un champ vectoriel", () => {
    const c = contexteChamp({
      ...couche, sorte: "vectoriel", cadre: "east_north", unite: "m/s",
      resultat: { ...couche.resultat, unit: "m/s", value: 42 },
      pas: couche.pas.map(({ instant, grille }) => ({ instant, u: grille, v: grille })),
    });
    expect(c).toEqual({
      id: "c", revision: "r", niveau: "E3", crs: "local", unite: "m/s",
      methode: "m", rapportQualite: "q", sources: [{ datasetId: "d", versionId: "v" }],
      nature: "observed", grandeur: null, parPeriode: false,
      legende: { unite: "m/s", min: 0, max: Math.hypot(2, 2), sousMin: false, surMax: false, pas: 2 },
      instants: [debut, fin], animation: true, grille: { x0: 0, y0: 0, dx: 2, dy: 4, xmax: 2, ymax: 4 },
    });
  });
  it("sépare territoire, période et échelle", () => {
    const c=contexteChamp(couche);
    expect(qualifierLecture(c,0,0,"2024-01-01",4).periode).toBe(false);
    expect(qualifierLecture(c,-1,2,debut,4)).toEqual({territoire:false,periode:true,echelle:true,valeurs:false});
    expect(qualifierLecture(c,0,0,"2026-01-01T00:00:00Z",4)).toEqual({territoire:true,periode:false,echelle:true,valeurs:false});
    expect(qualifierLecture(c,0,0,debut,3)).toEqual({territoire:true,periode:true,echelle:false,valeurs:false});
  });
  it.each(["derived", "modelled", "observed"] as const)(
    "%s : partage la couverture physique de l’échantillonnage",
    nature => {
      const pas = 0.1;
      const g = { ...grille, x0: 1000, y0: 600000, dx: pas, dy: pas, values: [3, 0, 0, null] };
      const c = { ...couche, resultat: { ...couche.resultat, nature }, pas: [{ instant: debut, grille: g }] };
      const contexte = contexteChamp(c);
      const xmax = g.x0 + pas;
      const ymax = g.y0 + pas;
      const apresX = xmax + 2 ** (Math.floor(Math.log2(xmax)) - 52);
      const apresY = ymax + 2 ** (Math.floor(Math.log2(ymax)) - 52);

      for (const [x, y] of [[xmax, g.y0], [g.x0, ymax]] as const) {
        expect(qualifierLecture(contexte, x, y, debut, pas)).toMatchObject({ territoire: true, valeurs: true });
        expect(echantillonnerCoucheScalaire(c, x, y, debut)).toBe(0);
      }
      for (const [x, y] of [[apresX, g.y0], [g.x0, apresY]] as const) {
        expect(qualifierLecture(contexte, x, y, debut, pas)).toMatchObject({ territoire: false, valeurs: false });
        expect(echantillonnerCoucheScalaire(c, x, y, debut)).toBeNull();
      }
      expect(qualifierLecture(contexte, xmax, ymax, debut, pas).territoire).toBe(true);
      expect(echantillonnerCoucheScalaire(c, xmax, ymax, debut)).toBeNull();
    },
  );

  it.each([
    { axe: "X", width: 9, height: 2, indiceNoData: 6, x0: -0.1, y0: 0, dx: 0.01, dy: 1 },
    { axe: "Y", width: 2, height: 9, indiceNoData: 12, x0: 0, y0: -0.1, dx: 1, dy: 0.01 },
  ])("préserve NoData tout près d’un nœud E2 de l’axe $axe", ({ axe, indiceNoData, ...geometrie }) => {
    const g = {
      ...geometrie,
      values: Array.from({ length: geometrie.width * geometrie.height }, (_, i) => i === indiceNoData ? null : 0),
    };
    const c: CoucheChampScalaire = {
      ...couche,
      resultat: { ...couche.resultat, nature: "modelled" },
      pas: [{ instant: debut, grille: g }],
    };
    expect(validerCoucheChamp(c)).toEqual([]);
    const contexte = contexteChamp(c);
    expect(contexte.niveau).toBe("E2");

    const borneBasse = -0.1;
    const borneHaute = borneBasse + 8 * 0.01;
    for (const [point, territoire, valeur] of [
      [-0.030000000000000006, true, null],
      [-0.030001, true, null],
      [-0.03, true, 0],
      [borneBasse, true, 0],
      [borneHaute, true, 0],
      [-0.10000000000000002, false, null],
      [-0.02, false, null],
    ] as const) {
      const [x, y] = axe === "X" ? [point, 0] : [0, point];
      expect(qualifierLecture(contexte, x, y, debut, 1), `couverture en ${point}`).toEqual({
        territoire, periode: true, echelle: true, valeurs: territoire,
      });
      expect(echantillonnerCoucheScalaire(c, x, y, debut), `valeur en ${point}`).toBe(valeur);
    }
  });

  it("écarte en E2 une grille dont les deux derniers nœuds coïncident", () => {
    const g = {
      ...grille, x0: 600000, dx: 1e-10, width: 5,
      values: [0, 0, 0, null, 0, 0, 0, 0, 0, 0],
    };
    const c: CoucheChampScalaire = {
      ...couche,
      resultat: { ...couche.resultat, nature: "modelled" },
      pas: [{ instant: debut, grille: g }],
    };
    const contexte = contexteChamp(c);
    const dernier = g.x0 + (g.width - 1) * g.dx;
    expect(dernier).toBeGreaterThan(g.x0);
    expect(dernier).toBe(g.x0 + (g.width - 2) * g.dx);
    expect(contexte).toMatchObject({ niveau: "E2", grille: null });
    expect(qualifierLecture(contexte, dernier, g.y0, debut, g.dy)).toEqual({
      territoire: false, periode: true, echelle: false, valeurs: false,
    });
    expect(echantillonnerCoucheScalaire(c, dernier, g.y0, debut)).toBeNull();
  });

  it("refuse les coordonnées non numériques et les emprises non représentables", () => {
    const valide = contexteChamp(couche);
    expect(qualifierLecture(valide, "0" as unknown as number, 0, debut, 4).territoire).toBe(false);
    for (const [x0, dx] of [[600000, Number.MIN_VALUE], [Number.MAX_VALUE, Number.MAX_VALUE]] as const) {
      const grilleInutilisable = { ...grille, x0, dx };
      const c = { ...couche, pas: [{ instant: debut, grille: grilleInutilisable }] };
      const contexte = contexteChamp(c);
      expect(contexte.grille).toBeNull();
      expect(qualifierLecture(contexte, x0, 0, debut, dx).valeurs).toBe(false);
      expect(echantillonnerCoucheScalaire(c, x0, 0, debut)).toBeNull();
    }
  });

  it("une seule grille interdit l’animation même en E3", () => {
    expect(contexteChamp({...couche,pas:couche.pas.slice(0,1)}).animation).toBe(false);
  });
});
