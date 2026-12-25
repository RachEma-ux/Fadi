import {expect,it} from "vitest";
import {adoptionC5} from "./planche-c3-c5-adoption";
it("ne ramène pas à v2 une édition passée à v3 ou remplacée pendant l’attente",()=>{
  const edition={genre:"enregistre" as const,version:1,incarnation:"a",modifieLe:""};
  const reponse={version:2,incarnation:"a"};
  expect(adoptionC5(edition,1,"a",reponse)).toBe(true);
  expect(adoptionC5({...edition,version:3},1,"a",reponse)).toBe(false);
  expect(adoptionC5({...edition,incarnation:"b"},1,"a",reponse)).toBe(false);
  expect(adoptionC5(edition,1,"a",{...reponse,incarnation:"b"})).toBe(false);
  expect(adoptionC5({genre:"attente"},1,"a",reponse)).toBe(false);
});
