import { appliquer, composer, contexte, deplacer, instancesEditees, inverserMatrice, matriceChemin, transformer, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import { EPS, cross, dot, len, scale, sub, v3, type Vec3 } from "./vecteur.js";

export type RepereObjet = "modele" | "parent";
export type ReinitialisationObjet = "echelle" | "inclinaison";
type Motif = "masque" | "absent" | "verrouille" | "partage" | "singulier" | "inchange";
export type ResultatTransformationObjet = { ok: true; modele: Modele } | { ok: false; motif: Motif };
const eps = 1e-8;
const col = (m: Matrice4, i: number) => v3(m[i]!, m[4+i]!, m[8+i]!);
const origine = (m: Matrice4) => col(m, 3);
const vecteurs = (a: Vec3, b: Vec3, c: Vec3, p: Vec3): Matrice4 =>
  [a.x,b.x,c.x,p.x,a.y,b.y,c.y,p.y,a.z,b.z,c.z,p.z,0,0,0,1];

function decomposer(m: Matrice4) {
  if (m.length !== 16 || m.some(x => !Number.isFinite(x))) return null;
  const [a,b,c] = [col(m,0),col(m,1),col(m,2)];
  const sx = len(a); if (sx < eps) return null;
  const x = scale(a,1/sx);
  const hxy = dot(x,b); const b0 = sub(b,scale(x,hxy));
  const sy = len(b0); if (sy < eps) return null;
  const y = scale(b0,1/sy);
  const z = cross(x,y);
  const hxz = dot(x,c), hyz = dot(y,c), sz = dot(z,c);
  if (Math.abs(sz) < eps) return null;
  return {x,y,z,sx,sy,sz,hxy,hxz,hyz};
}

// Le déterminant varie avec le volume de l’objet. Tester les directions unitaires
// distingue des axes confondus d’une réduction régulière, sans modifier le noyau.
function directions(t: Matrice4) {
  if (!decomposer(t)) return null;
  const a=col(t,0), b=col(t,1), c=col(t,2);
  const x=1/len(a), y=1/len(b), z=1/len(c);
  const unitaire=vecteurs(scale(a,x),scale(b,y),scale(c,z),origine(t));
  const det=dot(cross(col(unitaire,0),col(unitaire,1)),col(unitaire,2));
  return Number.isFinite(det)&&Math.abs(det)>=EPS ? {unitaire,x,y,z} : null;
}

function inverseObjet(t: Matrice4) {
  const d=directions(t);
  if(!d)return null;
  const direct=inverserMatrice(t);
  if(direct?.every(Number.isFinite))return direct;
  const inverse=inverserMatrice(d.unitaire);
  if(!inverse)return null;
  const correction=vecteurs(v3(d.x,0,0),v3(0,d.y,0),v3(0,0,d.z),v3(0,0,0));
  const r=composer(correction,inverse);
  return r.every(Number.isFinite)?r:null;
}

// Le formulaire, les commandes et les mutations vérifient le même chemin au moment de l'action.
function refusOccurrence(m: Modele, o: Occurrence): Motif | null {
  const balise = o.balise === undefined ? undefined : m.annotations?.balises?.[o.balise];
  if (o.balise !== undefined && !balise) return "absent";
  if (o.masquee || balise?.visible === false) return "masque";
  if (o.verrouille || balise?.verrouillee) return "verrouille";
  return directions(o.transformation) ? null : "singulier";
}

function lireContexte(m: Modele, id: Id, chemin: readonly Id[]) {
  const dans = chemin.at(-1);
  let c = m.racine;
  let motif: Motif | null = null;
  for (const parentId of chemin) {
    const o = c.occurrences[parentId], d = o && m.definitions[o.definition];
    if (!o || !d) return null;
    motif ??= refusOccurrence(m, o);
    c = d.contenu;
  }
  const o = c.occurrences[id], parent = matriceChemin(m, chemin);
  if (!o || !m.definitions[o.definition] || !parent) return null;
  motif ??= refusOccurrence(m, o);
  if (!motif && dans !== undefined && instancesEditees(m, dans) > 1) motif = "partage";
  const monde = composer(parent, o.transformation);
  if (!motif && (!directions(parent) || !directions(monde))) motif = "singulier";
  return { o, parent, monde, dans, motif };
}

export function lireTransformationObjet(m: Modele, id: Id, chemin: readonly Id[], repere: RepereObjet) {
  const r = lireContexte(m,id,chemin); if (!r) return null;
  const matrice = repere === "parent" ? r.o.transformation : r.monde;
  const d = decomposer(matrice), parent = decomposer(r.o.transformation);
  const rot = d ? rotationDegres(d.x,d.y,d.z) : null;
  const editable = r.motif === null;
  return {
    position:origine(matrice), rotation:rot, echelle:d ? v3(d.sx,d.sy,d.sz) : null, editable,
    motif: r.motif,
    reinitialiserEchelle: !!(editable && parent && [parent.sx,parent.sy,Math.abs(parent.sz)].some(x=>Math.abs(x-1)>eps)),
    reinitialiserInclinaison: !!(editable && parent && [parent.hxy,parent.hxz,parent.hyz].some(x=>Math.abs(x)>eps)),
  };
}

function rotationDegres(x: Vec3,y: Vec3,z: Vec3): Vec3 {
  // Angles ZYX en degrés, décomposition dans le repère demandé. En singularité, lacet fixé à zéro.
  const ry = Math.asin(Math.max(-1,Math.min(1,-x.z)));
  const stable = Math.abs(Math.cos(ry)) > eps;
  const rx = stable ? Math.atan2(y.z,z.z) : Math.atan2(-z.y,y.y);
  const rz = stable ? Math.atan2(x.y,x.x) : 0;
  return scale(v3(rx,ry,rz),180/Math.PI);
}

export function poserPositionObjet(m: Modele, id: Id, chemin: readonly Id[], repere: RepereObjet, position: Vec3): ResultatTransformationObjet {
  const r = lireContexte(m,id,chemin); if(!r)return {ok:false,motif:"absent"};
  if (r.motif) return {ok:false, motif:r.motif};
  const inverse = repere === "modele" ? inverseObjet(r.parent) : null;
  if ((repere === "modele" && !inverse) || ![position.x,position.y,position.z].every(Number.isFinite)) return {ok:false,motif:"singulier"};
  const cible = inverse ? appliquer(inverse,position) : position;
  const delta = sub(cible,origine(r.o.transformation));
  if (len(delta)<eps)return {ok:false,motif:"inchange"};
  try { return {ok:true,modele:deplacer(m,[id],delta,r.dans===undefined?{}:{dans:r.dans}).modele}; }
  catch { return {ok:false,motif:"singulier"}; }
}

export function reinitialiserTransformationObjet(m: Modele,id: Id,chemin: readonly Id[],genre: ReinitialisationObjet): ResultatTransformationObjet {
  const r = lireContexte(m,id,chemin); if(!r)return {ok:false,motif:"absent"};
  if (r.motif) return {ok:false, motif:r.motif};
  const ancien=r.o.transformation, d=decomposer(ancien), inverse=inverseObjet(ancien);
  if(!d||!inverse)return {ok:false,motif:"singulier"};
  const {x,y,z,sx,sy,sz,hxy,hxz,hyz}=d;
  const ajout=(a: Vec3,b: Vec3)=>v3(a.x+b.x,a.y+b.y,a.z+b.z);
  if (genre==="inclinaison" ? [hxy,hxz,hyz].every(v=>Math.abs(v)<eps) : [sx,sy,Math.abs(sz)].every(v=>Math.abs(v-1)<eps)) return {ok:false,motif:"inchange"};
  // A=Q.H.D : retirer H garde la rotation et les échelles ; retirer D garde le cisaillement relatif et le miroir.
  const p=origine(ancien);
  const nouveau=genre==="inclinaison" ? vecteurs(scale(x,sx),scale(y,sy),scale(z,sz),p) :
    vecteurs(x,ajout(y,scale(x,hxy/sy)),ajout(scale(z,Math.sign(sz)),ajout(scale(x,hxz/Math.abs(sz)),scale(y,hyz/Math.abs(sz)))),p);
  try { return {ok:true,modele:transformer(m,[id],composer(nouveau,inverse),r.dans===undefined?{}:{dans:r.dans}).modele}; }
  catch { return {ok:false,motif:"singulier"}; }
}

export function epaisseurPasObjet(m: Modele,dans: Id|undefined,ids: readonly Id[]): number|null {
  const c=contexte(m,dans);
  if(!ids.length)return null;
  const ep=ids.map(id=>{const o=c.occurrences[id];return o?m.definitions[o.definition]?.panneau?.epaisseur:undefined;});
  const e=ep[0];
  return e!==undefined&&Number.isFinite(e)&&e>eps&&ep.every(v=>v!==undefined&&Math.abs(e-v)<eps)?e:null;
}

export function arrondirPasObjet(delta: Vec3,pas: number|null): Vec3 {
  const l=len(delta);
  if(pas===null||!Number.isFinite(pas)||pas<=eps||l<eps)return delta;
  return scale(delta,(Math.round(l/pas)*pas)/l);
}
