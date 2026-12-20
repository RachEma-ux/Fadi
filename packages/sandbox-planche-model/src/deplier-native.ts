import {
  IDENTITE, appliquer, composer, contexte, creerGroupeDepuisFaces, definirDonneesDefinition, matriceChemin, modeleVide, remplacerContenuDefinition,
  type Contexte, type Definition, type DonneesExtensions, type Id, type Matrice4, type Modele, type ResultatGroupe,
} from "./geometrie-libre.js";
import { cross, dot, sub, type Vec3, v3 } from "./vecteur.js";
import { triangulerFace } from "./maillage.js";
import { calculerPatron, type CalculPatron, type FacePatron } from "./deplier-patron.js";
import { calculerLanguettes, type ReglageLanguette } from "./deplier-languettes.js";
import { ECART_GABARIT_DEFAUT, ErreurFabrication, ID_FABRICATION, contoursEnMillimetres } from "./fabrication.js";

const TOL = 1e-7;
const planchePatron = (p: Readonly<{x:number;y:number}>, x:number, y:number, z:number) => v3(x+p.x,y+p.y,z);
const proche=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<=TOL;
export interface CibleDepliage {
  readonly nom: string;
  readonly faces: readonly FacePatron[];
  readonly originePatron: Vec3;
}
export type MotifDepliage = "objet"|"sans-face"|"imbrique"|"geometrie"|"languette"|"recouvrement-languette"|"patron-modifie"|Extract<CalculPatron,{ok:false}>["raison"];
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
export interface EtatPatronNatif {
  readonly format: 1;
  readonly source: CibleDepliage;
  readonly depart: Id;
  readonly ecart: number;
  readonly liaisons: readonly string[];
  readonly languettes: readonly ReglageLanguette[];
}
export interface BordDepliage {
  readonly face: Id;
  readonly a: Vec3;
  readonly b: Vec3;
  readonly exterieur: -1 | 1;
}
export interface PaireDepliage {
  readonly cle: string;
  readonly numero: number;
  readonly reunie: boolean;
  readonly bords: readonly [BordDepliage,BordDepliage];
}
export interface ApercuDepliage {
  readonly decoupe:readonly (readonly Vec3[])[];
  readonly plis:readonly (readonly [Vec3,Vec3])[];
  readonly ilots:number;
  readonly etat: EtatPatronNatif;
  readonly paires: readonly PaireDepliage[];
  readonly languettes: readonly (readonly Vec3[])[];
  readonly faces:readonly (readonly (readonly Vec3[])[])[];
}

export function apercuDepliage(c:CibleDepliage, depart:Id, ecart=ECART_GABARIT_DEFAUT,
  edition?: Pick<EtatPatronNatif,"liaisons"|"languettes">):{ readonly ok:true; readonly apercu:ApercuDepliage }|Refus {
  const r=calculerPatron(c.faces,depart,ecart,edition?new Set(edition.liaisons):undefined);
  if(!r.ok)return r;
  const l=calculerLanguettes(r,edition?.languettes??[]);
  if(!l.ok)return refuser(l.raison);
  const {x,y,z}=c.originePatron, convertir=(p:Readonly<{x:number;y:number}>)=>planchePatron(p,x+Math.max(.1,ecart),y,z);
  const faces=r.ilots.flatMap(i=>i.faces.map(f=>f.boucles.map(b=>b.map(convertir))));
  const languettes=l.languettes.map(x=>x.contour.map(convertir));
  const plis=[
    ...r.ilots.flatMap(i=>i.plis.map(({a,b}):readonly [Vec3,Vec3]=>[convertir(a),convertir(b)])),
    ...l.languettes.map(v=>[convertir(v.base[0]),convertir(v.base[1])] as const),
  ];
  const paires=r.paires.map(({bords,...p}):PaireDepliage=>{
    const bord=(b:typeof bords[number]):BordDepliage=>({...b,a:convertir(b.a),b:convertir(b.b)});
    return {...p,bords:[bord(bords[0]),bord(bords[1])]};
  });
  const toutes=[...faces,...languettes.map(x=>[x])];
  const decoupe=toutes.flatMap(f=>f.flatMap(b=>b.flatMap((p,j)=>{
    const q=b[(j+1)%b.length]!;
    if(plis.some(([a,c])=>(proche(p,a)&&proche(q,c))||(proche(p,c)&&proche(q,a))))return [];
    return [[p,q]];
  })));
  const etat:EtatPatronNatif={format:1,source:c,depart,ecart,liaisons:r.liaisons,languettes:edition?.languettes??[]};
  return {ok:true,apercu:{faces,plis,decoupe,ilots:r.ilots.length,etat,paires,languettes}};
}
export type ActionPatron =
  | {readonly type:"reunir"|"separer"; readonly paire:string}
  | {readonly type:"languette";readonly paire:string;readonly reglage:Omit<ReglageLanguette,"paire">|null};

/** Opération pure : le patron antérieur est intact si le recalcul échoue. */
export function editerApercuPatron(avant:ApercuDepliage, action:ActionPatron):ReturnType<typeof apercuDepliage> {
  const e=avant.etat, paire=avant.paires.find(p=>p.cle===action.paire);
  if(!paire)return refuser("liaison");
  const liaisons=new Set(e.liaisons);
  let languettes=e.languettes;
  if(action.type==="reunir"){
    liaisons.add(paire.cle);languettes=languettes.filter(x=>x.paire!==paire.cle);
  }else if(action.type==="separer")liaisons.delete(paire.cle);
  else if(action.type==="languette"){
    if(paire.reunie)return refuser("languette");
    languettes=languettes.filter(x=>x.paire!==paire.cle);
    if(action.reglage)languettes=[...languettes,{paire:paire.cle,...action.reglage}];
  }
  return apercuDepliage(e.source,e.depart,e.ecart,{liaisons:[...liaisons],languettes});
}

/** Empreinte locale du contenu, stable après stockage JSONB. Détecte les retouches éditoriales
 * sans conserver une seconde copie des coordonnées ; ce n'est pas une vérification cryptographique. */
function signaturePatron(c:Contexte):string {
  const tries=<T extends {readonly id:string}>(o:Readonly<Record<string,T>>):T[]=>
    Object.values(o).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const s=JSON.stringify([
    tries(c.sommets).map(x=>[x.id,x.position.x,x.position.y,x.position.z]),
    tries(c.aretes).map(x=>[x.id,x.a,x.b]),
    tries(c.faces).map(x=>[x.id,x.exterieur,x.trous,x.materiauRecto,x.materiauVerso]),
    Object.keys(c.occurrences).sort(),Object.keys(c.courbes).sort(),
  ]);
  let a=0x811c9dc5,b=0x9747b28c;
  for(let i=0;i<s.length;i++){
    a=Math.imul(a^s.charCodeAt(i),0x01000193);
    b=Math.imul(b^s.charCodeAt(i),0x5bd1e995);
  }
  return `${(a>>>0).toString(16).padStart(8,"0")}${(b>>>0).toString(16).padStart(8,"0")}`;
}
function sommetInvalide(c:Contexte):boolean {
  return Object.values(c.sommets).some(s=>![s.position.x,s.position.y,s.position.z].every(Number.isFinite));
}

/** Géométrie et métadonnées construites en mémoire ; aucune publication si un pli est introuvable. */
function donneesPatron(m:Modele, definition:Id, apercu:ApercuDepliage) {
  const d=m.definitions[definition];
  if(!d||Object.keys(d.contenu.faces).length!==apercu.faces.length+apercu.languettes.length||sommetInvalide(d.contenu))return null;
  const c=d.contenu;
  const cellule=(p:Vec3)=>[p.x,p.y,p.z].map(x=>Math.round(x/TOL)).join("|");
  const cle=(a:string,b:string)=>a<b?JSON.stringify([a,b]):JSON.stringify([b,a]);
  const aretes=new Map(Object.values(c.aretes).map(e=>[cle(cellule(c.sommets[e.a]!.position),cellule(c.sommets[e.b]!.position)),e]));
  const locate=(a:Vec3,b:Vec3)=>{
    const d=cellule(a), e=aretes.get(cle(d,cellule(b)));
    return e?{id:e.id,debut:cellule(c.sommets[e.a]!.position)===d?e.a:e.b}:null;
  };
  const plis=new Set<Id>();
  for(const [a,b] of apercu.plis){const e=locate(a,b);if(!e)return null;plis.add(e.id);}
  if(plis.size!==apercu.plis.length)return null;
  const reperes=[];
  for(const paire of apercu.paires){
    if(paire.reunie)continue;
    for(const b of paire.bords){
      const e=locate(b.a,b.b);
      if(!e)return null;
      reperes.push({arete:e.id,debut:e.debut,exterieur:b.exterieur,numero:paire.numero});
    }
  }
  const donnees:DonneesExtensions={...(d.donnees??{}),
    [ID_FABRICATION]:{gabarit:true,patron:true,classes:{},plis:[...plis],reperes,empreinteNative:signaturePatron(c),edition:apercu.etat}};
  return definirDonneesDefinition(m,definition,donnees).modele;
}

/** Posé à côté de l'objet en une transaction d'historique, dans un groupe natif modifiable. */
export function poserPatronDepliage(m:Modele,apercu:ApercuDepliage,nom:string):ResultatGroupe|null {
  const g=creerGroupeDepuisFaces(m,[...apercu.faces,...apercu.languettes.map(x=>[x])],{nom,tolerance:TOL});
  const modele=donneesPatron(g.modele,g.definition,apercu);
  return modele?{...g,modele}:null;
}


const objet=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const fini=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const vecteur=(x:unknown):x is Vec3=>objet(x)&&fini(x["x"])&&fini(x["y"])&&fini(x["z"]);
const idValide=(x:unknown):x is Id=>typeof x==="string"&&x.length>0;

/** Ancien patron : export toujours possible, l’édition paramétrique exige l’état versionné. */
export function lireEtatPatronNatif(m:Modele,definition:Id):EtatPatronNatif|null {
  const d=m.definitions[definition]?.donnees?.[ID_FABRICATION]?.["edition"];
  if(!objet(d)||d["format"]!==1||!idValide(d["depart"])||!fini(d["ecart"])||d["ecart"]<=TOL)return null;
  const c=d["source"], a=d["liaisons"], l=d["languettes"];
  if(!objet(c)||typeof c["nom"]!=="string"||!vecteur(c["originePatron"])||!Array.isArray(c["faces"])||c["faces"].length>500
    ||!Array.isArray(a)||a.length>499||!a.every(idValide)||new Set(a).size!==a.length||!Array.isArray(l)||l.length>6000)return null;
  let sommets=0;
  for(const f of c["faces"]){
    if(!objet(f)||!idValide(f["id"])||!Array.isArray(f["boucles"])||!f["boucles"].length)return null;
    for(const b of f["boucles"]){
      if(!Array.isArray(b)||b.length<3||(sommets+=b.length)>12000||!b.every(s=>objet(s)&&idValide(s["id"])&&vecteur(s["point"])))return null;
    }
  }
  if(!l.every(r=>objet(r)&&idValide(r["paire"])&&idValide(r["face"])
    &&(r["forme"]==="triangle"||r["forme"]==="trapeze")&&fini(r["largeur"])&&r["largeur"]>TOL))return null;
  return d as unknown as EtatPatronNatif;
}

/** Ces retouches seraient perdues lors de la reconstruction. L'empreinte du format 1 reste inchangée. */
function patronModifie(c: Contexte, meta: Readonly<Record<string, unknown>>): boolean {
  return meta["empreinteNative"] !== signaturePatron(c)
    || (objet(meta["classes"]) && Object.keys(meta["classes"]).length > 0)
    || Object.values(c.aretes).some(a => a.masquee || a.adoucie || a.balise !== undefined
      || a.courbe !== undefined || a.mesureeTelemetre !== undefined)
    || Object.values(c.faces).some(f => f.masquee || f.balise !== undefined || f.calage !== undefined);
}

export function relireApercuPatron(m:Modele,definition:Id):ApercuDepliage|null {
  const d = m.definitions[definition];
  const meta = d?.donnees?.[ID_FABRICATION];
  if (!d || !meta || patronModifie(d.contenu, meta)) return null;
  const etat = lireEtatPatronNatif(m, definition);
  return etat ? apercuPatronDepuisEtat(etat) : null;
}

function apercuPatronDepuisEtat(etat: EtatPatronNatif): ApercuDepliage | null {
  const resultat = apercuDepliage(etat.source, etat.depart, etat.ecart, etat);
  return resultat.ok ? resultat.apercu : null;
}

/** Réédite le groupe placé sans déplacer ni toucher la pièce d’origine. Le caller ajoute un unique pas d'historique. */
export function appliquerActionPatronNatif(m:Modele,occurrence:Id,action:ActionPatron):
  {readonly ok:true;readonly modele:Modele}|Refus {
  const o=m.racine.occurrences[occurrence];
  if(!o||o.verrouille||o.masquee)return refuser("objet");
  const d=m.definitions[o.definition];
  const meta=d?.donnees?.[ID_FABRICATION];
  const etat = lireEtatPatronNatif(m, o.definition);
  if (!d || !meta || !etat) return refuser("geometrie");
  const nombre=Object.values(m.racine.occurrences).filter(o0=>o0.definition===o.definition).length+
    Object.values(m.definitions).reduce((n,d0)=>n+Object.values(d0.contenu.occurrences).filter(o0=>o0.definition===o.definition).length,0);
  if (nombre !== 1 || patronModifie(d.contenu, meta)) return refuser("patron-modifie");
  const avant = apercuPatronDepuisEtat(etat);
  if(!avant)return refuser("geometrie");
  const v=editerApercuPatron(avant,action);
  if(!v.ok)return v;
  const a=v.apercu;
  if(JSON.stringify(a.etat)===JSON.stringify(avant.etat))return {ok:true,modele:m};
  const g=creerGroupeDepuisFaces(modeleVide(),[...a.faces,...a.languettes.map(x=>[x])],{tolerance:TOL});
  const contenu=g.modele.definitions[g.definition]?.contenu;
  if(!contenu)return refuser("geometrie");
  const intermediaire=remplacerContenuDefinition(m,occurrence,contenu).modele;
  const modele=donneesPatron(intermediaire,o.definition,a);
  if (!modele) return refuser("geometrie");
  if (action.type === "languette" && action.reglage) {
    try {
      contoursEnMillimetres(modele, o.definition);
    } catch (erreur) {
      if (erreur instanceof ErreurFabrication) return refuser(erreur.motif === "contour" ? "languette" : "geometrie");
      throw erreur;
    }
  }
  return { ok: true, modele };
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
