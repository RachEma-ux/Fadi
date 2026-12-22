import {describe,it,expect} from "vitest";
import {verifierPreuveAnalytique,echantillonnerChamp,echantillonnerVecteur,type ResultatAnalytique} from "./analytique-environnement.js";
import { empriseGrille } from "./grille-reguliere.js";
const g={width:2,height:2,x0:0,y0:0,dx:1,dy:1,values:[0,10,20,30]};
const result: ResultatAnalytique={id:'R',revision:'1',unit:'m',nature:'scenario',value:0,inputs:[{datasetId:'S',versionId:'1',artifactId:'A',rightsDecisionIds:['D']}],methodologyRef:'M',qualityReportId:'Q'};
describe("Primitives analytiques et environnementales",()=>{
 it("preuve complète et zéro légitime",()=>expect(verifierPreuveAnalytique(result)).toBe(true));
 it("preuve sans version refusée",()=>expect(verifierPreuveAnalytique({...result,inputs:[{...result.inputs[0]!,versionId:''}]})).toBe(false));
 it("valeur manquante explicite et NaN refusé",()=>{expect(verifierPreuveAnalytique({...result,value:null})).toBe(true);expect(verifierPreuveAnalytique({...result,value:NaN})).toBe(false)});
 it("interpolation et bords",()=>{expect(echantillonnerChamp(g,.5,.5)).toBe(15);expect(echantillonnerChamp(g,0,0)).toBe(0);expect(echantillonnerChamp(g,1,1)).toBe(30)});
 it("hors emprise, NoData et masque",()=>{expect(echantillonnerChamp(g,2,0)).toBeNull();expect(echantillonnerChamp({...g,values:[null,10,20,30]},.5,.5)).toBeNull();expect(echantillonnerChamp({...g,mask:[false,true,true,true]},.5,.5)).toBeNull()});
 it("vent synthétique et grille incompatible",()=>{const u={...g,values:[3,3,3,3]},v={...g,values:[4,4,4,4]};expect(echantillonnerVecteur({u,v,frame:'east_north',unit:'m/s'},.5,.5)).toEqual({u:3,v:4,speed:5});expect(echantillonnerVecteur({u,v:{...v,x0:1},frame:'east_north',unit:'m/s'},.5,.5)).toBeNull()});
});

describe("Nœuds des grilles à pas décimal", () => {
  it.each([1000, 600000])("préserve le zéro aux bornes incluses des deux axes depuis %d", origine => {
    const pas = 0.1;
    const borne = origine + pas;
    const ulp = 2 ** (Math.floor(Math.log2(borne)) - 52);
    const horizontal = { ...g, x0: origine, dx: pas, values: [3, 0, 1, null] };
    const vertical = { ...g, y0: origine, dy: pas, values: [3, 1, 0, null] };

    expect(echantillonnerChamp(horizontal, origine, 0)).toBe(3);
    expect(echantillonnerChamp(vertical, 0, origine)).toBe(3);
    expect(echantillonnerChamp(horizontal, borne, 0)).toBe(0);
    expect(echantillonnerChamp(vertical, 0, borne)).toBe(0);
    expect(echantillonnerChamp(horizontal, borne, 0.5)).toBeNull();
    expect(echantillonnerChamp(vertical, 0.5, borne)).toBeNull();

    expect(echantillonnerChamp(horizontal, borne + ulp, 0)).toBeNull();
    expect(echantillonnerChamp(vertical, 0, borne + ulp)).toBeNull();
    expect(echantillonnerChamp(horizontal, origine - ulp, 0)).toBeNull();
    expect(echantillonnerChamp(vertical, 0, origine - ulp)).toBeNull();
  });

  it("préserve le poids du côté physique quand le quotient arrondit au nœud zéro", () => {
    const petit = 1e-18;
    const horizontal = { ...g, x0: -0.1, dx: 0.1, width: 3, values: [null, 0, null, null, null, null] };
    const vertical = { ...g, y0: -0.1, dy: 0.1, height: 3, values: [null, null, 0, null, null, null] };

    expect(echantillonnerChamp(horizontal, 0, 0)).toBe(0);
    expect(echantillonnerChamp(vertical, 0, 0)).toBe(0);
    for (const voisin of [-petit, petit]) {
      expect(echantillonnerChamp(horizontal, voisin, 0)).toBeNull();
      expect(echantillonnerChamp(vertical, 0, voisin)).toBeNull();
    }

    const complet = { ...horizontal, values: [2, 0, 5, null, null, null] };
    expect(echantillonnerChamp(complet, -petit, 0)).toBe(2 * (petit / horizontal.dx));
    expect(echantillonnerChamp(complet, petit, 0)).toBe(5 * (petit / horizontal.dx));
  });

  it("conserve les poids de l’interpolation entre des nœuds intérieurs", () => {
    const grille = {
      ...g, x0: 1000, y0: 600000, dx: 0.1, dy: 0.1, width: 3, height: 3,
      values: [null, null, null, null, 0, null, null, null, null],
    };
    const x = grille.x0 + grille.dx;
    const y = grille.y0 + grille.dy;
    const ulpX = 2 ** (Math.floor(Math.log2(x)) - 52);
    const ulpY = 2 ** (Math.floor(Math.log2(y)) - 52);

    expect(echantillonnerChamp(grille, x, y)).toBe(0);
    expect(echantillonnerChamp(grille, x + ulpX, y)).toBeNull();
    expect(echantillonnerChamp(grille, x, y + ulpY)).toBeNull();
  });
});

describe.each([
  { axe: "X", grille: { ...g, width: 9, x0: -0.1, dx: 0.01 }, indice: (n: number) => n, point: (n: number): [number, number] => [n, 0] },
  { axe: "Y", grille: { ...g, height: 9, y0: -0.1, dy: 0.01 }, indice: (n: number) => 2 * n, point: (n: number): [number, number] => [0, n] },
])("Encadrement physique d’un nœud intérieur sur $axe", ({ grille, indice, point }) => {
  const voisin = -0.030000000000000006;
  const temoin = (noeudAbsent: number) => ({
    ...grille,
    values: Array.from({ length: grille.width * grille.height }, (_, i) => i === indice(noeudAbsent) ? null : 0),
  });

  it("inclut le nœud 6 dans la cellule à gauche du nœud 7", () => {
    const avecLacune = temoin(6);
    expect(echantillonnerChamp(avecLacune, ...point(-0.030001))).toBeNull();
    expect(echantillonnerChamp(avecLacune, ...point(-0.03))).toBe(0);
    expect(echantillonnerChamp(avecLacune, ...point(voisin))).toBeNull();
  });

  it("exclut le nœud 8 de la même cellule lorsqu’il est seul à manquer", () => {
    const avecLacune = temoin(8);
    expect(echantillonnerChamp(avecLacune, ...point(voisin))).toBe(0);
  });
});

describe("Limites de représentation de la grille", () => {
  it("conserve l’exigence de NoData même quand le produit des poids s’arrondit à zéro", () => {
    const coord = 1e-170;
    expect(echantillonnerChamp({ ...g, values: [0, 1, 1, 2] }, coord, coord)).toBe(2 * coord);
    expect(echantillonnerChamp({ ...g, values: [0, 1, 1, null] }, coord, coord)).toBeNull();
  });

  it("refuse une emprise dont les deux derniers nœuds se confondent à grande origine", () => {
    const grille = {
      ...g, x0: 600000, dx: 1e-10, width: 5,
      values: [0, 0, 0, null, 0, 0, 0, 0, 0, 0],
    };
    const borne = grille.x0 + 4 * grille.dx;

    expect(empriseGrille(grille)).toBeNull();
    expect(echantillonnerChamp(grille, borne, 0)).toBeNull();
  });
});

describe("Entrées analytiques non typées", () => {
  it("refuse un résultat incomplet ou du mauvais type, sans exception", () => {
    for (const r of [null, 0, [], {}, {...result,id:1}, {...result,revision:null}, {...result,unit:"  "},
      {...result,nature:"inconnue"}, {...result,inputs:[null]}, {...result,inputs:[{...result.inputs[0],rightsDecisionIds:[1]}]},
      {...result,inputs:[{...result.inputs[0],rightsDecisionIds:[]}]}, {...result,inputs:new Array(1)},
      {...result,inputs:[{...result.inputs[0],rightsDecisionIds:new Array(1)}]}, {...result,value:"0"}]) {
      expect(verifierPreuveAnalytique(r)).toBe(false);
    }
  });
  it("conserve séparément le zéro attesté et la valeur absente", () => {
    expect(verifierPreuveAnalytique({...result,value:0})).toBe(true);
    expect(verifierPreuveAnalytique({...result,value:null})).toBe(true);
  });
});
