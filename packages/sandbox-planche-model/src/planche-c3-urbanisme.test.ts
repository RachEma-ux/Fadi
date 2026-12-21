import { expect, it } from "vitest";
import { modeleVide } from "./geometrie-libre.js";
import { comparerVariante, controlerPermis, lireUrbanisme, saisirUrbanisme, type PermisUrba, type RegleUrba, type VarianteUrba } from "./planche-c3-urbanisme.js";
const regle:RegleUrba = {genre:"regle",grandeur:"Hauteur",sens:"maximum",valeur:5,unite:"m",source:"Essai art. A"};
const variante:VarianteUrba = {genre:"variante",nom:"A",grandeur:"Hauteur",unite:"m",mesure:5,source:"Essai",regle:"r"};
it("ne compare ni les unités ni les grandeurs différentes",()=>{
  expect(comparerVariante(variante,regle)).toBe("satisfait");
  expect(comparerVariante({...variante,mesure:6},regle)).toBe("ecart");
  for (const v of [{unite:"cm"},{grandeur:"Largeur"},{source:" "},{mesure:null}]) expect(comparerVariante({...variante,...v},regle)).toBe("non-evalue");
});
it("ne retient qu’une proposition sourcée et recalcule après retrait",()=>{
  const m = modeleVide();
  const proposition = {id:"test",article:"art. A",extrait:"Essai"};
  expect(saisirUrbanisme(m,"r",{...regle,proposition:{...proposition,article:""}})).toBeNull();
  const a = saisirUrbanisme(m,"r",{...regle,proposition})!;
  expect(saisirUrbanisme(a,"r2",{...regle,proposition})).toBeNull();
  const b = saisirUrbanisme(a,"v",variante)!;
  expect(lireUrbanisme(b)?.variantes[0]?.etat).toBe("satisfait");
  expect(lireUrbanisme(saisirUrbanisme(b,"r",null)!)?.variantes[0]?.etat).toBe("non-evalue");
});
const commun = {repere:"local" as const,reference:"A",unite:"m"};
const permis:PermisUrba = {genre:"permis",permis:"Essai",point:"X",commun,origine:commun,autorise:2,realise:2,
  source:"Relevé",tolerance:0,sourceTolerance:"Pièce",conversion:null};
it("requiert une conversion explicite si le repère, la référence ou l’unité diffère",()=>{
  for (const r of [{reference:"B"},{repere:"cadastral" as const},{repere:"geographic" as const,unite:"°"}]) {
    const e = {...permis,origine:{...commun,...r}};
    expect(controlerPermis(e)).toEqual({ecart:null,etat:"non-evalue"});
    expect(controlerPermis({...e,conversion:{valeur:3,source:"Transformation déclarée"}})).toEqual({ecart:1,etat:"ecart"});
  }
  expect(controlerPermis(permis).etat).toBe("satisfait");
  expect(controlerPermis({...permis,tolerance:null})).toEqual({ecart:0,etat:"non-evalue"});
  expect(controlerPermis({...permis,sourceTolerance:""}).etat).toBe("non-evalue");
});
