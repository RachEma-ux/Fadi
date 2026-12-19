import {
  IDENTITE, appliquer, composer, contexte, creerGroupeDepuisFaces, definirDonneesDefinition, matriceChemin,
  type Definition, type DonneesExtensions, type Id, type Matrice4, type Modele, type ResultatGroupe,
} from "./geometrie-libre.js";
import { cross, dot, sub, type Vec3, v3 } from "./vecteur.js";
import { triangulerFace } from "./maillage.js";
import { calculerPatron, type CalculPatron, type FacePatron } from "./deplier-patron.js";
import { ECART_GABARIT_DEFAUT, ID_FABRICATION } from "./fabrication.js";

const TOL = 1e-7;
const planchePatron = (p: Readonly<{x:number;y:number}>, x:number, y:number, z:number) => v3(x+p.x,y+p.y,z);
const proche=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<=TOL;
export interface CibleDepliage {
  readonly nom: string;
  readonly faces: readonly FacePatron[];
  readonly originePatron: Vec3;
}
export type MotifDepliage = "objet"|"sans-face"|"imbrique"|"geometrie"|Extract<CalculPatron,{ok:false}>["raison"];
type Refus = { readonly ok:false; readonly raison:MotifDepliage };
const refuser = (raison:MotifDepliage):Refus => ({ok:false,raison});

/** Inventorie les faces de l'occurrence choisie dans ses dimensions réelles, sans écrire le modèle. */
export function cibleDepliage(m:Modele, selection:readonly Id[], chemin:readonly Id[]=[]):{readonly ok:true; readonly cible:CibleDepliage}|Refus {
  if(selection.length!==1)return refuser("objet");
  const parent=chemin.at(-1), c=contexte(m,parent), o=c.occurrences[selection[0]!];
  if(!o||o.masquee)return refuser("objet");
  const d=m.definitions[o.definition];
  if(!d)return refuser("objet");
  const parentMonde=chemin.length?matriceChemin(m,chemin):IDENTITE;
  if(!parentMonde)return refuser("geometrie");
  const M=composer(parentMonde,o.transformation);
  if(!M.every(Number.isFinite))return refuser("geometrie");
  const faces:FacePatron[]=[];
  let maxX=-Infinity,minY=Infinity,minZ=Infinity;
  const lireFaces=(definition:Definition, matrice:Matrice4, cheminLocal:string, parents:ReadonlySet<Id>):MotifDepliage|null=>{
    if(parents.size>=32||parents.has(definition.id))return "imbrique";
    if(!matrice.every(Number.isFinite))return "geometrie";
    const suivants=new Set(parents).add(definition.id);
    const idLocal=(id:Id):Id=>cheminLocal?`${cheminLocal}/${id}`:id;
    for(const f of Object.values(definition.contenu.faces)) {
      if(faces.length>=500)return "plafond";
      const boucles:FacePatron["boucles"][number][]=[];
      for(const ids of [f.exterieur,...f.trous]){
        const b=[];
        for(const id of ids){
          const s=definition.contenu.sommets[id];
          if(!s)return "geometrie";
          const point=appliquer(matrice,s.position);
          if(![point.x,point.y,point.z].every(Number.isFinite))return "geometrie";
          maxX=Math.max(maxX,point.x);minY=Math.min(minY,point.y);minZ=Math.min(minZ,point.z);
          b.push({id:idLocal(id),point});
        }
        boucles.push(b);
      }
      faces.push({id:idLocal(f.id),boucles});
    }
    for(const enfant of Object.values(definition.contenu.occurrences)){
      if(enfant.masquee)continue;
      const d=m.definitions[enfant.definition];
      if(!d)return "geometrie";
      // Les occurrences restent des pièces topologiquement distinctes, même si leurs sommets se rencontrent.
      const erreur=lireFaces(d,composer(matrice,enfant.transformation),idLocal(enfant.id),suivants);
      if(erreur)return erreur;
    }
    return null;
  };
  const erreur=lireFaces(d,M,"",new Set());
  if(erreur)return refuser(erreur);
  if(!faces.length)return refuser("sans-face");
  if(![maxX,minY,minZ].every(Number.isFinite))return refuser("geometrie");
  return {ok:true,cible:{nom:d.nom,faces,originePatron:v3(maxX,minY,minZ)}};
}
export interface ApercuDepliage {
  readonly decoupe:readonly (readonly Vec3[])[];
  readonly plis:readonly (readonly [Vec3,Vec3])[];
  readonly ilots:number;
  readonly faces:readonly (readonly (readonly Vec3[])[])[];
}

export function apercuDepliage(c:CibleDepliage, depart:Id, ecart=ECART_GABARIT_DEFAUT):{ readonly ok:true; readonly apercu:ApercuDepliage }|Refus {
  const r=calculerPatron(c.faces,depart,ecart);
  if(!r.ok)return r;
  const {x,y,z}=c.originePatron, convertir=(p:Readonly<{x:number;y:number}>)=>planchePatron(p,x+Math.max(.1,ecart),y,z);
  const faces=r.ilots.flatMap(i=>i.faces.map(f=>f.boucles.map(b=>b.map(convertir))));
  const plis=r.ilots.flatMap(i=>i.plis.map(({a,b}):readonly [Vec3,Vec3]=>[convertir(a),convertir(b)]));
  const decoupe=faces.flatMap(f=>f.flatMap(b=>b.flatMap((p,j)=>{
    const q=b[(j+1)%b.length]!;
    if(plis.some(([a,c])=>(proche(p,a)&&proche(q,c))||(proche(p,c)&&proche(q,a))))return [];
    return [[p,q]];
  })));
  return {ok:true,apercu:{faces,plis,decoupe,ilots:r.ilots.length}};
}
/** Posé à côté de l'objet en une transaction d'historique, dans un groupe natif modifiable. */
export function poserPatronDepliage(m:Modele,apercu:ApercuDepliage,nom:string):ResultatGroupe|null {
  const g=creerGroupeDepuisFaces(m,apercu.faces,{nom,tolerance:TOL});
  const d=g.modele.definitions[g.definition];
  if(!d||Object.keys(d.contenu.faces).length!==apercu.faces.length)return null;
  const c=d.contenu, attendus=apercu.plis;
  const plis=Object.values(c.aretes).filter(a=>{
    const p=c.sommets[a.a]!.position,q=c.sommets[a.b]!.position;
    return attendus.some(([r,s])=>(proche(p,r)&&proche(q,s))||(proche(p,s)&&proche(q,r)));
  }).map(a=>a.id);
  if(plis.length!==attendus.length)return null;
  const donnees:DonneesExtensions={...(d.donnees??{}),[ID_FABRICATION]:{gabarit:true,patron:true,classes:{},plis}};
  const r=definirDonneesDefinition(g.modele,g.definition,donnees);
  return {...g,modele:r.modele};
}


/** Désignation par rayon de la face réellement touchée, en tenant compte des trous. */
export function faceDepliageVisee(c:CibleDepliage,r:{readonly origine:Vec3;readonly direction:Vec3}):Id|null {
  let meilleur:Id|null=null, proche=Infinity;
  for(const f of c.faces){
    const [ext,...trous]=f.boucles.map(b=>b.map(s=>s.point));
    if(!ext)continue;
    const ids=triangulerFace(ext,trous,undefined,{strict:true}), pts=[ext,...trous].flat();
    for(let i=0;i<ids.length;i+=3){
      const a=pts[ids[i]!]!,e1=sub(pts[ids[i+1]!]!,a),e2=sub(pts[ids[i+2]!]!,a);
      const p=cross(r.direction,e2), det=dot(e1,p);
      if(Math.abs(det)<1e-12)continue;
      const s=sub(r.origine,a), u=dot(s,p)/det;
      if(u<0||u>1)continue;
      const q=cross(s,e1), v=dot(r.direction,q)/det;
      if(v<0||u+v>1)continue;
      const t=dot(e2,q)/det;
      if(t>=0&&t<proche){proche=t;meilleur=f.id;}
    }
  }
  return meilleur;
}
