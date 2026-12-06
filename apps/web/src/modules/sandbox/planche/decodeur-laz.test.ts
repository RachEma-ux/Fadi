import { readFileSync } from "node:fs";
import { describe, expect,it,vi } from "vitest";
import { lireLas,type NuagePointsLu } from "@parcours/sandbox-planche-model";
import { lireLazAvec, type CodecLaz } from "./decodeur-laz";

const fichier=(f:string)=>new Uint8Array(readFileSync(new URL(`../../../../e2e/fixtures/nuage-laz/${f}`,import.meta.url)));
const charger=async ()=>{
  const pkg=await import("laz-perf/lib/node/laz-perf.js");
  const creer=(pkg.default as unknown) as (()=>Promise<CodecLaz>);
  return creer();
};
const preuve=(n:NuagePointsLu)=>({nombre:n.nombre,pas:n.pas,origine:n.origine,etendue:n.etendue,version:n.version,points:[...n.points],rgb:[...n.couleurs!]});

describe("F15.5 · vrai WASM laz-perf 0.0.7",()=>{
  for(const type of [3,7] as const){
    it(`LAS ↔ LAZ format ${type} : mêmes XYZ, même RGB16, mêmes mètres du fichier et même décimation`,async ()=>{
      const las=fichier(`nuage-${type}.las`), laz=fichier(`nuage-${type}.laz`);
      for(const max of [250000,2]){
        const compresse=await lireLazAvec(laz,charger,max);
        const original=lireLas(las,max);
        expect(compresse.format).toBe("laz");
        expect(preuve(compresse)).toEqual(preuve(original));
        expect(Array.from(compresse.couleurs!).slice(0,3)).toEqual([65535,257,123]);
        expect(compresse.origine).toEqual({x:999999,y:1999998.5,z:1.1});
      }
      for(const pos of [131,139,147]){
        expect(new DataView(las.buffer).getFloat64(pos,true)).toBe(.01);
        expect(new DataView(laz.buffer).getFloat64(pos,true)).toBe(.01);
      }
    });
  }
  it("refuse explicitement 4/5/9/10 compressés sans charger le décodeur",async()=>{
    const init=vi.fn(charger);
    for(const f of [4,5,9,10]){
      const octets=fichier("nuage-7.laz");octets[104]=128+f;
      await expect(lireLazAvec(octets,init)).rejects.toMatchObject({code:"laz-forme-onde"});
      const las=fichier("nuage-7.las");las[104]=f;
      // Le lecteur LAS existant n’exclut pas les formats à formes d’onde.
      expect(lireLas(las).nombre).toBe(4);
    }
    expect(init).not.toHaveBeenCalled();
  });
  it("refuse le faux .laz non compressé avant chargement WASM",async()=>{
    const init=vi.fn(charger);
    await expect(lireLazAvec(fichier("nuage-3.las"),init)).rejects.toMatchObject({code:"laz-codec"});
    expect(init).not.toHaveBeenCalled();
  });
});
