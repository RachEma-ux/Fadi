/** F18.6a : petit graphe natif, compilé en texte borné pour le Worker de la Planche. */
import { MAX_CODE_SCRIPT, MAX_OPERATIONS_SCRIPT } from "./scripts.js";

import { SIGNATURES_SCHEMA } from "./schema-parametrique-catalogue.js";
import { lireNoeudSchemaNatif, refsSchemaNatif, typeSchemaNatif, type NoeudSchemaNatif, type TypeSchema } from "./schema-parametrique-ports.js";

export type NoeudSchema = { readonly id: string } & (
  | { readonly type: "parametre"; readonly valeur: number }
  | { readonly type: "lecture"; readonly parametre: string }
  | { readonly type: "calcul"; readonly operation: "addition"|"soustraction"|"produit"|"division"|"sinus"|"cosinus"|"radians"; readonly a: string; readonly b?: string }
  | { readonly type: "serie"; readonly nombre: string; readonly debut: string; readonly pas: string }
  | { readonly type: "geometrie"; readonly forme: "boite"|"segment"; readonly origine: readonly [string,string,string]; readonly mesure: readonly [string,string,string] }
) | NoeudSchemaNatif;
export interface ControleSchema { readonly min:number; readonly max:number; readonly unite:"m"|"degres"|"sans"; }
export interface SchemaParametrique {
  readonly version: 1|2;
  readonly controles?: Readonly<Record<string,ControleSchema>>;
  readonly id: string;
  readonly nom: string;
  readonly noeuds: readonly NoeudSchema[];
}
export interface SchemaParametriqueEnregistre { readonly schema: SchemaParametrique; readonly groupe?: string }
export type SchemasParametriques = Readonly<Record<string, SchemaParametriqueEnregistre>>;
export const MAX_SCHEMAS_PLANCHE=24;
export const MAX_NOEUDS=64, MAX_SERIE=64, MAX_FORMES=480;
const idValide=(v:unknown):v is string=>typeof v==="string" && /^[a-z][a-z0-9-]{0,39}$/.test(v);
const nomValide=(v:unknown):v is string=>typeof v==="string" && v.trim()===v && v.length>0 && v.length<=60 && !/[\u0000-\u001f\u007f]/.test(v);
const nombreValide=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const objet=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(o:Record<string,unknown>,k:readonly string[])=>Object.keys(o).length===k.length&&k.every(p=>Object.hasOwn(o,p));
const triplet=(v:unknown):v is readonly [string,string,string]=>Array.isArray(v)&&v.length===3&&v.every(idValide);
const binaire:Readonly<Record<string,string>>={addition:"+",soustraction:"-",produit:"*",division:"/"};
const erreur=(raison:"forme"|"reference"|"cycle"|"type"|"limite"|"unite",noeud?:string)=>({ok:false as const,raison,...(noeud?{noeud}:{})});
type ErreurSchema=ReturnType<typeof erreur>;
export const refsSchema=(n:NoeudSchema):readonly string[]=>n.type==="calcul"?n.b?[n.a,n.b]:[n.a]
  :n.type==="serie"?[n.nombre,n.debut,n.pas]:n.type==="geometrie"?[...n.origine,...n.mesure]
  :n.type==="texte"||n.type==="point"||n.type==="indice"||n.type==="appel"?refsSchemaNatif(n):[];
function lireNoeud(v:unknown,version:1|2):NoeudSchema|null{
  if(!objet(v)||!idValide(v.id))return null;
  const {id}=v;
  switch(v.type){
    case "parametre":return exact(v,["id","type","valeur"])&&nombreValide(v.valeur)?{id,type:v.type,valeur:v.valeur}:null;
    case "lecture":return exact(v,["id","type","parametre"])&&nomValide(v.parametre)?{id,type:v.type,parametre:v.parametre}:null;
    case "calcul":
      if(!idValide(v.a))return null;
      if(v.operation==="sinus"||v.operation==="cosinus"||v.operation==="radians")return exact(v,["id","type","operation","a"])?{id,type:v.type,operation:v.operation,a:v.a}:null;
      return (v.operation==="addition"||v.operation==="soustraction"||v.operation==="produit"||v.operation==="division")&&idValide(v.b)&&exact(v,["id","type","operation","a","b"])?{id,type:v.type,operation:v.operation,a:v.a,b:v.b}:null;
    case "serie":return exact(v,["id","type","nombre","debut","pas"])&&idValide(v.nombre)&&idValide(v.debut)&&idValide(v.pas)?{id,type:v.type,nombre:v.nombre,debut:v.debut,pas:v.pas}:null;
    case "geometrie":return exact(v,["id","type","forme","origine","mesure"])&&(v.forme==="boite"||v.forme==="segment")&&triplet(v.origine)&&triplet(v.mesure)?{id,type:v.type,forme:v.forme,origine:[...v.origine],mesure:[...v.mesure]}:null;
    default:return version===2?lireNoeudSchemaNatif(v,id):null;
  }
}
/** D3 : version d'algorithme d'une exécution de schéma (clé de calcul) = paquet appelant + version du schéma. */
export const versionAlgorithmeSchema=(paquet:string,version:1|2):string=>`${paquet}+schema-v${version}`;
export function validerSchema(v:unknown):ErreurSchema|{readonly ok:true;readonly schema:SchemaParametrique;readonly ordre:readonly NoeudSchema[];readonly types:ReadonlyMap<string,TypeSchema>} {
  if(!objet(v)||(v.version!==1&&v.version!==2)||!idValide(v.id)||!nomValide(v.nom)||!Array.isArray(v.noeuds)||v.noeuds.length===0)return erreur("forme");
  const avecControles=Object.hasOwn(v,"controles");
  if(!exact(v,avecControles?["version","id","nom","noeuds","controles"]:["version","id","nom","noeuds"])||(avecControles&&(v.version!==2||!objet(v.controles))))return erreur("forme");
  if(v.noeuds.length>MAX_NOEUDS)return erreur("limite");
  const ns=new Map<string,NoeudSchema>();
  for(const x of v.noeuds){const n=lireNoeud(x,v.version);if(!n||ns.has(n.id))return erreur("forme");ns.set(n.id,n);}
  const controles:Record<string,ControleSchema>={};
  if(avecControles&&objet(v.controles)){
    if(Object.keys(v.controles).length>ns.size)return erreur("limite");
    for(const id of Object.keys(v.controles).sort()){
      const o=v.controles[id],n=ns.get(id);
      if(n?.type!=="parametre"||!objet(o)||!exact(o,["min","max","unite"])||!nombreValide(o.min)||!nombreValide(o.max)||o.min>=o.max||!Number.isFinite(o.max-o.min)||
        n.valeur<o.min||n.valeur>o.max||(o.unite!=="m"&&o.unite!=="degres"&&o.unite!=="sans"))return erreur("forme",id);
      controles[id]={min:o.min,max:o.max,unite:o.unite};
    }
  }
  const ordre:NoeudSchema[]=[], etats=new Map<string,1|2>(), types=new Map<string,TypeSchema>();
  // CG v1.0, CG-1.4 et D5 : chaque nœud porte une dimension [exposant des degrés, des mètres, des radians], tirée des
  // paramètres déclarés (« degres », « m », « sans ») et du nœud « radians ». Une dimension est explicite quand elle
  // vient d'une déclaration (y compris « sans ») ou d'un calcul qui en lit une ; elle est implicite pour un paramètre
  // non déclaré, une lecture ou un appel natif, qui s'accordent avec toute dimension (convention historique).
  // Produit et division additionnent et soustraient les exposants (un quotient de deux angles en degrés est un rapport
  // sans unité, un produit de deux angles n'est plus un angle) ; addition, soustraction et série refusent deux
  // dimensions explicites différentes (degrés + radians, angle + longueur, angle + nombre déclaré « sans »).
  // « radians » n'accepte qu'un angle en degrés et rend un angle en radians ; sinus et cosinus n'acceptent qu'un
  // angle en radians ou un nombre sans dimension. L'élément d'une série (« indice ») garde la dimension de la série.
  // Le port « degres » des appels natifs (tourner) n'accepte qu'un angle en degrés ou une valeur non annotée.
  type Dimension=readonly [number,number,number];
  interface Unite{d:Dimension;explicite:boolean}
  const SANS:Dimension=[0,0,0], DEGRES:Dimension=[1,0,0], RADIANS:Dimension=[0,0,1];
  const IMPLICITE:Unite={d:SANS,explicite:false};
  const dims=new Map<string,Unite>();
  const dim=(id:string):Unite=>dims.get(id)??IMPLICITE;
  const egale=(a:Dimension,b:Dimension)=>a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2];
  const sansDim=(d:Dimension)=>egale(d,SANS);
  const fusion=(a:Unite,b:Unite):Unite|null=>!a.explicite?b:!b.explicite||egale(a.d,b.d)?a:null;
  const unite=(n:NoeudSchema):Unite|null=>{
    if(n.type==="parametre"){
      const u=controles[n.id]?.unite;
      return u===undefined?IMPLICITE:{d:u==="degres"?DEGRES:u==="m"?[0,1,0]:SANS,explicite:true};
    }
    if(n.type==="serie")return fusion(dim(n.debut),dim(n.pas));
    if(n.type==="indice")return dim(n.liste);
    if(n.type==="appel"){
      const s=SIGNATURES_SCHEMA[n.fonction];
      const ok=n.entrees.every((id,i)=>{
        if(s.entrees[i]?.id!=="degres")return true;
        const u=dim(id);return !u.explicite||egale(u.d,DEGRES);
      });
      return ok?IMPLICITE:null;
    }
    if(n.type!=="calcul")return IMPLICITE;
    const a=dim(n.a), b=n.b===undefined?IMPLICITE:dim(n.b);
    const explicite=a.explicite||b.explicite;
    switch(n.operation){
      case "radians":return egale(a.d,DEGRES)?{d:RADIANS,explicite:true}:null;
      case "sinus":case "cosinus":return sansDim(a.d)||egale(a.d,RADIANS)?{d:SANS,explicite:true}:null;
      case "produit":return {d:[a.d[0]+b.d[0],a.d[1]+b.d[1],a.d[2]+b.d[2]],explicite};
      case "division":return {d:[a.d[0]-b.d[0],a.d[1]-b.d[1],a.d[2]-b.d[2]],explicite};
      default:return fusion(a,b);
    }
  };
  function trier(n:NoeudSchema):ErreurSchema|null{
    if(etats.get(n.id)===2)return null;
    if(etats.get(n.id)===1)return erreur("cycle",n.id);
    etats.set(n.id,1);
    const refs=refsSchema(n);
    for(const r of refs){
      const p=ns.get(r);if(!p)return erreur("reference",n.id);
      const e=trier(p);if(e)return e;
    }
    let type:TypeSchema|null;
    switch(n.type){
      case "parametre":case "lecture":type="nombre";break;
      case "calcul":case "serie":case "geometrie":{
        const permetSerie=n.type!=="serie";
        if(!refs.every(id=>types.get(id)==="nombre"||(permetSerie&&types.get(id)==="serie")))return erreur("type",n.id);
        type=n.type==="geometrie"?"rien":n.type==="serie"||refs.some(id=>types.get(id)==="serie")?"serie":"nombre";
        break;
      }
      default:type=typeSchemaNatif(n,types);
    }
    if(type===null)return erreur("type",n.id);
    const u=unite(n);
    if(u===null)return erreur("unite",n.id);
    if(u.explicite)dims.set(n.id,u);
    types.set(n.id,type);
    etats.set(n.id,2);ordre.push(n);return null;
  }
  for(const k of [...ns.keys()].sort()){const e=trier(ns.get(k)!);if(e)return e;}
  if(!ordre.some(n=>n.type==="geometrie"||(n.type==="appel"&&SIGNATURES_SCHEMA[n.fonction].famille==="geometrie")))return erreur("forme");
  return {ok:true,schema:{id:v.id,nom:v.nom,version:v.version,noeuds:[...ns.keys()].sort().map(k=>ns.get(k)!),...(avecControles?{controles}:{})},ordre,types};
}
export function estSchemasParametriques(v:unknown):v is SchemasParametriques{
  if(!objet(v)||Object.keys(v).length>MAX_SCHEMAS_PLANCHE)return false;
  return Object.entries(v).every(([id,r])=>{
    if(!idValide(id)||!objet(r)||!exact(r,Object.hasOwn(r,"groupe")?["schema","groupe"]:["schema"]))return false;
    if(Object.hasOwn(r,"groupe")&&(typeof r.groupe!=="string"||!/^o[1-9][0-9]*$/.test(r.groupe)))return false;
    const s=validerSchema(r.schema);return s.ok&&s.schema.id===id;
  })&&new Set(Object.values(v).flatMap(r=>objet(r)&&typeof r.groupe==="string"?[r.groupe]:[])).size===Object.values(v).filter(r=>objet(r)&&typeof r.groupe==="string").length;
}

export function compilerSchema(v:unknown):ErreurSchema|{readonly ok:true;readonly schema:SchemaParametrique;readonly code:string}{
  const r=validerSchema(v);if(!r.ok)return r;
  const V=new Map(r.ordre.map((x,i)=>[x.id,`n${i+1}`]));
  const e=(id:string)=>V.get(id)!;
  const limites=Math.min(MAX_FORMES,Math.floor((MAX_OPERATIONS_SCRIPT-1)/4));
  const lignes=[
    "// Généré par la Planche à partir d'un schéma paramétrique v" + r.schema.version + ".",
    `const fini = (x) => { if (!Number.isFinite(x)) throw new Error("F18_SCHEMA_NUMBER"); return x; };`,
    `const serie = (n, a, p) => { if (!Number.isInteger(n) || n < 1 || n > ${MAX_SERIE}) throw new Error("F18_SCHEMA_SERIE"); return Array.from({length:n}, (_,i) => fini(a+i*p)); };`,
    "const calc = (f, a, b) => {",
    "  const ag = Array.isArray(a), bg = Array.isArray(b);",
    "  if (!ag && !bg) return fini(f(a,b));",
    "  if (ag && bg && a.length !== b.length) throw new Error(\"F18_SCHEMA_SERIE\");",
    "  return (ag?a:b).map((_,i) => fini(f(ag?a[i]:a,bg?b[i]:b)));",
    "};",
    "const formes = []; let total = 0;",
    "const produire = (f, valeurs) => {",
    "  const tailles = valeurs.filter(Array.isArray).map(v => v.length);",
    "  const n = tailles[0] ?? 1;",
    `  if (tailles.some(t => t !== n) || (total += n) > ${limites}) throw new Error("F18_SCHEMA_GEOMETRY");`,
    "  for (let i=0;i<n;i++) f(...valeurs.map(v => fini(Array.isArray(v)?v[i]:v)));",
    "};",
  ];
  if(r.schema.version===2)lignes.push("const element = (liste, i) => { if (!Array.isArray(liste) || !Number.isInteger(i) || i < 0 || i >= liste.length) throw new Error('F18_SCHEMA_INDEX'); return liste[i]; };");
  for(const n of r.ordre){
    const k=e(n.id);
    if(n.type==="parametre")lignes.push(`const ${k} = ${JSON.stringify(n.valeur)};`);
    if(n.type==="lecture")lignes.push(`const ${k} = fini(planche.parametre(${JSON.stringify(n.parametre)}));`);
    if(n.type==="calcul"){
      const x=e(n.a);
      const op=n.operation==="sinus"?"a => Math.sin(a)":n.operation==="cosinus"?"a => Math.cos(a)":n.operation==="radians"?"a => a * Math.PI / 180":`(a,b) => a ${binaire[n.operation]} b`;
      lignes.push(`const ${k} = calc(${op}, ${x}${n.b?`, ${e(n.b)}`:""});`);
    }
    if(n.type==="serie")lignes.push(`const ${k} = serie(${refsSchema(n).map(e).join(", ")});`);
    if(n.type==="texte")lignes.push(`const ${k} = ${JSON.stringify(n.valeur)};`);
    if(n.type==="point")lignes.push(`const ${k} = [${n.xyz.map(e).join(", ")}];`);
    if(n.type==="indice")lignes.push(`const ${k} = element(${e(n.liste)}, ${e(n.indice)});`);
    if(n.type==="appel")lignes.push(`const ${k} = planche.${n.fonction}(${n.entrees.map(e).join(", ")});`);
    if(n.type==="geometrie"){
      const args=refsSchema(n).map(e).join(", ");
      lignes.push(n.forme==="boite"?`produire((x,y,z,a,b,c) => formes.push(...planche.boite([x,y,z],a,b,c)), [${args}]);`
        :`produire((x,y,z,a,b,c) => formes.push(...planche.ligne([x,y,z],[a,b,c])), [${args}]);`);
    }
  }
  if(r.schema.version===1)lignes.push("if (!formes.length) throw new Error(\"F18_SCHEMA_GEOMETRY\");",`planche.grouper(formes, ${JSON.stringify(r.schema.nom)});`);
  const code=lignes.join("\n")+"\n";
  return code.length>MAX_CODE_SCRIPT?erreur("limite"):{ok:true,schema:r.schema,code};
}
