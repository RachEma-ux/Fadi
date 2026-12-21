import { describe,expect,it } from "vitest";
import { compilerSchema,validerSchema } from "./schema-parametrique.js";
import { executerScript } from "./scripts.js";
import { modeleVide } from "./geometrie-libre.js";
import { TOL } from "./vecteur.js";

/**
 * Contrats géométriques CG v1.0, CG-1 point 4 et décision D5 (docs/workstreams/moteur-3d/CONTRATS-GEOMETRIQUES.md) :
 * l'unité déclarée d'un paramètre est celle que lit le nœud qui le consomme. sinus et cosinus lisent des radians ;
 * un angle déclaré en degrés n'y arrive que par la conversion explicite « radians ».
 */
const p=(id:string,valeur:number)=>({id,type:"parametre" as const,valeur});
const hauteurBoite=(entree:string,extra:readonly object[]=[])=>({
  version:2 as const,id:"angle",nom:"Angle",
  controles:{angle:{min:0,max:180,unite:"degres" as const}},
  noeuds:[p("zero",0),p("un",1),p("angle",90),...extra,
    {id:"s",type:"calcul" as const,operation:"sinus" as const,a:entree},
    {id:"o",type:"point" as const,xyz:["zero","zero","zero"] as [string,string,string]},
    {id:"forme",type:"appel" as const,fonction:"boite" as const,entrees:["o","un","un","s"]},
  ],
});
const zMax=(code:string)=>{
  const r=executerScript(code,modeleVide());
  expect(r.erreur).toBeNull();
  const zs=Object.values(r.modele.definitions).flatMap(d=>Object.values(d.contenu.sommets).map(s=>s.position.z))
    .concat(Object.values(r.modele.racine.sommets).map(s=>s.position.z));
  return Math.max(...zs);
};

describe("CG v1.0 · D5 · unité des angles dans les schémas",()=>{
  it("refuse un angle en degrés lu directement par sinus (résultat faux : sin(90 rad) au lieu de sin(90°))",()=>{
    const r=validerSchema(hauteurBoite("angle"));
    expect(r).toEqual({ok:false,raison:"unite",noeud:"s"});
    expect(compilerSchema(hauteurBoite("angle")).ok).toBe(false);
  });
  it("garde l'unité à travers addition, série et produit par un nombre sans unité",()=>{
    const extra=[p("deux",2),{id:"double",type:"calcul" as const,operation:"produit" as const,a:"angle",b:"deux"}];
    expect(validerSchema(hauteurBoite("double",extra))).toEqual({ok:false,raison:"unite",noeud:"s"});
    const somme=[{id:"plus",type:"calcul" as const,operation:"addition" as const,a:"angle",b:"zero"}];
    expect(validerSchema(hauteurBoite("plus",somme))).toEqual({ok:false,raison:"unite",noeud:"s"});
  });
  it("un quotient de deux angles en degrés est un rapport sans unité, un quotient par un nombre reste en degrés",()=>{
    const rapport=[p("autre",45),{id:"q",type:"calcul" as const,operation:"division" as const,a:"angle",b:"autre"}];
    const s={...hauteurBoite("q",rapport),controles:{angle:{min:0,max:180,unite:"degres" as const},autre:{min:1,max:180,unite:"degres" as const}}};
    expect(validerSchema(s).ok).toBe(true);
    const moitie=[p("deux",2),{id:"q",type:"calcul" as const,operation:"division" as const,a:"angle",b:"deux"}];
    expect(validerSchema(hauteurBoite("q",moitie))).toEqual({ok:false,raison:"unite",noeud:"s"});
  });
  it("accepte la conversion explicite et donne sin(90°) = 1 à TOL près",()=>{
    const conv=[{id:"rad",type:"calcul" as const,operation:"radians" as const,a:"angle"}];
    const c=compilerSchema(hauteurBoite("rad",conv));
    expect(c.ok).toBe(true);
    if(!c.ok)throw new Error("schéma refusé");
    expect(Math.abs(zMax(c.code)-1)).toBeLessThan(TOL);
  });
  it("un produit de deux angles n'est plus un angle : (a × a) / a reste en degrés, sin le refuse (revue F2 #877, P1)",()=>{
    const extra=[{id:"carre",type:"calcul" as const,operation:"produit" as const,a:"angle",b:"angle"},
      {id:"q",type:"calcul" as const,operation:"division" as const,a:"carre",b:"angle"}];
    expect(validerSchema(hauteurBoite("q",extra))).toEqual({ok:false,raison:"unite",noeud:"s"});
    const carreRad=[{id:"carre",type:"calcul" as const,operation:"produit" as const,a:"angle",b:"angle"},
      {id:"rad",type:"calcul" as const,operation:"radians" as const,a:"carre"}];
    expect(validerSchema(hauteurBoite("rad",carreRad))).toEqual({ok:false,raison:"unite",noeud:"rad"});
    const conv=[{id:"carre",type:"calcul" as const,operation:"produit" as const,a:"angle",b:"angle"},
      {id:"q",type:"calcul" as const,operation:"division" as const,a:"carre",b:"angle"},
      {id:"rad",type:"calcul" as const,operation:"radians" as const,a:"q"}];
    const c=compilerSchema(hauteurBoite("rad",conv));
    expect(c.ok).toBe(true);
    if(!c.ok)throw new Error("schéma refusé");
    expect(Math.abs(zMax(c.code)-1)).toBeLessThan(TOL);
  });
  it("refuse une longueur dans sinus, une double conversion en radians et l'addition d'un angle et d'une longueur (P2)",()=>{
    const metres={...hauteurBoite("angle"),controles:{angle:{min:0,max:180,unite:"m" as const}}};
    expect(validerSchema(metres)).toEqual({ok:false,raison:"unite",noeud:"s"});
    const double=[{id:"r1",type:"calcul" as const,operation:"radians" as const,a:"angle"},{id:"r2",type:"calcul" as const,operation:"radians" as const,a:"r1"}];
    expect(validerSchema(hauteurBoite("r2",double))).toEqual({ok:false,raison:"unite",noeud:"r2"});
    const melange=[p("l",2),{id:"x",type:"calcul" as const,operation:"addition" as const,a:"angle",b:"l"},{id:"rad",type:"calcul" as const,operation:"radians" as const,a:"x"}];
    const s={...hauteurBoite("rad",melange),controles:{angle:{min:0,max:180,unite:"degres" as const},l:{min:0,max:10,unite:"m" as const}}};
    expect(validerSchema(s)).toEqual({ok:false,raison:"unite",noeud:"x"});
  });
  it("refuse la somme d'un angle en degrés et de sa conversion en radians (contre-revue F2 #877, P1)",()=>{
    const melange=[{id:"r",type:"calcul" as const,operation:"radians" as const,a:"angle"},
      {id:"t",type:"calcul" as const,operation:"addition" as const,a:"angle",b:"r"},
      {id:"rt",type:"calcul" as const,operation:"radians" as const,a:"t"}];
    expect(validerSchema(hauteurBoite("rt",melange))).toEqual({ok:false,raison:"unite",noeud:"t"});
    const homogene=[{id:"t",type:"calcul" as const,operation:"addition" as const,a:"angle",b:"angle"},
      {id:"rt",type:"calcul" as const,operation:"radians" as const,a:"t"}];
    expect(validerSchema(hauteurBoite("rt",homogene)).ok).toBe(true);
    const radiansSeuls=[{id:"r",type:"calcul" as const,operation:"radians" as const,a:"angle"},
      {id:"t",type:"calcul" as const,operation:"addition" as const,a:"r",b:"r"}];
    expect(validerSchema(hauteurBoite("t",radiansSeuls)).ok).toBe(true);
  });
  it("un nombre déclaré « sans » n'est pas une unité implicite : 90° + 1 est refusé, le zéro non annoté reste admis (seconde lecture E #877, P2)",()=>{
    const somme=[{id:"plus",type:"calcul" as const,operation:"addition" as const,a:"angle",b:"un"},
      {id:"rp",type:"calcul" as const,operation:"radians" as const,a:"plus"}];
    const s={...hauteurBoite("rp",somme),controles:{angle:{min:0,max:180,unite:"degres" as const},un:{min:0,max:2,unite:"sans" as const}}};
    expect(validerSchema(s)).toEqual({ok:false,raison:"unite",noeud:"plus"});
    const zero=[{id:"plus",type:"calcul" as const,operation:"addition" as const,a:"angle",b:"zero"},
      {id:"rp",type:"calcul" as const,operation:"radians" as const,a:"plus"}];
    expect(validerSchema(hauteurBoite("rp",zero)).ok).toBe(true);
  });
  it("l'élément d'une série garde l'unité de la série (seconde lecture E #877, P1)",()=>{
    const serie=(debut:string)=>[p("nb",2),{id:"x",type:"serie" as const,nombre:"nb",debut,pas:debut},
      {id:"el",type:"indice" as const,liste:"x",indice:"zero"}];
    expect(validerSchema(hauteurBoite("el",serie("angle")))).toEqual({ok:false,raison:"unite",noeud:"s"});
    const apres=[...serie("angle"),{id:"rel",type:"calcul" as const,operation:"radians" as const,a:"el"}];
    const c=compilerSchema(hauteurBoite("rel",apres));
    expect(c.ok).toBe(true);
    if(!c.ok)throw new Error("schéma refusé");
    expect(Math.abs(zMax(c.code)-1)).toBeLessThan(TOL);
    const avant=[{id:"r",type:"calcul" as const,operation:"radians" as const,a:"angle"},...serie("r")];
    expect(validerSchema(hauteurBoite("el",avant)).ok).toBe(true);
    const metres={...hauteurBoite("el",serie("angle")),controles:{angle:{min:0,max:180,unite:"m" as const}}};
    expect(validerSchema(metres)).toEqual({ok:false,raison:"unite",noeud:"s"});
  });
});

describe("CG v1.0 · D5 · port natif de rotation (seconde lecture E #877, P2)",()=>{
  const rotation=(controles:Record<string,{min:number;max:number;unite:"degres"|"m"|"sans"}>,entree="angle",extra:readonly object[]=[])=>({
    version:2 as const,id:"rot",nom:"Rotation",controles,
    noeuds:[p("zero",0),p("un",1),p("deux",2),p("angle",90),...extra,
      {id:"o",type:"point" as const,xyz:["zero","zero","zero"] as [string,string,string]},
      {id:"axe",type:"point" as const,xyz:["zero","zero","un"] as [string,string,string]},
      {id:"forme",type:"appel" as const,fonction:"boite" as const,entrees:["o","deux","un","un"]},
      {id:"tour",type:"appel" as const,fonction:"tourner" as const,entrees:["forme","o","axe",entree]},
    ],
  });
  const yMax=(code:string)=>{
    const r=executerScript(code,modeleVide());
    expect(r.erreur).toBeNull();
    const ys=Object.values(r.modele.definitions).flatMap(d=>Object.values(d.contenu.sommets).map(s=>s.position.y))
      .concat(Object.values(r.modele.racine.sommets).map(s=>s.position.y));
    return Math.max(...ys);
  };
  it("accepte un angle déclaré en degrés et tourne de 90°",()=>{
    const c=compilerSchema(rotation({angle:{min:0,max:180,unite:"degres"}}));
    expect(c.ok).toBe(true);
    if(!c.ok)throw new Error("schéma refusé");
    expect(Math.abs(yMax(c.code)-2)).toBeLessThan(TOL);
  });
  it("garde la convention historique en degrés pour une valeur non annotée",()=>{
    expect(validerSchema(rotation({})).ok).toBe(true);
  });
  it("refuse un angle converti en radians, une longueur et un nombre déclaré « sans »",()=>{
    const rad=[{id:"r",type:"calcul" as const,operation:"radians" as const,a:"angle"}];
    expect(validerSchema(rotation({angle:{min:0,max:180,unite:"degres"}},"r",rad))).toEqual({ok:false,raison:"unite",noeud:"tour"});
    expect(validerSchema(rotation({angle:{min:0,max:180,unite:"m"}}))).toEqual({ok:false,raison:"unite",noeud:"tour"});
    expect(validerSchema(rotation({angle:{min:0,max:180,unite:"sans"}}))).toEqual({ok:false,raison:"unite",noeud:"tour"});
  });
});

describe("CG v1.0 · D5 · paramètre déclaré sans unité",()=>{
  it("un angle sans unité déclarée reste lu en radians, comme les schémas existants",()=>{
    const s={...hauteurBoite("angle"),controles:{angle:{min:0,max:180,unite:"sans" as const}}};
    expect(validerSchema(s).ok).toBe(true);
  });
});
