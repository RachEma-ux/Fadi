import type { Modele } from "./geometrie-libre.js";
import { changerDonneesExtension, lireDonneesExtension, lireValeurDonnee, estCleDonnee } from "./donnees-extensions.js";
import { empreintePlanche } from "./delta.js";
import { rubriqueBim } from "./ifc-structure.js";
import { collisionsEntreObjets, type FacePlacee } from "./intersections-extensions.js";
import { scene } from "./outils/selection.js";
import { MAX_PROFONDEUR_MONDE, profondeurObjets } from "./services-extensions.js";
import { controlerRecolement, sommetsDuDessin, triangleAvecAire, trianglesAuProjet, type Reference } from "./references.js";
import { locauxTries, mesurerLocal } from "./locaux.js";
import { reservesDe } from "./reserves.js";
import { modeleCompte } from "./variantes-vue.js";

/** La pièce décrit un contrôle, jamais un accord. Le seuil n'est applicable qu'avec sa source. */
export function pieceVisaC5(m:Modele, reference:Reference, positions:ArrayLike<number>, valeur:number|null, source:string) {
  if (m.annotations?.references?.[reference.id]!==reference || reference.nuage ||
      !positions.length || positions.length%9!==0) return null;
  const places=trianglesAuProjet(reference,positions);
  if (!places.every(Number.isFinite)) return null;
  let fin=0;
  for(let i=0;i<places.length;i+=9){
    if(!triangleAvecAire(positions,i)||!triangleAvecAire(places,i))continue;
    if(fin!==i)places.copyWithin(fin,i,i+9);
    fin+=9;
  }
  if(!fin)return null;
  const triangles=places.subarray(0,fin);
  const points=sommetsDuDessin(m);
  const tolerance=valeur!==null && Number.isFinite(valeur) && valeur>=0 && source.trim() ? valeur : null;
  const distances:{point:number;local:readonly number[];distance:number;depassement:boolean|null}[]=[];
  const r=controlerRecolement(points,triangles,tolerance,(point,distance)=>{
    distances.push({point,local:points[point]!,distance,depassement:tolerance===null?null:distance>tolerance});
  });
  if (r.max===null || !Number.isFinite(r.max)) return null;
  const {id,nom,version,fichier,placement,echelle,axe,chargeLe}=reference;
  return {revision:empreintePlanche(m),repere:"local" as const,unite:"m" as const,
    partenaire:{id,nom,version,empreinte:fichier.empreinte,placement,echelle,axe:axe??"z",chargeLe},
    tolerance,source:source.trim()||null,max:r.max,moyen:r.moyen,horsTolerance:r.horsTolerance,distances};
}

const projet={genre:"projet"} as const;
const coordination="planche-c5-coordination";
const visites="planche-c5-visites";
function donnees(m:Modele,cle:string) {
  const r=lireDonneesExtension(m,cle,projet);
  return r.ok?r.valeur:{};
}
function inscrire(m:Modele,espace:string,cle:string,objet:unknown):Modele|null {
  const valeur=lireValeurDonnee(objet);
  if (!valeur || !estCleDonnee(cle)) return null;
  const r=changerDonneesExtension(m,espace,projet,{cle,valeur});
  return r.ok ? r.valeur?.modele??m:null;
}
export interface ConflitC5 {a:string|null;b:string|null;longueur:number}
export interface SeanceC5 {
  id:string;date:string;revision:string;familles:string[];tronque:boolean;conflits:ConflitC5[];
}
const texte=(x:unknown):x is string=>typeof x==="string" && !!x.trim();
const guid=(x:unknown):x is string=>typeof x==="string" && /^[0-9A-Za-z_$]{22}$/.test(x);
function valide(c:ConflitC5) {
  return !!c && (c.a===null||guid(c.a)) && (c.b===null||guid(c.b)) && Number.isFinite(c.longueur) && c.longueur>=0;
}

/** Même sélection de faces et même moteur que geometrie.intersection (D4-F22-005).
 * Une occurrence sans GlobalId univoque ne participe pas au rapprochement. */
export function releverSeanceC5(m:Modele,a:string,b:string,date:string,id:string):SeanceC5|null {
  if (!a || !texte(date) || !estCleDonnee(id) || profondeurObjets(m)>MAX_PROFONDEUR_MONDE) return null;
  const familles=[...new Set([a,b].filter(Boolean))].sort();
  if (familles.some(f=>!m.annotations?.balises[f])) return null;
  const objets=Object.values(m.racine.occurrences);
  const ids=new Map<string,string>();
  const vus=new Set<string>(),doubles=new Set<string>();
  for (const o of objets) {
    const g=rubriqueBim(m,o.id)?.globalId;
    if (!guid(g)) continue;
    if (vus.has(g)) doubles.add(g);
    vus.add(g);
    ids.set(o.id,g);
  }
  function identite(objet:string) {
    const g=ids.get(objet);
    return g && !doubles.has(g)?g:null;
  }
  const faces:FacePlacee[]=scene(m).filter((e):e is Extract<typeof e,{genre:"face"}>=>e.genre==="face")
    .map(({id,chemin,exterieur,trous,normale})=>({id,chemin,exterieur,trous,normale}));
  const groupe=(balise:string)=>(face:FacePlacee)=>{
    const racine=face.chemin[0];
    return racine && m.racine.occurrences[racine]?.balise===balise?racine:null;
  };
  if (familles.some(f=>!faces.some(groupe(f)))) return null;
  const r=collisionsEntreObjets(faces,groupe(a),b && b!==a?groupe(b):undefined);
  return {id,date,familles,revision:empreintePlanche(m),tronque:r.tronque,
    conflits:r.collisions.map(c=>({a:identite(c.a),b:identite(c.b),longueur:c.longueur}))};
}

function paire(c:ConflitC5) {
  return c.a && c.b && c.a!==c.b ? [c.a,c.b].sort().join("|"):null;
}
export function comparerSeancesC5(avant:SeanceC5,apres:SeanceC5) {
  const comparable=!avant.tronque && !apres.tronque && avant.id!==apres.id &&
    JSON.stringify([...avant.familles].sort())===JSON.stringify([...apres.familles].sort());
  const index=(s:SeanceC5)=>{
    const groupes=new Map<string,ConflitC5[]>();
    for (const c of s.conflits) {
      const k=paire(c);
      if (k) groupes.set(k,[...groupes.get(k)??[],c]);
    }
    return groupes;
  };
  const a=index(avant),b=index(apres);
  const incertain=(k:string|null)=>!comparable || !k || (a.get(k)?.length??0)>1 || (b.get(k)?.length??0)>1;
  const lignes:{etat:"retrouve"|"nouveau"|"non-retrouve"|"a-verifier";avant:ConflitC5|null;apres:ConflitC5|null}[]=[];
  for (const c of apres.conflits) {
    const k=paire(c);
    const ancien=k && !incertain(k)?a.get(k)?.[0]??null:null;
    lignes.push({etat:incertain(k)?"a-verifier":ancien?"retrouve":"nouveau",avant:ancien,apres:c});
  }
  for (const c of avant.conflits) {
    const k=paire(c);
    if (k && !incertain(k) && b.has(k)) continue;
    lignes.push({etat:incertain(k)?"a-verifier":"non-retrouve",avant:c,apres:null});
  }
  return {comparable,lignes};
}

// Lots de lignes sous la limite du magasin d'extensions. En cas d'échec,
// aucune des étapes intermédiaires n'est transmise à la Planche.
export function conserverSeanceC5(m:Modele,seance:SeanceC5) {
  const {conflits,...meta}=seance;
  const cle="s-"+meta.id;
  if (Object.hasOwn(donnees(m,coordination),cle)) return null;
  let suivant:Modele|null=m;
  let lots=0;
  for (let i=0;i<conflits.length;i+=32) {
    suivant=inscrire(suivant,coordination,"p-"+meta.id+"-"+lots++,conflits.slice(i,i+32));
    if (!suivant) return null;
  }
  return inscrire(suivant,coordination,cle,{...meta,lots});
}

export function seancesC5(m:Modele) {
  const d=donnees(m,coordination);
  const liste:(SeanceC5 & {decision:string|null})[]=[];
  for (const [cle,v] of Object.entries(d)) {
    if (!cle.startsWith("s-") || !v || typeof v!=="object") continue;
    const {id,date,revision,familles,tronque,lots}=v as SeanceC5 & {lots:number};
    if (!texte(id) || cle!=="s-"+id || !texte(date) || !texte(revision) || typeof tronque!=="boolean" ||
        !Array.isArray(familles) || !familles.length || !familles.every(texte) ||
        !Number.isSafeInteger(lots) || lots<0 || lots>Object.keys(d).length) continue;
    const blocs=Array.from({length:lots},(_,i)=>d["p-"+id+"-"+i]);
    if (!blocs.every(x=>Array.isArray(x) && x.length && x.every(valide))) continue;
    const decision=d["d-"+id];
    liste.push({id,date,revision,familles,tronque,conflits:blocs.flat() as ConflitC5[],decision:texte(decision)?decision:null});
  }
  return liste.sort((a,b)=>a.date.localeCompare(b.date));
}
export function deciderSeanceC5(m:Modele,id:string,decision:string) {
  return texte(decision) && seancesC5(m).some(s=>s.id===id)?inscrire(m,coordination,"d-"+id,decision.trim()):null;
}

export function confirmerLocalC5(m:Modele,reserve:string,local:string) {
  if (!reservesDe(m).some(r=>r.id===reserve) || !locauxTries(m).some(l=>l.id===local)) return null;
  return inscrire(m,visites,"r-"+reserve,local);
}
export function observerLocalC5(m:Modele,local:string,observation:string) {
  return texte(observation) && locauxTries(m).some(l=>l.id===local)?inscrire(m,visites,"l-"+local,observation.trim()):null;
}
/** Grille de visite de la base et de la variante active ; une réserve d'un local d'une autre variante est dite à part. */
export function grilleVisiteC5(m:Modele) {
  const d=donnees(m,visites);
  const parId=new Set(locauxTries(m).map(l=>l.id));
  const vu=modeleCompte(m);
  const locaux=locauxTries(vu);
  const vus=new Set(locaux.map(l=>l.id));
  const reserves=reservesDe(m).map(r=>{
    const local=d["r-"+r.id];
    return {id:r.id,numero:r.numero,description:r.description||null,lot:r.lot||null,entreprise:r.entreprise||null,
      echeance:r.echeance||null,statut:r.statut,levee:r.levee,local:texte(local) && parId.has(local)?local:null};
  });
  return {locaux:locaux.map(l=>{
    const observation=d["l-"+l.id];
    return {id:l.id,nom:l.nom,numero:l.numero,niveau:mesurerLocal(vu,l).niveau?.nom??null,
      observation:texte(observation)?observation:null,reserves:reserves.filter(r=>r.local===l.id)};
  }),sansLocal:reserves.filter(r=>!r.local),autreVariante:reserves.filter(r=>r.local && !vus.has(r.local))};
}
