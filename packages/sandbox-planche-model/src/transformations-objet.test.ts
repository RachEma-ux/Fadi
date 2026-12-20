import {describe,expect,it} from "vitest";
import {arrondirPasObjet, epaisseurPasObjet, lireTransformationObjet, poserPositionObjet, reinitialiserTransformationObjet} from "./transformations-objet.js";
import {lireModelePlanche, matriceChemin, mettreAEchelle} from "./index.js";
import {v3} from "./vecteur.js";
const ident=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const parent=[0,-2,0,5,3,0,0,-1,0,0,4,2,0,0,0,1];
const c=()=>({sommets:{},aretes:{},faces:{},courbes:{},occurrences:{} as Record<string,unknown>});
function fixture(partage=false) {
  const racine=c(),contenu=c();
  racine.occurrences.o1={id:"o1",nom:"Parent",definition:"d1",transformation:parent};
  if(partage)racine.occurrences.o2={id:"o2",nom:"Frère",definition:"d1",transformation:ident};
  contenu.occurrences.o3={id:"o3",nom:"Enfant",definition:"d2",transformation:[1,.5,0,1,0,2,0,2,0,0,3,3,0,0,0,1]};
  racine.occurrences.o4={id:"o4",nom:"Verrouillé",definition:"d2",transformation:ident,verrouille:true};
  racine.occurrences.o5={id:"o5",nom:"Miroir",definition:"d2",transformation:[-1,0,0,1,0,2,0,2,0,0,3,3,0,0,0,1]};
  racine.occurrences.o6={id:"o6",nom:"Panneau",definition:"d3",transformation:ident};
  const m=lireModelePlanche({racine,definitions:{
    d1:{id:"d1",nom:"Parent",genre:"composant",contenu},
    d2:{id:"d2",nom:"Enfant",genre:"groupe",contenu:c()},
    d3:{id:"d3",nom:"Panneau",genre:"groupe",contenu:c(),panneau:{longueur:1,largeur:.6,epaisseur:.018,fil:"longueur",filVerrouille:true,chants:{}}},
  },prochainId:20});
  if(!m)throw Error("fixture");return m;
}
describe("F05.4 · repères et transformations",()=>{
  it("convertit la cible monde dans le parent tourné et anisotrope sans modifier la partie linéaire",()=>{
    const m=fixture(); const ancien=matriceChemin(m,["o1","o3"])!;
    expect(lireTransformationObjet(m,"o3",["o1"],"modele")?.position).toEqual(v3(1,2,14));
    const r=poserPositionObjet(m,"o3",["o1"],"modele",v3(-1,8,18));if(!r.ok)throw Error(r.motif);
    const suivante=matriceChemin(r.modele,["o1","o3"])!;
    expect(lireTransformationObjet(r.modele,"o3",["o1"],"parent")?.position).toEqual(v3(3,3,4));
    for(const k of [0,1,2,4,5,6,8,9,10])expect(suivante[k]).toBeCloseTo(ancien[k]!);
    expect(matriceChemin(m,["o1","o3"])).toEqual(ancien);
  });
  it("accepte les XYZ directement dans le repère parent",()=>{
    const r=poserPositionObjet(fixture(),"o3",["o1"],"parent",v3(3,3,4));if(!r.ok)throw Error(r.motif);
    expect(lireTransformationObjet(r.modele,"o3",["o1"],"modele")?.position).toEqual(v3(-1,8,18));
  });
  it("refuse parent partagé, occurrence verrouillée, coordonnées invalides et chemin faux",()=>{
    const m=fixture(true);
    expect(poserPositionObjet(m,"o3",["o1"],"modele",v3(-1,8,18))).toEqual({ok:false,motif:"partage"});
    expect(poserPositionObjet(m,"o4",[],"modele",v3(3,3,4))).toEqual({ok:false,motif:"verrouille"});
    expect(poserPositionObjet(m,"o5",[],"modele",v3(Infinity,3,4))).toEqual({ok:false,motif:"singulier"});
    expect(poserPositionObjet(m,"o3",["o4"],"modele",v3(3,3,4))).toEqual({ok:false,motif:"absent"});
  });
  it("retire l'inclinaison sans retirer échelle ou origine",()=>{
    const m=fixture(); const r=reinitialiserTransformationObjet(m,"o3",["o1"],"inclinaison");if(!r.ok)throw Error(r.motif);
    const s=lireTransformationObjet(r.modele,"o3",["o1"],"parent")!;
    expect(s.position).toEqual(v3(1,2,3));expect(s.echelle).toEqual(v3(1,2,3));expect(s.reinitialiserInclinaison).toBe(false);
    expect(reinitialiserTransformationObjet(r.modele,"o3",["o1"],"inclinaison")).toEqual({ok:false,motif:"inchange"});
  });
  it("retire l'échelle en gardant origine, orientation et signe du miroir",()=>{
    const r=reinitialiserTransformationObjet(fixture(),"o5",[],"echelle");if(!r.ok)throw Error(r.motif);
    const s=lireTransformationObjet(r.modele,"o5",[],"modele")!;
    expect(s.echelle).toEqual(v3(1,1,-1));expect(s.position).toEqual(v3(1,2,3));expect(s.reinitialiserEchelle).toBe(false);
  });
  it("ne mélange pas échelle et cisaillement",()=>{
    const r=reinitialiserTransformationObjet(fixture(),"o3",["o1"],"echelle");if(!r.ok)throw Error(r.motif);
    const s=lireTransformationObjet(r.modele,"o3",["o1"],"parent")!;
    expect(s.echelle).toEqual(v3(1,1,1));expect(s.reinitialiserInclinaison).toBe(true);
  });
  it("arrondit la longueur sans changer la direction, et lit la vraie épaisseur",()=>{
    const m=fixture();
    expect(epaisseurPasObjet(m,undefined,["o6"])).toBe(.018);
    expect(epaisseurPasObjet(m,undefined,["o6","o5"])).toBeNull();
    expect(arrondirPasObjet(v3(.11,0,0),.1).x).toBeCloseTo(.1);
    expect(arrondirPasObjet(v3(-.053,0,0),.032).x).toBeCloseTo(-.064);
    const q=arrondirPasObjet(v3(.11,.11,0),.1);
    expect(q.x/q.y).toBeCloseTo(1);expect(Math.hypot(q.x,q.y)).toBeCloseTo(.2);
    expect(arrondirPasObjet(v3(.03,0,0),null)).toEqual(v3(.03,0,0));
  });
});

describe("F05.4 : mêmes gardes pour la lecture, XYZ et les deux réinitialisations", () => {
  for (const niveau of ["parent", "enfant"]) {
    for (const [cas, motif] of [
      ["masqué", "masque"], ["balise masquée", "masque"], ["balise absente", "absent"],
      ["balise verrouillée", "verrouille"], ["verrouillé", "verrouille"], ["singulier", "singulier"],
    ] as const) {
      it(niveau + " " + cas + " : motif explicite sans pas", () => {
        const m = structuredClone(fixture());
        const cible = niveau === "parent" ? m.racine.occurrences.o1! : m.definitions.d1!.contenu.occurrences.o3!;
        if (cas === "singulier") Object.assign(cible, { transformation: ident.map((v,i) => i === 10 ? 0 : v) });
        if (cas === "masqué") Object.assign(cible, { masquee: true });
        if (cas === "verrouillé") Object.assign(cible, { verrouille: true });
        if (cas.startsWith("balise")) {
          Object.assign(cible, { balise: "b1" });
          const b1 = { id: "b1", nom: "Test", couleur: "#008800", visible: cas !== "balise masquée", verrouillee: cas === "balise verrouillée" };
          Object.assign(m, { annotations: { ...m.annotations, balises: cas === "balise absente" ? {} : { b1 } } });
        }
        const avant = structuredClone(m);
        for (const repere of ["parent","modele"] as const) {
          expect(lireTransformationObjet(m,"o3",["o1"],repere)).toMatchObject({
            editable: false, motif, reinitialiserEchelle: false, reinitialiserInclinaison: false,
          });
          expect(poserPositionObjet(m,"o3",["o1"],repere,v3(4,5,6))).toEqual({ok:false,motif});
        }
        for (const action of ["echelle","inclinaison"] as const)
          expect(reinitialiserTransformationObjet(m,"o3",["o1"],action)).toEqual({ok:false,motif});
        expect(m).toEqual(avant);
      });
    }
  }
});

it("F05.4 conserve un objet réduit deux fois et distingue son échelle de la singularité",()=>{
  const origine=v3(1,2,3);
  let m=fixture();
  for(let i=0;i<2;i++)m=mettreAEchelle(m,["o5"],origine,.01).modele;
  const lu=lireModelePlanche(JSON.parse(JSON.stringify(m)))!;
  expect(lu).toBeTruthy();
  for(const repere of ["parent","modele"] as const){
    expect(lireTransformationObjet(lu,"o5",[],repere)).toMatchObject({editable:true,motif:null,reinitialiserEchelle:true});
    const r=poserPositionObjet(lu,"o5",[],repere,v3(2,2,3));
    if(!r.ok)throw Error(r.motif);
    expect(lireTransformationObjet(r.modele,"o5",[],repere)?.position.x).toBeCloseTo(2,12);
  }
  const r=reinitialiserTransformationObjet(lu,"o5",[],"echelle");
  if(!r.ok)throw Error(r.motif);
  expect(lireTransformationObjet(r.modele,"o5",[],"parent")?.reinitialiserEchelle).toBe(false);
});
