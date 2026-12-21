/**
 * A14.1 · conformité des deux services paramétriques existants aux contrats géométriques CG v1.0
 * (docs/workstreams/moteur-3d/CONTRATS-GEOMETRIQUES.md, §12) : schémas natifs F18.6 et tirage de dispersion du paquet Site.
 * Ces cas complètent les témoins existants (schema-parametrique*.test.ts, extension-site.test.ts, recette Worker) ;
 * le tableau de conformité est dans analyses/missions/voie-a-lot-14-mission.md.
 */
import { describe,expect,it } from "vitest";
import { MAX_NOEUDS,MAX_SCHEMAS_PLANCHE,validerSchema,type SchemaParametrique } from "./schema-parametrique.js";
import { enregistrerSchemaParametrique,poserSchemaParametrique,preparerSchemaParametrique } from "./schema-parametrique-planche.js";
import { executerScript } from "./scripts.js";
import { modeleVide,modifierAnnotations,verrouillerOccurrences,type Modele } from "./geometrie-libre.js";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { tirerSurfaceSiteLocale } from "./site-calc.js";
import { exemplesSchemas } from "./__fixtures__/schema-parametrique.js";

// Paramètre de projet lu par le schéma « poteaux » de la recette (valeur de recette, pas une donnée de projet).
const planche=()=>modifierAnnotations(modeleVide(),a=>{a.reglages={...REGLAGES_DEFAUT,parametres:{hauteur:{id:"hauteur",nom:"Hauteur",valeur:3}}};}).modele;
const positions=(m:Modele)=>Object.values(m.definitions).map(d=>Object.values(d.contenu.sommets).map(s=>[s.position.x,s.position.y,s.position.z]));
const generer=(avant:Modele,s:SchemaParametrique)=>{
  const p=preparerSchemaParametrique(avant,s);
  if(!p.ok)throw new Error(p.raison);
  const r=executerScript(p.code,p.scratch);
  if(r.erreur)throw new Error(String(r.erreur.message));
  return {p,genere:r.modele};
};

describe("A14.1 · CG-5 reproductibilité des schémas",()=>{
  it.each(exemplesSchemas.map(s=>[s.id,s] as const))("%s : même schéma, même instantané ⇒ mêmes sommets, bit à bit et dans le même ordre",(_id,s)=>{
    const m=enregistrerSchemaParametrique(planche(),s);
    if(!m)throw new Error("Schéma non enregistré");
    const a=positions(generer(m,s).genere),b=positions(generer(m,s).genere);
    expect(a.length).toBeGreaterThan(0);
    for(const [i,def] of a.entries())for(const [j,xyz] of def.entries())for(const [k,v] of xyz.entries())expect(Object.is(v,b[i]![j]![k])).toBe(true);
    const inverse={...s,noeuds:[...s.noeuds].reverse()};
    expect(positions(generer(m,inverse).genere)).toEqual(a);
  });
});

describe("A14.1 · CG-7 limites et CG-4 / CG-6 pose",()=>{
  const base=exemplesSchemas[0];
  it("refuse au-delà de 64 nœuds et de 24 schémas par Planche",()=>{
    const trop={...base,noeuds:[...base.noeuds,...Array.from({length:MAX_NOEUDS},(_,i)=>({id:`k${i}`,type:"parametre" as const,valeur:i}))]};
    expect(validerSchema(trop)).toEqual({ok:false,raison:"limite"});
    let m:Modele|null=planche();
    for(let i=0;i<MAX_SCHEMAS_PLANCHE;i++)m=enregistrerSchemaParametrique(m!,{...base,id:`s${i}`});
    expect(m).not.toBeNull();
    expect(enregistrerSchemaParametrique(m!,{...base,id:"en-trop"})).toBeNull();
    expect(preparerSchemaParametrique(m!,{...base,id:"en-trop"})).toEqual({ok:false,raison:"limite"});
  });
  it("ne remplace pas un groupe verrouillé et laisse la Planche intacte",()=>{
    const m=enregistrerSchemaParametrique(planche(),base)!;
    const {p,genere}=generer(m,base);
    const pose=poserSchemaParametrique(m,p.schema,genere)!;
    const groupe=pose.annotations!.schemasParametriques![base.id]!.groupe!;
    const verrou=verrouillerOccurrences(pose,[groupe],true).modele;
    const relance=generer(verrou,base);
    expect(poserSchemaParametrique(verrou,relance.p.schema,relance.genere)).toBeNull();
  });
  it("refuse un résultat calculé sur un instantané dépassé ou mal formé",()=>{
    const m=enregistrerSchemaParametrique(planche(),base)!;
    const {p,genere}=generer(m,base);
    const pose=poserSchemaParametrique(m,p.schema,genere)!;
    // Le même résultat ne se pose pas deux fois : la Planche a avancé depuis l'instantané (identifiants consommés).
    expect(poserSchemaParametrique(pose,p.schema,genere)).toBeNull();
    // Un résultat sans groupe unique à la racine n'est jamais posé.
    expect(poserSchemaParametrique(m,p.schema,modeleVide())).toBeNull();
  });
});

describe("A14.1 · CG-3, CG-5 et CG-7 · tirage de dispersion du paquet Site",()=>{
  const zone={poly:[[0,0],[20,0],[20,20],[0,20]] as [number,number][],aire:400};
  const reglages=(graine:number)=>({densite:2,dmin:0.5,graine});
  it("même zone, mêmes réglages, même graine ⇒ mêmes points ; la graine suivante change la disposition",()=>{
    const a=tirerSurfaceSiteLocale(zone,[],reglages(7)),b=tirerSurfaceSiteLocale(zone,[],reglages(7)),c=tirerSurfaceSiteLocale(zone,[],reglages(8));
    expect(a).not.toBeNull();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(c)).not.toBe(JSON.stringify(a));
  });
  it("refuse une graine non entière ou hors 32 bits, une coordonnée non finie et un contour trop grand",()=>{
    expect(tirerSurfaceSiteLocale(zone,[],reglages(1.5))).toBeNull();
    expect(tirerSurfaceSiteLocale(zone,[],reglages(2**32))).toBeNull();
    expect(tirerSurfaceSiteLocale(zone,[],reglages(-1))).toBeNull();
    expect(tirerSurfaceSiteLocale({...zone,poly:[[0,0],[Number.NaN,0],[1,1]]},[],reglages(1))).toBeNull();
    const enorme=Array.from({length:50_001},(_,i)=>[i,i%2] as [number,number]);
    expect(tirerSurfaceSiteLocale({poly:enorme,aire:1},[],reglages(1))).toBeNull();
  });
});
