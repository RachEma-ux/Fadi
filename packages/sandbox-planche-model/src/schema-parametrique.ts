/** F18.6a : petit graphe natif, compilé en texte borné pour le Worker de la Planche. */
import { MAX_CODE_SCRIPT, MAX_OPERATIONS_SCRIPT } from "./scripts.js";

type Noeud = { readonly id: string } & (
  | { readonly type: "parametre"; readonly valeur: number }
  | { readonly type: "lecture"; readonly parametre: string }
  | { readonly type: "calcul"; readonly operation: "addition"|"soustraction"|"produit"|"division"|"sinus"|"cosinus"; readonly a: string; readonly b?: string }
  | { readonly type: "serie"; readonly nombre: string; readonly debut: string; readonly pas: string }
  | { readonly type: "geometrie"; readonly forme: "boite"|"segment"; readonly origine: readonly [string,string,string]; readonly mesure: readonly [string,string,string] }
);
export interface SchemaParametrique {
  readonly version: 1;
  readonly id: string;
  readonly nom: string;
  readonly noeuds: readonly Noeud[];
}
export interface SchemaParametriqueEnregistre { readonly schema: SchemaParametrique; readonly groupe?: string }
export type SchemasParametriques = Readonly<Record<string, SchemaParametriqueEnregistre>>;
export const MAX_SCHEMAS_PLANCHE=24;
const MAX_NOEUDS=64, MAX_SERIE=64, MAX_FORMES=480;
const idValide=(v:unknown):v is string=>typeof v==="string" && /^[a-z][a-z0-9-]{0,39}$/.test(v);
const nomValide=(v:unknown):v is string=>typeof v==="string" && v.trim()===v && v.length>0 && v.length<=60 && !/[\u0000-\u001f\u007f]/.test(v);
const nombreValide=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const objet=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(o:Record<string,unknown>,k:readonly string[])=>Object.keys(o).length===k.length&&k.every(p=>Object.hasOwn(o,p));
const triplet=(v:unknown):v is readonly [string,string,string]=>Array.isArray(v)&&v.length===3&&v.every(idValide);
const binaire:Readonly<Record<string,string>>={addition:"+",soustraction:"-",produit:"*",division:"/"};
const erreur=(raison:"forme"|"reference"|"cycle"|"type"|"limite",noeud?:string)=>({ok:false as const,raison,...(noeud?{noeud}:{})});
type ErreurSchema=ReturnType<typeof erreur>;
const refs=(n:Noeud):readonly string[]=>n.type==="calcul"?n.b?[n.a,n.b]:[n.a]
  :n.type==="serie"?[n.nombre,n.debut,n.pas]:n.type==="geometrie"?[...n.origine,...n.mesure]:[];
function lireNoeud(v:unknown):Noeud|null{
  if(!objet(v)||!idValide(v.id))return null;
  const {id}=v;
  switch(v.type){
    case "parametre":return exact(v,["id","type","valeur"])&&nombreValide(v.valeur)?{id,type:v.type,valeur:v.valeur}:null;
    case "lecture":return exact(v,["id","type","parametre"])&&nomValide(v.parametre)?{id,type:v.type,parametre:v.parametre}:null;
    case "calcul":
      if(!idValide(v.a))return null;
      if(v.operation==="sinus"||v.operation==="cosinus")return exact(v,["id","type","operation","a"])?{id,type:v.type,operation:v.operation,a:v.a}:null;
      return (v.operation==="addition"||v.operation==="soustraction"||v.operation==="produit"||v.operation==="division")&&idValide(v.b)&&exact(v,["id","type","operation","a","b"])?{id,type:v.type,operation:v.operation,a:v.a,b:v.b}:null;
    case "serie":return exact(v,["id","type","nombre","debut","pas"])&&idValide(v.nombre)&&idValide(v.debut)&&idValide(v.pas)?{id,type:v.type,nombre:v.nombre,debut:v.debut,pas:v.pas}:null;
    case "geometrie":return exact(v,["id","type","forme","origine","mesure"])&&(v.forme==="boite"||v.forme==="segment")&&triplet(v.origine)&&triplet(v.mesure)?{id,type:v.type,forme:v.forme,origine:[...v.origine],mesure:[...v.mesure]}:null;
    default:return null;
  }
}
export function validerSchema(v:unknown):ErreurSchema|{readonly ok:true;readonly schema:SchemaParametrique;readonly ordre:readonly Noeud[]} {
  if(!objet(v)||!exact(v,["version","id","nom","noeuds"])||v.version!==1||!idValide(v.id)||!nomValide(v.nom)||!Array.isArray(v.noeuds)||v.noeuds.length===0)return erreur("forme");
  if(v.noeuds.length>MAX_NOEUDS)return erreur("limite");
  const ns=new Map<string,Noeud>();
  for(const x of v.noeuds){const n=lireNoeud(x);if(!n||ns.has(n.id))return erreur("forme");ns.set(n.id,n);}
  const ordre:Noeud[]=[], etats=new Map<string,1|2>(), series=new Set<string>();
  function trier(n:Noeud):ErreurSchema|null{
    if(etats.get(n.id)===2)return null;
    if(etats.get(n.id)===1)return erreur("cycle",n.id);
    etats.set(n.id,1);
    for(const r of refs(n)){
      const p=ns.get(r);if(!p)return erreur("reference",n.id);
      const e=trier(p);if(e)return e;
      if(p.type==="geometrie"||(n.type==="serie"&&series.has(p.id)))return erreur("type",n.id);
    }
    if(n.type==="serie"||(n.type==="calcul"&&refs(n).some(p=>series.has(p))))series.add(n.id);
    etats.set(n.id,2);ordre.push(n);return null;
  }
  for(const k of [...ns.keys()].sort()){const e=trier(ns.get(k)!);if(e)return e;}
  if(!ordre.some(n=>n.type==="geometrie"))return erreur("forme");
  return {ok:true,schema:{id:v.id,nom:v.nom,version:1,noeuds:[...ns.keys()].sort().map(k=>ns.get(k)!)},ordre};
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
    "// Généré par la Planche à partir d'un schéma paramétrique v1.",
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
  for(const n of r.ordre){
    const k=e(n.id);
    if(n.type==="parametre")lignes.push(`const ${k} = ${JSON.stringify(n.valeur)};`);
    if(n.type==="lecture")lignes.push(`const ${k} = fini(planche.parametre(${JSON.stringify(n.parametre)}));`);
    if(n.type==="calcul"){
      const x=e(n.a);
      const op=n.operation==="sinus"?"a => Math.sin(a)":n.operation==="cosinus"?"a => Math.cos(a)":`(a,b) => a ${binaire[n.operation]} b`;
      lignes.push(`const ${k} = calc(${op}, ${x}${n.b?`, ${e(n.b)}`:""});`);
    }
    if(n.type==="serie")lignes.push(`const ${k} = serie(${refs(n).map(e).join(", ")});`);
    if(n.type==="geometrie"){
      const args=refs(n).map(e).join(", ");
      lignes.push(n.forme==="boite"?`produire((x,y,z,a,b,c) => formes.push(...planche.boite([x,y,z],a,b,c)), [${args}]);`
        :`produire((x,y,z,a,b,c) => formes.push(...planche.ligne([x,y,z],[a,b,c])), [${args}]);`);
    }
  }
  lignes.push("if (!formes.length) throw new Error(\"F18_SCHEMA_GEOMETRY\");",`planche.grouper(formes, ${JSON.stringify(r.schema.nom)});`);
  const code=lignes.join("\n")+"\n";
  return code.length>MAX_CODE_SCRIPT?erreur("limite"):{ok:true,schema:r.schema,code};
}
