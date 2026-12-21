/** Données fabriquées pour la recette, jamais livrées au moteur comme exemples préchargés. */
import type { SchemaParametrique } from "../schema-parametrique.js";

type N=SchemaParametrique["noeuds"][number];
const p=(id:string,valeur:number):N=>({id,type:"parametre",valeur});
const s=(id:string,nombre:string,debut:string,pas:string):N=>({id,type:"serie",nombre,debut,pas});
const c=(id:string,operation:"addition"|"produit"|"sinus"|"cosinus",a:string,b?:string):N=>({id,type:"calcul",operation,a,...(b?{b}:{})});
const boite=(origine:readonly [string,string,string],mesure:readonly [string,string,string]):N=>({id:"forme",type:"geometrie",forme:"boite",origine,mesure});
export const exemplePoteaux:SchemaParametrique={id:"poteaux",nom:"Poteaux (recette)",version:1,noeuds:[
  p("zero",0),p("nb",4),p("pas",2),p("section",0.25),{type:"lecture",id:"h",parametre:"Hauteur"},
  s("x","nb","zero","pas"),boite(["x","zero","zero"],["section","section","h"]),
]};
export const exempleEscalier:SchemaParametrique={id:"escalier",nom:"Escalier (recette)",version:1,noeuds:[
  p("zero",0),p("nb",5),p("giron",0.3),p("h",0.17),p("largeur",1),
  s("x","nb","zero","giron"),s("z","nb","zero","h"),
  boite(["x","zero","z"],["giron","largeur","h"]),
]};
function tournant(helice:boolean):SchemaParametrique{
  return {id:helice?"helice":"spirale",nom:helice?"Hélice (recette)":"Spirale (recette)",version:1,noeuds:[
    p("zero",0),p("nb",12),p("angle",Math.PI/6),p("rayon",1),p("rise",0.12),p("taille",0.04),
    s("t","nb","zero","angle"),c("ct","cosinus","t"),c("st","sinus","t"),
    ...(helice?[s("z","nb","zero","rise")]:[s("r","nb","rayon","rise")]),
    c("x","produit","ct",helice?"rayon":"r"),c("y","produit","st",helice?"rayon":"r"),
    boite(["x","y",helice?"z":"zero"],["taille","taille","taille"]),
  ]};
}
export const exemplesSchemas=[exemplePoteaux,exempleEscalier,tournant(true),tournant(false)] as const;
