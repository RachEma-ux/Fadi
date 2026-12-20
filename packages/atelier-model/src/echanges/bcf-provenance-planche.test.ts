import {expect,it} from "vitest";
import {bcfProvenanceDe,bcfEcrireProvenances,bcfProvenances} from "./bcf-provenance.js";

it("BCF 2.1 ne qualifie jamais une Planche sans projet, planche et empreinte de révision",()=>{
  const sujet="19c9d3d7-39db-4b93-aed2-834300bc35bb",vue="82e4033f-195d-461b-bc82-831965c8ce2a";
  const source={flux:"planche",projet:"p",planche:"p1",revision:"f0123456789abcde"} as const;
  const lien={sujet,vue,source};
  expect(bcfProvenanceDe(bcfProvenances(bcfEcrireProvenances([lien])),sujet,vue)).toEqual(lien);
  for(const incorrecte of [
    {flux:"planche",projet:"p",planche:"p1"},{...source,revision:""},{...source,revision:"rev"},
    {...source,revision:1234567890123456},{...source,projet:undefined},{...source,planche:undefined},
    {...source,projet:""},{...source,planche:" "},
  ]){
    expect(bcfProvenances(JSON.stringify({version:1,liens:[{...lien,source:incorrecte}]})).size).toBe(0);
  }
});
