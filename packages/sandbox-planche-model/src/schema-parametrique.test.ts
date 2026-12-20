import { describe,expect,it } from "vitest";
import { compilerSchema,estSchemasParametriques,validerSchema,type SchemaParametrique } from "./schema-parametrique.js";
import { executerScript } from "./scripts.js";
import { ajouterRectangle,modeleVide,modifierAnnotations,type Modele } from "./geometrie-libre.js";
import { appliquerDeltaPlanche,differencePlanche,empreintePlanche,estDeltaPlanche,lireModelePlanche } from "./delta.js";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { v3 } from "./vecteur.js";
import { enregistrerSchemaParametrique,poserSchemaParametrique,preparerSchemaParametrique } from "./schema-parametrique-planche.js";

const p=(id:string,valeur:number)=>({id,type:"parametre" as const,valeur});
const base:SchemaParametrique={version:1,id:"poteaux",nom:"Rangée de poteaux",noeuds:[
  p("zero",0),p("un",1),p("nb",3),p("entraxe",2),
  {id:"x",type:"serie",nombre:"nb",debut:"zero",pas:"entraxe"},
  {id:"poteau",type:"geometrie",forme:"boite",origine:["x","zero","zero"],mesure:["un","un","entraxe"]},
]};
describe("F18.6a · compilateur natif",()=>{
  it("compile de manière stable et regroupe une série d'objets créés par le langage natif",()=>{
    const a=compilerSchema(base),b=compilerSchema({...base,noeuds:[...base.noeuds].reverse()});
    expect(a).toEqual(b);
    if(!a.ok)throw new Error("Graphe de recette refusé");
    expect(a.code).toContain("planche.grouper(formes,");
    const m=modeleVide(), r=executerScript(a.code,m);
    expect(r.erreur).toBeNull();
    expect(Object.keys(m.racine.occurrences)).toEqual([]);
    expect(Object.keys(r.modele.racine.occurrences)).toHaveLength(1);
    const g=Object.values(r.modele.racine.occurrences)[0]!;
    expect(Object.keys(r.modele.definitions[g.definition]!.contenu.faces).length).toBeGreaterThan(12);
  });
  it("un cycle et une référence manquante sont refusés avant exécution",()=>{
    expect(validerSchema({...base,noeuds:[
      ...base.noeuds.filter(n=>n.id!=="un"),
      {id:"un",type:"calcul",operation:"addition",a:"un",b:"zero"},
    ]})).toMatchObject({ok:false,raison:"cycle"});
    expect(compilerSchema({...base,noeuds:base.noeuds.filter(n=>n.id!=="nb")})).toMatchObject({ok:false,raison:"reference"});
  });
  it("un type ambigu ou un entier hors borne n'écrit rien",()=>{
    const invalide={...base,noeuds:base.noeuds.map(n=>n.id==="poteau"?{...n,origine:["x","poteau","zero"]}:n)};
    expect(validerSchema(invalide)).toMatchObject({ok:false,raison:"cycle"});
    const large=compilerSchema({...base,noeuds:base.noeuds.map(n=>n.id==="nb"?p("nb",65):n)});
    if(!large.ok)throw new Error("La borne dépend du calcul dans le Worker");
    const m=modeleVide(),r=executerScript(large.code,m);
    expect(r.erreur?.message).toContain("F18_SCHEMA_SERIE");
    expect(r.modele).toBe(m);
  });
  it("valide une table enregistrable et refuse les doublons de groupe",()=>{
    expect(estSchemasParametriques({poteaux:{schema:base,groupe:"o5"}})).toBe(true);
    expect(estSchemasParametriques({poteaux:{schema:base,groupe:"o5"},autre:{schema:{...base,id:"autre"},groupe:"o5"}})).toBe(false);
  });
});

describe("F18.6a · persistance et remplacement transactionnel",()=>{
  it("conserve une géométrie étrangère, un groupe stable et un delta qui se relit après deux exécutions",()=>{
    const m=ajouterRectangle(modeleVide(),v3(0,0,0),v3(4,0,0),v3(0,3,0)).modele;
    const sauver=enregistrerSchemaParametrique(m,base);
    if(!sauver)throw new Error("Schéma non sauvegardé");
    const generer=(avant:Modele,s:SchemaParametrique)=>{
      const p=preparerSchemaParametrique(avant,s);
      if(!p.ok)throw new Error(p.raison);
      expect(p.scratch.racine.faces).toEqual({});
      const r=executerScript(p.code,p.scratch);
      expect(r.erreur).toBeNull();
      const apres=poserSchemaParametrique(avant,p.schema,r.modele);
      if(!apres)throw new Error("Pose refusée");
      return apres;
    };
    const a=generer(sauver,base);
    const b=generer(a,{...base,noeuds:base.noeuds.map(n=>n.id==="nb"?p("nb",2):n)});
    expect(b.racine.faces).toEqual(m.racine.faces);
    expect(Object.keys(b.racine.occurrences)).toEqual(Object.keys(a.racine.occurrences));
    expect(Object.keys(b.racine.occurrences)).toHaveLength(1);
    expect(b.definitions).not.toEqual(a.definitions);
    expect(b.annotations?.schemasParametriques?.poteaux?.groupe).toBe(a.annotations?.schemasParametriques?.poteaux?.groupe);
    const relu=lireModelePlanche(JSON.parse(JSON.stringify(b)));
    if(!relu)throw new Error("Planche non relue");
    expect(empreintePlanche(relu)).toBe(empreintePlanche(b));
    const d=differencePlanche(a,b);
    if(!d)throw new Error("Delta absent");
    expect(estDeltaPlanche(d)).toBe(true);
    const issuDelta=appliquerDeltaPlanche(a,d);
    expect(issuDelta.annotations?.schemasParametriques).toEqual(b.annotations?.schemasParametriques);
    expect(empreintePlanche(issuDelta)).toBe(empreintePlanche(b));
    const ancien=lireModelePlanche(JSON.parse(JSON.stringify(m)));
    if(!ancien)throw new Error("Ancienne Planche non relue");
    expect(empreintePlanche(ancien)).toBe(empreintePlanche(m));
  });
  it("lit un paramètre du projet en mètres, et une lecture manquante échoue sans poser le groupe",()=>{
    const schema:SchemaParametrique={...base,noeuds:base.noeuds.map(n=>n.id==="entraxe"?{id:n.id,type:"lecture",parametre:"Pas"}:n)};
    const m=modifierAnnotations(modeleVide(),a=>{a.reglages={...REGLAGES_DEFAUT,parametres:{pas:{id:"pas",nom:"Pas",valeur:2}}};}).modele;
    const q=preparerSchemaParametrique(m,schema);
    if(!q.ok)throw new Error(q.raison);
    expect(executerScript(q.code,q.scratch).erreur).toBeNull();
    expect(executerScript(q.code,modeleVide()).erreur?.cle).toBe("parametre");
    expect(Object.keys(m.racine.occurrences)).toHaveLength(0);
  });
});
