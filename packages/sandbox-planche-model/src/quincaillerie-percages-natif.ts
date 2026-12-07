/** F08.7 : perce la matière par le mécanisme cercle + Pousser/Tirer existant, sans recréer le moteur. */
import { ajouterPolygone, appliquer, contexte, definirDonneesDefinition, IDENTITE, pousserTirer, type Id, type Modele } from "./geometrie-libre.js";
import { panneauDeOccurrence } from "./panneaux-bois.js";
import { cerclePercageSVG, verifierPercages, type GabaritPercagesBois, type MontageBois, type PercageBois, type TrameBois, type ValidationPercages } from "./quincaillerie-percages-bois.js";
import { dot, normalize, sub, v3 } from "./vecteur.js";

const EPS=1e-7;
export type ResultatPercagesNatifs = {readonly ok:true;readonly modele:Modele;readonly montage:MontageBois}
  | {readonly ok:false;readonly motif:Extract<ValidationPercages,{ok:false}>["motif"]|"selection"|"geometrie"|"montage";readonly index?:number};

function dejaSauves(x:unknown):readonly MontageBois[]|null {
  if(x===undefined)return [];
  if(!Array.isArray(x)||x.length>500)return null;
  for(const a of x){
    if(a===null||typeof a!=="object"||typeof a.id!=="string"||!Array.isArray(a.percages)||
      a.percages.some((p:PercageBois)=>!p||![p.x,p.y,p.diametre,p.profondeur].every(Number.isFinite))) return null;
  }
  return x as readonly MontageBois[];
}

export function percerPanneauBois(m:Modele,id:Id,g:GabaritPercagesBois,trame:TrameBois|null,dans?:Id):ResultatPercagesNatifs{
  const o=contexte(m,dans).occurrences[id];
  const p=panneauDeOccurrence(m,id);
  if(!o || o.verrouille || !p)return {ok:false,motif:"selection"};
  const definition=m.definitions[p.definition]!;
  const montages=dejaSauves(definition.donnees?.["bois-percages"]?.montages);
  if(!montages)return {ok:false,motif:"montage"};
  const validation=verifierPercages(p.panneau,g,trame,montages.flatMap(x=>x.percages));
  if(!validation.ok)return validation;
  const M=p.panneau.repere??IDENTITE;
  const top=p.panneau.epaisseur, poser=(x:number,y:number,z:number)=>appliquer(M,v3(x,y,z));
  const normale=normalize(sub(poser(0,0,1),poser(0,0,0)));
  let modele=m;
  for(const [index,x] of validation.percages.entries()){
    const centre=poser(x.x,x.y,top), rayon=x.diametre/2;
    try {
      const r=ajouterPolygone(modele,centre,normale,rayon,48,{dans:id,genre:"cercle"});
      const c=contexte(r.modele,id), anciens=contexte(modele,id).faces;
      const candidats=Object.values(c.faces).filter(f=>!anciens[f.id]&&f.exterieur.length===48&&f.exterieur.every(s=>{
        const q=c.sommets[s]?.position;
        if(!q)return false;
        const d=sub(q,centre);
        return Math.abs(dot(d,normale))<=EPS&&Math.abs(Math.hypot(d.x,d.y,d.z)-rayon)<=EPS;
      }));
      if(candidats.length!==1)return {ok:false,motif:"geometrie",index};
      const f=candidats[0]!;
      const sens=dot(f.normale,normale)>=0?-1:1;
      modele=pousserTirer(r.modele,f.id,sens*Math.min(top,x.profondeur),{dans:id}).modele;
    } catch { return {ok:false,motif:"geometrie",index}; }
  }
  const montage:MontageBois={id:`${p.definition}/${montages.length}`,panneau:id,ref:g.ref,genre:g.genre,percages:validation.percages};
  modele=definirDonneesDefinition(modele,p.definition,{
    ...(modele.definitions[p.definition]?.donnees??{}),"bois-percages":{format:"bois-percages/1",montages:[...montages,montage]},
  }).modele;
  return {ok:true,modele,montage};
}

/** Les occurrences liées sont des pièces physiques distinctes : la clé de commande inclut le chemin. */
export function montagesBoisDuModele(m:Modele,selection:readonly Id[]=[]):readonly MontageBois[]{
  const out:MontageBois[]=[];
  const choisis=new Set(selection);
  const parcourir=(c:ReturnType<typeof contexte>, chemin:readonly Id[], inclus:boolean)=>{
    if(chemin.length>48)return;
    for(const o of Object.values(c.occurrences)){
      const d=m.definitions[o.definition];
      if(!d)continue;
      const h=[...chemin,o.id],retenu=inclus||choisis.has(o.id);
      if(retenu){
        const a=dejaSauves(d.donnees?.["bois-percages"]?.montages);
        for(const x of a??[])out.push({...x,id:`${h.join("/")}/${x.id}`,panneau:h.join("/")});
      }
      parcourir(d.contenu,h,retenu);
    }
  };
  parcourir(m.racine,[],!selection.length);
  return out;
}

/** Uniquement le panneau choisi, en mm papier 1:1 ; les trous conservent leur rayon analytique. */
export function svgPercagesPanneau(m:Modele,id:Id):string|null{
  const p=panneauDeOccurrence(m,id);
  if(!p)return null;
  const montages=dejaSauves(m.definitions[p.definition]?.donnees?.["bois-percages"]?.montages);
  if(!montages?.length)return null;
  const width=p.panneau.longueur*1000,height=p.panneau.largeur*1000;
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return null;
  const cercles=montages.flatMap(g=>g.percages.map(x=>cerclePercageSVG(x,1000,height)));
  if(cercles.some(x=>x===null))return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}"><g stroke="black" stroke-width="0.2"><rect x="0" y="0" width="${width}" height="${height}" fill="none"/>${cercles.join("")}</g></svg>`;
}
