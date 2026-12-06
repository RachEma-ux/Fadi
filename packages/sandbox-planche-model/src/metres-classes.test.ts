import { describe,expect,it } from "vitest";
import { ajouterRectangle, deplacer, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { poserMurs } from "./murs.js";
import { poserBaie } from "./baies.js";
import { creerLocal } from "./locaux.js";
import { poserDalle } from "./dalles.js";
import { v3 } from "./vecteur.js";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { executerScript } from "./scripts.js";
import { estConfigurationMetreClasse, type ConfigurationMetreClasse } from "./metre-classe-configuration.js";
import { configMetreClasse, csvMetreClasse, enregistrerMetreClasse, inventaireMetreClasse, tableauMetreClasse } from "./metres-classes.js";
const tout = { portee:{portee:"tout"} } as const;
const ok = <T extends {ok:boolean}>(x:T)=>{if(!x.ok)throw new Error(JSON.stringify(x));return x as Extract<T,{ok:true}>;};
const cat = (id: string, unite: "u"|"m"|"m²"|"m³" = "u") => ({ id,lot:"Gros œuvre",code:id,libelle:id,unite,couleur:"#aa0022" });
const config = (categories:ConfigurationMetreClasse["categories"], regles:ConfigurationMetreClasse["regles"] = [],
  affectations:ConfigurationMetreClasse["affectations"] = []):ConfigurationMetreClasse => ({categories,regles,affectations});
function jeu() {
  const murs=ok(poserMurs(modeleVide(),[[v3(0,0,0),v3(4,0,0)]],{epaisseur:.3,hauteur:3,reference:"axe",
    couches:[{nom:"Extérieur",epaisseur:.1},{nom:"Structure",epaisseur:.2}]}));
  return ok(poserBaie(murs.modele,murs.ids[0]!,{genre:"porte",distance:1,largeur:1.25,hauteur:2,allege:0,vantaux:1,main:"gauche",cote:"gauche"})).modele;
}
describe("F11.4 · métré classé",()=>{
  it("ne préconfigure aucune catégorie ni règle ; distingue mur et baie sans recompter les maillages",()=>{
    const t=tableauMetreClasse(jeu(),tout);
    expect(t.lignes).toEqual([]);expect(t.sousTotaux).toEqual([]);
    expect(t.nonClasses.map(x=>x.objet.genre)).toEqual(["mur","baie"]);
    expect(t.nonClasses[1]?.objet.couleurPossible).toBe(false);
  });

  it("réutilise les surfaces nettes F11.3 et sépare les sous-totaux par unité",()=>{
    const m=jeu(), r=inventaireMetreClasse(m,tout).objets;
    const c=config([cat("M","m²"),cat("B","m²"),cat("U")],[
      {id:"mur",champ:"genre",valeur:"mur",categorie:"M"},
      {id:"porte",champ:"nom",valeur:"porte",categorie:"B"},
    ]);
    const t=tableauMetreClasse(enregistrerMetreClasse(m,c)!.modele,tout);
    expect(t.lignes.map(x=>[x.categorie.code,x.quantite])).toEqual([["B",2.5],["M",9.5]]);
    expect(t.sousTotaux).toMatchObject([{unite:"m²",quantite:12,nonMesurables:0}]);
    const autre=enregistrerMetreClasse(m,config(c.categories,c.regles,[{objet:r[1]!.cle,categorie:"U"}]))!.modele;
    const t2=tableauMetreClasse(autre,tout);
    expect(t2.sousTotaux.map(x=>[x.unite,x.quantite])).toEqual([["m²",9.5],["u",1]]);
    expect(csvMetreClasse(t2)).toContain('"m²";"9,5"');
    expect(csvMetreClasse({...t2,tronque:true})).toBeNull();
  });

  it("la première règle gagne, une affectation manuelle gagne sur les deux, la sélection garde le chemin d'objet",()=>{
    const origine=executerScript('planche.grouper(planche.boite([2,0,0],2,3,4),"Étagère");',modeleVide()).modele;
    const o=Object.values(origine.racine.occurrences)[0]!;
    const id=inventaireMetreClasse(origine,tout).objets[0]!.cle;
    const regles=[
      {id:"r1",champ:"nom",valeur:"ETAGERE",categorie:"V"} as const,
      {id:"r2",champ:"genre",valeur:"objet",categorie:"U"} as const,
    ];
    const categories=[cat("V","m³"),cat("U")];
    const p1=enregistrerMetreClasse(origine,config(categories,regles))!.modele;
    const t=tableauMetreClasse(p1,{portee:{portee:"selection",ids:[o.id],chemin:[]}});
    expect(t.lignes[0]?.objets[0]).toMatchObject({source:"regle",regles,quantite:24,objet:{chemin:[o.id]}});
    const p2=enregistrerMetreClasse(p1,config(categories,regles,[{objet:id,categorie:"U"}]))!.modele;
    expect(tableauMetreClasse(p2,tout).lignes[0]?.objets[0]).toMatchObject({source:"manuelle",quantite:1});
    expect(tableauMetreClasse(p2,{portee:{portee:"selection",ids:[],chemin:[]}}).lignes).toEqual([]);
    expect(p2.racine).toStrictEqual(p1.racine);
    expect(p2.definitions).toStrictEqual(p1.definitions);
  });

  it("garde le configuration dans la sauvegarde native, le delta et l'annulation sans changer la géométrie",()=>{
    const m=jeu(), c=config([cat("A")],[{id:"r",champ:"genre",valeur:"mur",categorie:"A"}]);
    const p=enregistrerMetreClasse(m,c)!.modele;
    const serialise=lireModelePlanche(JSON.parse(JSON.stringify(p)))!;
    expect(configMetreClasse(serialise)).toEqual(c);
    const aller=differencePlanche(m,p)!;
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(aller)))).toBe(true);
    expect(empreintePlanche(appliquerDeltaPlanche(m,aller))).toBe(empreintePlanche(p));
    const retour=differencePlanche(p,m)!;
    expect(estDeltaPlanche(retour)).toBe(true);
    expect(empreintePlanche(appliquerDeltaPlanche(p,retour))).toBe(empreintePlanche(m));
    const copier=modifierAnnotations(p,a=>{a.balises.b1={id:"b1",nom:"Test",couleur:"#112233",visible:true};}).modele;
    expect(configMetreClasse(copier)).toEqual(c);
    expect(enregistrerMetreClasse(m,{...c,categories:[cat("A"),cat("A")]})).toBeNull();
    expect(estConfigurationMetreClasse({...c,regles:[{...c.regles[0],categorie:"manquante"}]})).toBe(false);
    expect(estDeltaPlanche({annotations:{metreClasse:{categories:[{}],regles:[],affectations:[]}}})).toBe(false);
  });

  it("ne remplace pas une quantité absente par zéro si la paroi n'est plus intacte",()=>{
    const m=jeu(), occ=Object.keys(m.racine.occurrences)[0]!;
    const d=deplacer(m,[occ],v3(5,0,0)).modele;
    const c=config([cat("A","m²")],[{id:"r",champ:"genre",valeur:"mur",categorie:"A"}]);
    const t=tableauMetreClasse(enregistrerMetreClasse(d,c)!.modele,tout);
    expect(t.lignes[0]).toMatchObject({quantite:null,nonMesurables:1});
    expect(t.sousTotaux[0]).toMatchObject({quantite:null,nonMesurables:1});
  });

  it("emploie la surface nette de la dalle, et la surface et le volume propres au local",()=>{
    const a=ok(poserDalle(modeleVide(),[v3(0,0,0),v3(4,0,0),v3(4,3,0),v3(0,3,0)],
      [[v3(1,1,0),v3(2,1,0),v3(2,2,0),v3(1,2,0)]],{epaisseur:.2,usage:null,decalage:0},null));
    const sol=ajouterRectangle(a.modele,v3(10,0,0),v3(2,0,0),v3(0,3,0)).modele;
    const face=Object.keys(sol.racine.faces)[0]!;
    const local=ok(creerLocal(sol,face,{numero:"01",nom:"Vestiaire",hauteur:2.5}));
    const x=inventaireMetreClasse(local.modele,tout).objets;
    expect(x.find(x=>x.genre==="dalle")?.quantite("m²")).toBe(11);
    expect(x.find(x=>x.genre==="local")?.quantite("m²")).toBe(6);
    expect(x.find(x=>x.genre==="local")?.quantite("m³")).toBe(15);
  });
});
