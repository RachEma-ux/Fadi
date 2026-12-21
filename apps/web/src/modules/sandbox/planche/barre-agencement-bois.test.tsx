import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BarreAgencementBois, lireAgencement, saisieAgencementVide } from "./barre-agencement-bois";
import type { EntreeCatalogueBois } from "@parcours/sandbox-planche-model";

const source={version:1,nom:"Référence de recette",source:"Archive",reference:"test-01"} as const;
const catalogue:readonly EntreeCatalogueBois[]=[
  {...source,id:"matiere",genre:"matiere-panneau",dimensions:{epaisseur:0.019}},
  {...source,id:"largeur",genre:"largeur-caisson",dimensions:{largeur:0.48}},
  {...source,id:"profil",genre:"profil-facade",dimensions:{largeur:0.04,profondeur:0.02}},
  {...source,id:"quinc",genre:"quincaillerie",dimensions:{}},
];
it("un accessoire ou une source absente ne déclenche aucun remplacement",()=>{
  const a={...saisieAgencementVide(),matiere:"m1",profil:"profil@1",chiffres:{epaisseur:"19 mm",rows:"1",cols:"1;1",
    gauche:"3 mm",droite:"0",bas:"0",haut:"0",horizontal:"4 mm",vertical:"0"}};
  expect(lireAgencement(a,null,"facades-tiroirs")).toBeNull();
  expect(lireAgencement(a,catalogue,"facades-tiroirs")).toMatchObject({mode:"facades",valeurs:{epaisseur:0.019,jeux:{gauche:0.003}}});
  expect(lireAgencement({...a,oui:{poignee:true}},catalogue,"facades-tiroirs")).toBeNull();
  expect(lireAgencement({...a,profil:"profil@2"},catalogue,"facades-tiroirs")).toBeNull();
});
it("valide les cotes de la niche en mètres et la réservation sans panneau flottant",()=>{
  const s={...saisieAgencementVide(),matiere:"m1",profil:"matiere@1",oui:{niche:true,plateau:true},chiffres:{epaisseur:"19 mm",fond:"6mm",hauteur:"0.8m",profondeur:"0.6m",
    rows:"1",cols:"1",jeu:"2cm",seuilFileur:"2 cm",epaisseurFileur:"0.02",largeurArriere:"1.2",deport:"-5 cm",profondeurNiche:"0.7",
    profondeurPlateau:"0.65",epaisseurPlateau:"0.03",reserves:"20 cm;0.13;0.4;0.35"}};
  const r=lireAgencement(s,catalogue,"lineaire-niche");
  expect(r).toMatchObject({mode:"lineaire",valeurs:{niche:{deportGaucheArriere:-0.05},pieces:{plateau:{reserves:[{x:0.2,y:0.13,largeur:0.4,profondeur:0.35}]}}}});
  const html=renderToStaticMarkup(<BarreAgencementBois id="lineaire-niche" s={s} modifier={()=>{}} catalogue={catalogue} matieres={[]} lecture={false} valide={!!r} confirmer={()=>{}}/>);
  expect(html).toContain('data-planche-agencement-barre="lineaire-niche"');
  expect(html).toContain('data-planche-agencement-option="niche"');
  expect(html).not.toContain('role="dialog"');
});
