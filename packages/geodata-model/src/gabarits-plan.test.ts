import { expect, it } from "vitest";
import { resoudrePlan } from "./gabarits-plan.js";

const preuve = { crs:"CRS84", qualification:"qualifiee", empreinte:"a".repeat(64) };
it("exige une zone et des rôles qualifiés pour chaque famille",()=>{
  expect(resoudrePlan("situation",false,[preuve],false)).toBeNull();
  expect(resoudrePlan("situation",true,[],false)).toBeNull();
  expect(resoudrePlan("situation",true,[preuve],false)?.id).toBe("situation");
  expect(resoudrePlan("superposition",true,[preuve],false)).toBeNull();
  expect(resoudrePlan("superposition",true,[preuve,{...preuve,crs:"EPSG:3857"}],false)?.id).toBe("superposition");
  expect(resoudrePlan("topographie",true,[],false)).toBeNull();
  expect(resoudrePlan("topographie",true,[],true)?.id).toBe("topographie");
  expect(resoudrePlan("situation",true,[preuve],true)).toBeNull();
});
it("lit le repère brut d'un raster ou d'un GeoPackage importé comme le contrat",()=>{
  for(const crs of ["EPSG:4326 (GeoTIFF)","EPSG:4326 (GeoPackage, table communes)","OGC:CRS84","WGS 84 (CRS84)"])
    expect(resoudrePlan("situation",true,[{...preuve,crs}],false)?.id).toBe("situation");
  expect(resoudrePlan("situation",true,[{...preuve,crs:"EPSG:26191 (GeoTIFF)"}],false)).toBeNull();
});
it.each([{crs:"inconnu"},{qualification:"provisoire"},{empreinte:""}])("refuse une preuve incomplète %o",defaut=>{
  expect(resoudrePlan("situation",true,[preuve,{...preuve,...defaut}],false)).toBeNull();
});
