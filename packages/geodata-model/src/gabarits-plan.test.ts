import { expect, it } from "vitest";
import { composerPlan, resoudreDessinPlan } from "./gabarits-plan.js";

const preuve = { coucheId:"a",versionId:"v", crs:"CRS84", qualification:"qualifiee", empreinte:"a".repeat(64) };
function resoudrePlan(id:Parameters<typeof composerPlan>[0], zone:boolean, couches:typeof preuve[], relief:boolean){
  const r=composerPlan(id,zone,couches,relief,"1");
  return r.ok?r.definition:null;
}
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

it("résout les rôles, l’ordre et les styles versionnés",()=>{
  const couches=[preuve,{...preuve,coucheId:"b"}];
  const a=composerPlan("situation",true,couches,false,"1");
  const b=composerPlan("superposition",true,couches,false,"1");
  expect(a.ok&&a.primitives.couches[0]?.role).toBe("contexte");
  expect(b.ok&&b.primitives.couches.map(k=>k.coucheId)).toEqual(["a","b"]);
  expect(a.ok&&a.primitives.traces).not.toEqual(b.ok&&b.primitives.traces);
  expect(composerPlan("situation",true,couches,false,"2")).toEqual({ok:false,motif:"version"});
  expect(composerPlan("situation",true,[{...preuve,empreinte:""}],false,"1")).toEqual({ok:false,motif:"empreinte"});
});

it("dessine les références résolues dans leur ordre sans réintroduire une couche masquée",()=>{
  const a={...preuve,visible:true}, b={...a,coucheId:"b"}, c={...a,coucheId:"c"};
  const plan=composerPlan("superposition",true,[b,a],false,"1");
  if(!plan.ok) throw new Error(plan.motif);
  const traces=["contour"];
  expect(resoudreDessinPlan(plan.primitives,[a,b,c],traces)).toEqual({couches:[b,a],traces,relief:false});
  expect(resoudreDessinPlan({...plan.primitives,ordre:["composition"]},[a,b],traces)?.traces).toEqual([]);
  expect(resoudreDessinPlan(plan.primitives,[a,{...b,visible:false}],traces)).toBeNull();
  expect(resoudreDessinPlan(plan.primitives,[a,{...b,versionId:"autre"}],traces)).toBeNull();
});
