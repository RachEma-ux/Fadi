import { contexteFormule, definirDynamique, ErreurFormule, evaluerParametres, FONCTIONS_DYNAMIQUES, liensFormuleDynamique, nomDynamique, type CleErreurDynamique, type ErreurDynamique, type LienFormuleDynamique } from "./composants-dynamiques.js";
import { ATTRIBUTS_DYNAMIQUES, type Id, type Modele } from "./geometrie-libre.js";

export interface ContexteCompletionDynamique {
  readonly parametres:readonly string[];
  readonly projet:readonly string[];
  readonly objets:readonly string[];
}
export interface PropositionFormule {
  readonly type:"parametre"|"projet"|"objet"|"attribut"|"fonction";
  readonly libelle:string;
  readonly texte:string;
}
export interface CompletionDynamique {
  readonly debut:number;readonly fin:number;readonly propositions:readonly PropositionFormule[];
}
const canon=(s:string)=>s.normalize("NFC").toLowerCase();
const lettre=(s:string)=>/^[\p{L}\p{N}_!]$/u.test(s);
const estCoupeDansTexte=(source:string,c:number)=>{
  let texte=false,echappe=false;
  for(let i=0;i<c;i++){
    if(echappe){echappe=false;continue;}
    const j=source[i];
    if(texte&&j==="\\"){echappe=true;continue;}
    if(j==='"')texte=!texte;
  }
  return texte;
};
/** Complète le lexème entier sous le curseur, sans effacer l'expression à sa droite. */
export function completerFormuleDynamique(source:string,position:number,contexte:ContexteCompletionDynamique):CompletionDynamique {
  const c=Math.min(source.length,Math.max(0,Math.trunc(position)||0));
  const vide={debut:c,fin:c,propositions:[]};
  const eq=source.indexOf("=");
  if(!source.trimStart().startsWith("=")||c<=eq||estCoupeDansTexte(source,c))return vide;
  let debut=c,fin=c;
  while(debut>eq+1&&lettre(source[debut-1]!))debut--;
  while(fin<source.length&&lettre(source[fin]!))fin++;
  const prefixe=source.slice(debut,c), morceau=canon(prefixe);
  if(!morceau||(!/^[\p{L}_]/u.test(prefixe)&&!prefixe.includes("!")))return vide;
  const voir:PropositionFormule[]=[];
  const add=(type:PropositionFormule["type"],label:string,texte=label)=>{
    if(canon(label).startsWith(morceau)&&!voir.some(v=>type==="projet"?v.texte===texte:canon(v.texte)===canon(texte)))voir.push({type,libelle:label,texte});
  };
  const [avant,videApres]=prefixe.split("!");
  if(videApres!==undefined){
    if(canon(avant??"")==="projet")for(const n of contexte.projet)add("projet",`Projet!${n}`);
    else if(canon(avant??"")==="parent")for(const n of contexte.parametres)add("parametre",`Parent!${n}`);
    else for(const o of contexte.objets)if(canon(o)===canon(avant??""))for(const a of ATTRIBUTS_DYNAMIQUES)add("attribut",`${o}!${a}`);
  }else{
    for(const n of contexte.parametres)add("parametre",n);
    for(const o of contexte.objets)add("objet",o+"!");
    if(contexte.projet.length)add("projet","Projet!");
    for(const f of FONCTIONS_DYNAMIQUES)add("fonction",f,/^\s*\(/.test(source.slice(fin))?f:f+"(");
  }
  const brut=source.slice(debut,fin), entier=canon(brut);
  const inutile=(p:PropositionFormule)=>p.type==="projet"&&p.texte.includes("!")
    ?p.texte.split("!")[1]===brut.split("!")[1] : canon(p.texte)===entier;
  return {debut,fin,propositions:voir.filter(p=>!inutile(p)).slice(0,24)};
}

export function insererPropositionFormule(source:string,completion:CompletionDynamique,p:PropositionFormule){
  return {texte:source.slice(0,completion.debut)+p.texte+source.slice(completion.fin),position:completion.debut+p.texte.length};
}

export interface CibleRegleFormule {
  readonly objet:string;
  readonly attribut:string;
  readonly formule:string;
}
export interface EntreeGrapheDynamique {
  readonly parametres:readonly {readonly nom:string;readonly valeur:string}[];
  readonly regles:readonly CibleRegleFormule[];
  readonly objets:readonly {readonly id:string;readonly nom:string}[];
  readonly projet:readonly string[];
}
export interface NoeudFormule {
  readonly id:string;readonly etiquette:string;
  readonly type:"parametre"|"projet"|"regle"|"attribut"|"contexte";
  readonly manquant:boolean;
}
export interface GrapheFormulesDynamiques {
  readonly noeuds:readonly NoeudFormule[];
  readonly liens:readonly {readonly depuis:string;readonly vers:string}[];
  readonly cycles:readonly (readonly string[])[];
  readonly diagnostics:readonly {readonly cible:string;readonly cle:CleErreurDynamique;readonly args:Readonly<Record<string,string>>}[];
}
const cle=(...v:string[])=>JSON.stringify(v.map(canon));

export function grapheFormulesDynamiques(entree:EntreeGrapheDynamique):GrapheFormulesDynamiques {
  const noeuds=new Map<string,NoeudFormule>();
  const liens=new Map<string,{depuis:string;vers:string}>();
  const diagnostics:{cible:string;cle:CleErreurDynamique;args:Readonly<Record<string,string>>}[]=[];
  const poses=(id:string,etiquette:string,type:NoeudFormule["type"],manquant=false)=>{
    if(!noeuds.has(id))noeuds.set(id,{id,etiquette,type,manquant});
    return id;
  };
  const parNom=new Map(entree.parametres.map(p=>[canon(p.nom),p.nom]));
  const projets=new Set(entree.projet);
  const objetsIds=new Map(entree.objets.map(o=>[o.id,o.nom]));
  const objetsNom=new Map<string,string[]>();
  for(const o of entree.objets){
    const k=canon(o.nom);
    objetsNom.set(k,[...(objetsNom.get(k)??[]),o.id]);
  }
  const pId=(nom:string)=>cle("parametre",nom);
  const rId=(objet:string,attribut:string)=>cle("attribut",objet,attribut);
  for(const p of entree.parametres)poses(pId(p.nom),p.nom,"parametre");
  for(const r of entree.regles)poses(rId(r.objet,r.attribut),`${objetsIds.get(r.objet)??r.objet}!${r.attribut}`,"regle",!objetsIds.has(r.objet));
  const resolver=(ref:LienFormuleDynamique,contexte:"regle"|"parametre"):string=>{
    if(ref.type==="parametre"){
      const n=parNom.get(canon(ref.nom));
      if(n)return pId(n);
      if(["nom","balise"].includes(canon(ref.nom))||(contexte==="regle"&&canon(ref.nom)==="copy"))
        return poses(cle("contexte",ref.nom),ref.nom,"contexte");
      return poses(pId(ref.nom),ref.nom,"parametre",true);
    }
    if(ref.type==="projet"){
      // À l'inverse des paramètres du composant, Projet! respecte exactement la casse du nom.
      return poses(JSON.stringify(["projet",ref.nom]),`Projet!${ref.nom}`,"projet",!projets.has(ref.nom));
    }
    if(ref.type!=="attribut")return "";
    const trouves=objetsNom.get(canon(ref.objet))??[];
    const id=trouves.length===1?trouves[0]:undefined;
    const valide=ATTRIBUTS_DYNAMIQUES.some(a=>canon(a)===canon(ref.attribut));
    return poses(id?rId(id,ref.attribut):cle("absent",ref.objet,ref.attribut),`${ref.objet}!${ref.attribut}`,"attribut",!id||!valide);
  };
  const attacher=(vers:string,source:string,contexte:"regle"|"parametre")=>{
    try{
      for(const ref of liensFormuleDynamique(source)){
        const depuis=resolver(ref,contexte);
        if(depuis)liens.set(JSON.stringify([depuis,vers]),{depuis,vers});
      }
    }catch(e){
      if(e instanceof ErreurFormule)diagnostics.push({cible:vers,cle:e.cle,args:e.args});
      else throw e;
    }
  };
  for(const p of entree.parametres)attacher(pId(p.nom),p.valeur,"parametre");
  for(const r of entree.regles)attacher(rId(r.objet,r.attribut),r.formule,"regle");
  const sorties=new Map<string,string[]>();
  for(const {depuis,vers} of liens.values()){
    const l=sorties.get(depuis)??[];
    l.push(vers);sorties.set(depuis,l);
  }
  // Composantes fortement connexes ; un nœud isolé n’est une boucle que s’il se référence lui-même.
  const rangs=new Map<string,number>(), racines=new Map<string,number>();
  const dans=new Set<string>(), pile:string[]=[], cycles:string[][]=[];
  const visiter=(id:string)=>{
    const rang=rangs.size;
    rangs.set(id,rang);racines.set(id,rang);dans.add(id);pile.push(id);
    for(const voisin of sorties.get(id)??[]){
      if(!rangs.has(voisin)){
        visiter(voisin);racines.set(id,Math.min(racines.get(id)!,racines.get(voisin)!));
      }else if(dans.has(voisin))racines.set(id,Math.min(racines.get(id)!,rangs.get(voisin)!));
    }
    if(racines.get(id)!==rang)return;
    const groupe:string[]=[];
    for(let x=pile.pop();x!==undefined;x=pile.pop()){
      groupe.push(x);dans.delete(x);if(x===id)break;
    }
    if(groupe.length>1||(sorties.get(id)??[]).includes(id))cycles.push(groupe.reverse());
  };
  for(const id of noeuds.keys())if(!rangs.has(id))visiter(id);
  return {noeuds:[...noeuds.values()],liens:[...liens.values()],cycles,diagnostics};
}


export type EditeurFormuleDynamique = {readonly type:"parametre"|"regle";readonly index:number};
/** Diagnostic à la frappe : utilise le vrai moteur en lecture seule, sans enregistrer le modèle de travail. */
export function diagnostiquerFormuleDynamique(m:Modele,id:Id,champ:EditeurFormuleDynamique,source:string):ErreurDynamique|null {
  const d=m.definitions[id],dyn=d?.dynamique;
  if(!d||!dyn||source.length>500)return null;
  if(champ.type==="parametre"){
    const p=dyn.parametres[champ.index];if(!p)return null;
    const tmp={...dyn,parametres:dyn.parametres.map((x,i)=>i===champ.index?{...x,valeur:source}:x)};
    return evaluerParametres(tmp,contexteFormule(m,id)).erreurs.find(e=>e.ou===p.nom)??null;
  }
  const r=dyn.regles[champ.index];if(!r)return null;
  const tmp={...dyn,regles:dyn.regles.map((x,i)=>i===champ.index?{...x,formule:source}:x)};
  const o=d.contenu.occurrences[r.objet], enfant=o&&m.definitions[o.definition], nom=o?.nom??(enfant?nomDynamique(enfant):o?.id??r.objet);
  const sortie=definirDynamique(m,id,tmp);
  return sortie.erreurs.find(e=>e.ou===`${nom}.${r.attribut}`)??null;
}
