import { describe, expect, it } from "vitest";
import { classer, sensibilite, type Regle } from "./comparaison";

const regles: Regle[] = [{poids:50,sens:"croissant",minimum:null},{poids:50,sens:"decroissant",minimum:null}];
const variantes = [{id:"A",valeurs:[90,80]},{id:"B",valeurs:[20,10]}];
describe("comparaison des emprises qualifiées", () => {
  it("explique normalisation et égalité, y compris après permutation", () => {
    expect(classer(variantes,regles)).toEqual(classer([...variantes].reverse(),regles));
    expect(classer(variantes,regles)[0]).toMatchObject({id:"A",score:55,contributions:[45,10]});
    expect(sensibilite(variantes,regles)).toContainEqual({i:0,j:1,avant:"A, B",apres:"B"});
  });
  it("un veto reste applicable à poids nul", () => {
    const rr: Regle[] = [{...regles[0]!,poids:0,minimum:80},{...regles[1]!,poids:100}];
    expect(classer(variantes,rr)[1]).toMatchObject({id:"B",score:null,motif:"Contrainte impérative non satisfaite."});
  });
  it("refuse valeurs absentes, hors plage et total erroné", () => {
    for(const x of [null,NaN,-1,101]) expect(classer([{id:"A",valeurs:[x,20]}],regles)[0]?.score).toBeNull();
    expect(classer(variantes,[{...regles[0]!,poids:0}])[0]?.score).toBeNull();
  });
});
