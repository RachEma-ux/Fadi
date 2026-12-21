import { poserSchemaParametrique, preparerSchemaParametrique, type Modele } from "@parcours/sandbox-planche-model";
import { lancerScript, type IssueScript, type WorkerScript } from "./scripts-execution";

export type IssueSchema = { readonly ok:true; readonly modele:Modele } | {
  readonly ok:false; readonly raison:"forme"|"reference"|"cycle"|"type"|"limite"|"unite"|"panne"|"delai"|"arrete"|"execution"|"perime"|"pose";
  readonly controle?:IssueScript;
};
/** Point d'entrée volontairement sans interface : l'appelant applique le modèle retourné en un pas natif. */
export function lancerSchemaParametrique(modele:Modele,brut:unknown,o:{
  readonly courant:()=>Modele;
  readonly selection?:readonly string[];
  readonly creer?:()=>WorkerScript;
}):{readonly issue:Promise<IssueSchema>;readonly arreter:()=>void}{
  const p=preparerSchemaParametrique(modele,brut);
  if(!p.ok)return {issue:Promise.resolve({ok:false,raison:p.raison}),arreter:()=>{}};
  const lancement=lancerScript({modele:p.scratch,code:p.code,selection:[],...(p.schema.version===2?{lectureSchema:{modele,selection:o.selection??[],nomGroupe:p.schema.nom}}:{})},o.creer?{creer:o.creer}:{});
  const issue=lancement.issue.then((r):IssueSchema=>{
    if(r.genre!=="fini")return {ok:false,raison:r.genre,controle:r};
    if(r.erreur||!r.modele)return {ok:false,raison:"execution",controle:r};
    if(o.courant()!==modele)return {ok:false,raison:"perime"};
    const resultat=poserSchemaParametrique(modele,p.schema,r.modele);
    return resultat?{ok:true,modele:resultat}:{ok:false,raison:"pose"};
  });
  return {issue,arreter:lancement.arreter};
}
