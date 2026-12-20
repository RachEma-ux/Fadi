import {expect,it} from "vitest";
import { rapprocherPercements, type RelevePercements } from "./planche-c3-percements.js";

const ligne = {ouvrage:"R1",cotes:{x:2,y:1,largeur:3}};
const accord:RelevePercements = {repere:"local",reference:"RDC",unite:"cm",source:"Accord A",lignes:[ligne]};
const recu:RelevePercements = {...accord,source:"Relevé B",lignes:[{ouvrage:"R1",cotes:{x:2,y:0,largeur:3}}]};
const t = {valeur:1,unite:"cm",source:"Pièce T"};

it("garde le signe de l’écart, la limite saisie et le zéro explicite",()=>{
  const r = rapprocherPercements(accord,recu,t);
  expect(r.lignes[0]?.etat).toBe("satisfait");
  expect(r.lignes[0]?.details.find(d=>d.cote==="y")?.ecart).toBe(-1);
  expect(rapprocherPercements(accord,recu,{...t,valeur:0}).lignes[0]?.etat).toBe("ecart");
});
it("ne mélange pas les repères et ne fournit pas de tolérance",()=>{
  for (const v of [{reference:"R+1"},{repere:"cadastral" as const},{unite:"m"}]) {
    expect(rapprocherPercements(accord,{...recu,...v},t).lignes[0]).toMatchObject({motif:"repere",etat:"non-evalue",details:[]});
  }
  for (const v of [{valeur:null},{valeur:-1},{source:" "},{unite:"m"}]) {
    expect(rapprocherPercements(accord,recu,{...t,...v}).lignes[0]?.etat).toBe("non-evalue");
  }
});
it("distingue les ouvrages orphelins, ambigus ou incomplets",()=>{
  const a = {...accord,lignes:[ligne,ligne,{...ligne,ouvrage:"R2"}]};
  const b = {...recu,lignes:[ligne,{...ligne,ouvrage:"R3"}]};
  expect(rapprocherPercements(a,b,t).lignes.map(l=>l.motif)).toEqual(["ambigu","non-recu","sans-accord"]);
  const incomplet = {...recu,lignes:[{ouvrage:"R1",cotes:{x:2,y:1}}]};
  expect(rapprocherPercements(accord,incomplet,t).lignes[0]?.etat).toBe("non-evalue");
});
