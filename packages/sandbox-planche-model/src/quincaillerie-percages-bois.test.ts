import { describe, expect, it } from "vitest";
import { cerclePercageSVG, listeQuincaillerieBois, verifierPercages, type GabaritPercagesBois, type TrameBois } from "./quincaillerie-percages-bois.js";

const ref={id:"charniere-recette",version:3,source:"Archive d’essai"};
const p={longueur:0.8,largeur:0.5,epaisseur:0.019};
const h={x:0.083,y:0.11,diametre:0.004,profondeur:0.014};
const g:GabaritPercagesBois={ref,genre:"charniere",percages:[h,{...h,x:0.131}]};
const t:TrameBois={origine:{x:0.035,y:0.11},axe:"xy",pas:0.048,source:"saisie"};
describe("gabarit de perçage",()=>{
  it("utilise un pas de 48 mm réellement saisi et refuse une trame absente ou différente",()=>{
    expect(verifierPercages(p,g,t)).toMatchObject({ok:true});
    expect(verifierPercages(p,g,null)).toEqual({ok:false,motif:"trame"});
    expect(verifierPercages(p,g,{...t,pas:0.032})).toMatchObject({ok:false,motif:"hors-trame",index:0});
  });
  it("refuse un trou trop profond, trop proche du bord ou en intersection",()=>{
    expect(verifierPercages(p,{...g,percages:[{...h,profondeur:0.021}]},t)).toMatchObject({motif:"hors-panneau"});
    expect(verifierPercages(p,{...g,percages:[{...h,diametre:0.2}]},t)).toMatchObject({motif:"hors-panneau"});
    expect(verifierPercages(p,g,t,[h])).toMatchObject({ok:false,motif:"superposition",index:0});
  });
  it("garde des cercles analytiques et compte une seule fois chaque montage identifié",()=>{
    expect(cerclePercageSVG(h,1000,500)).toBe('<circle cx="83" cy="390" r="2" fill="none"/>');
    const m={id:"p1-h1",panneau:"p1",ref,genre:"charniere" as const,percages:g.percages};
    expect(listeQuincaillerieBois([m,m,{...m,id:"p2-h1",panneau:"p2"}])).toMatchObject([{quantite:2,percages:4}]);
  });
});
