import { describe,expect,it } from "vitest";
import { ajouterRectangle,modeleVide,poserSchemaParametrique,preparerSchemaParametrique,executerScript,v3 } from "@parcours/sandbox-planche-model";
import { dispositionSchema,modifierControleSchema,modifierNoeudSchema,nouveauSchema,retirerNoeudSchema } from "./schema-parametrique-edition";
import { lignesApercuSchema } from "./schema-parametrique-apercu";

describe("F18.6b · éditeur natif",()=>{
  const p={id:"valeur",type:"parametre",valeur:2} as const;
  it("prépare un brouillon distinct sans modifier le graphe repris et range les dépendances avant la sortie",()=>{
    const projet=nouveauSchema("Étage",["etage"]);
    const avant=modifierNoeudSchema(projet,p);
    const apres=modifierControleSchema(avant,p.id,{min:1,max:5,unite:"m"});
    expect(projet.id).toBe("etage-2");
    expect(avant.controles).toBeUndefined();
    expect(apres.controles?.valeur?.max).toBe(5);
    const calc={id:"resultat",type:"calcul",operation:"cosinus",a:p.id} as const;
    const g=dispositionSchema([calc,p]);
    expect(g.places[0]!.x).toBeGreaterThan(g.places[1]!.x);
    expect(retirerNoeudSchema(apres,p.id).controles).toEqual({});
    expect(dispositionSchema([{...calc,a:calc.id}]).places).toHaveLength(1);
  });
  it("trace les arêtes du groupe créé et aucune de la face d'origine",()=>{
    const precedent=ajouterRectangle(modeleVide(),v3(30,30,0),v3(1,0,0),v3(0,1,0)).modele;
    const s={id:"schema",nom:"Aperçu",version:1,noeuds:[{id:"zero",type:"parametre",valeur:0},p,
      {id:"boite",type:"geometrie",forme:"boite",origine:["zero","zero","zero"],mesure:[p.id,p.id,p.id]}]};
    const prep=preparerSchemaParametrique(precedent,s);if(!prep.ok)throw Error(prep.raison);
    const exec=executerScript(prep.code,prep.scratch);
    const m=poserSchemaParametrique(precedent,prep.schema,exec.modele);
    if(!m)throw Error("pose");
    const lignes=lignesApercuSchema(m,"schema");
    expect(lignes).toHaveLength(12);
    expect(lignes.flat().every(q=>q.x<=2&&q.y<=2)).toBe(true);
    expect(lignesApercuSchema(precedent,"schema")).toEqual([]);
  });
});
