import { describe,expect,it } from "vitest";
import { disposerFacadesC24 } from "./disposition-facades-c24.js";
const zone = {x:12,y:17,largeur:200,hauteur:160};
const titres = [8,10,8,8] as const;
const largeurs = [45,50,45,45] as const;

describe("F10.C2.4 : grilles de façades sur la zone utile",()=>{
  it("conserve quatre fenêtres de cadre identique et respecte origine, titres et gouttières",()=>{
    const r=disposerFacadesC24(zone,80,52,titres,largeurs);
    expect(r).not.toBeNull();
    expect(r).toHaveLength(4);
    expect(r?.map(v=>[v.largeur,v.hauteur])).toEqual(Array(4).fill([80,52]));
    const [a,b,c,d]=r!;
    expect(a.x).toBeGreaterThan(zone.x);
    expect(a.y).toBeGreaterThan(zone.y);
    expect(a.y).toBe(b.y);
    expect(c.y).toBe(d.y);
    expect(a.x).toBe(c.x);
    expect(b.x).toBe(d.x);
    expect(b.x-(a.x+a.largeur)).toBeGreaterThanOrEqual(12);
    expect(c.y-(a.y+a.hauteur+10)).toBeGreaterThanOrEqual(12);
    expect(d.x+d.largeur).toBeLessThan(zone.x+zone.largeur);
    expect(d.y+d.hauteur+10).toBeLessThan(zone.y+zone.hauteur);
  });
  it("refuse toute la série si seule une façade ou un titre ne tient pas",()=>{
    expect(disposerFacadesC24(zone,87,52,titres,largeurs)).toBeNull();
    expect(disposerFacadesC24(zone,80,52,titres,[45,87,45,45])).toBeNull();
    expect(disposerFacadesC24(zone,80,57,titres,largeurs)).toBeNull();
  });
  it("refuse dimensions non finies, négatives et rectangles dégénérés",()=>{
    expect(disposerFacadesC24(zone,Infinity,52,titres,largeurs)).toBeNull();
    expect(disposerFacadesC24(zone,80,-1,titres,largeurs)).toBeNull();
    expect(disposerFacadesC24({...zone,x:NaN},80,52,titres,largeurs)).toBeNull();
    expect(disposerFacadesC24({...zone,hauteur:0},80,52,titres,largeurs)).toBeNull();
  });
});
