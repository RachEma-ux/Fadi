import { appliquer, composer, contexte, deplacer, instancesEditees, inverserMatrice, matriceChemin, transformer, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import { add, cross, dist, dot, len, scale, sub, TOL, v3, type Vec3 } from "./vecteur.js";

export type RepereObjet = "modele" | "parent";
export type ReinitialisationObjet = "echelle" | "inclinaison";
type Motif = "masque" | "absent" | "balise-absente" | "verrouille" | "partage" | "singulier" | "inchange";
export type ResultatTransformationObjet = { ok: true; modele: Modele } | { ok: false; motif: Motif };
const eps = 1e-8;
const col = (m: Matrice4, i: number) => v3(m[i]!, m[4+i]!, m[8+i]!);
const origine = (m: Matrice4) => col(m, 3);
const vecteurs = (a: Vec3, b: Vec3, c: Vec3, p: Vec3): Matrice4 =>
  [a.x,b.x,c.x,p.x,a.y,b.y,c.y,p.y,a.z,b.z,c.z,p.z,0,0,0,1];
const diviserVecteur = (v: Vec3, n: number): Vec3 => v3(v.x / n, v.y / n, v.z / n);
const vecteurFini = (v: Vec3): boolean => [v.x, v.y, v.z].every(Number.isFinite);

// Comparer les directions sur des colonnes unitaires : leur longueur ne mesure pas le rang de la matrice.
function colonnesUnitaires(m: Matrice4) {
  if (m.length !== 16 || m.some(x => !Number.isFinite(x))) return null;
  const a = col(m, 0), b = col(m, 1), c = col(m, 2);
  const na = len(a), nb = len(b), nc = len(c);
  if (![na, nb, nc].every(n => Number.isFinite(n) && n > 0)) return null;
  return { a: diviserVecteur(a, na), b: diviserVecteur(b, nb), c: diviserVecteur(c, nc), na, nb, nc };
}

function decomposer(m: Matrice4) {
  const colonnes = colonnesUnitaires(m);
  if (!colonnes) return null;
  const { a: x, b, c, na, nb, nc } = colonnes;
  const hxy = dot(x, b);
  const b0 = sub(b, scale(x, hxy));
  const sy = len(b0);
  if (sy < eps) return null;
  const y = diviserVecteur(b0, sy);
  const z = cross(x, y);
  const sz = dot(z, c);
  if (Math.abs(sz) < eps) return null;
  return { x, y, z, sx: na, sy: sy * nb, sz: sz * nc, hxy: hxy * nb, hxz: dot(x, c) * nc, hyz: dot(y, c) * nc };
}

function inverserObjet(m: Matrice4): Matrice4 | null {
  const colonnes = colonnesUnitaires(m);
  if (!colonnes) return null;
  const { a, b, c, na, nb, nc } = colonnes;
  const inverse = inverserMatrice(vecteurs(a, b, c, v3(0, 0, 0)));
  if (!inverse) return null;
  // A = U D : D⁻¹ multiplie l'inverse de U par ligne. La translation vaut -A⁻¹ p.
  const x = diviserVecteur(v3(inverse[0]!, inverse[1]!, inverse[2]!), na);
  const y = diviserVecteur(v3(inverse[4]!, inverse[5]!, inverse[6]!), nb);
  const z = diviserVecteur(v3(inverse[8]!, inverse[9]!, inverse[10]!), nc);
  const p = origine(m);
  const resultat = [x.x, x.y, x.z, -dot(x, p), y.x, y.y, y.z, -dot(y, p), z.x, z.y, z.z, -dot(z, p), 0, 0, 0, 1];
  return resultat.every(Number.isFinite) ? resultat : null;
}

function inversible(t: Matrice4): boolean {
  return !!decomposer(t) && inverserObjet(t) !== null;
}

// Le formulaire, les commandes et les mutations vérifient le même chemin au moment de l'action.
function refusOccurrence(m: Modele, o: Occurrence): Motif | null {
  const balise = o.balise === undefined ? undefined : m.annotations?.balises?.[o.balise];
  if (o.balise !== undefined && !balise) return "balise-absente";
  if (o.masquee || balise?.visible === false) return "masque";
  if (o.verrouille || balise?.verrouillee) return "verrouille";
  return inversible(o.transformation) ? null : "singulier";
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
  if (!motif && (!inversible(parent) || !inversible(monde))) motif = "singulier";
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
  const inverse = inverserObjet(r.parent);
  if (!inverse || !vecteurFini(position)) return {ok:false,motif:"singulier"};
  const cible = repere === "modele" ? appliquer(inverse,position) : position;
  const actuelle = origine(r.o.transformation);
  const delta = sub(cible, actuelle);
  if (!vecteurFini(cible) || !vecteurFini(delta) || !vecteurFini(add(actuelle, delta))) return {ok:false,motif:"singulier"};
  const positionInitiale = repere === "modele" ? origine(r.monde) : actuelle;
  if (len(delta) < eps && dist(positionInitiale, position) < TOL) return {ok:false,motif:"inchange"};

  const options = r.dans === undefined ? {} : { dans: r.dans };
  const relire = (modele: Modele) => {
    const etat = lireContexte(modele, id, chemin);
    return etat && origine(repere === "modele" ? etat.monde : etat.o.transformation);
  };
  try {
    const premier = deplacer(m, [id], delta, options).modele;
    const obtenue = relire(premier);
    if (!obtenue) return {ok:false,motif:"singulier"};
    const residu = sub(position, obtenue);
    if (len(residu) < TOL) return {ok:true,modele:premier};

    // Le résidu est un déplacement. L'inverse affine entier réintroduirait la translation du parent.
    const correction = repere === "modele"
      ? appliquer(vecteurs(col(inverse, 0), col(inverse, 1), col(inverse, 2), v3(0, 0, 0)), residu)
      : residu;
    if (!vecteurFini(correction)) return {ok:false,motif:"singulier"};
    const corrige = deplacer(premier, [id], correction, options).modele;
    const finale = relire(corrige);
    return finale && dist(finale, position) < TOL ? {ok:true,modele:corrige} : {ok:false,motif:"singulier"};
  } catch {
    return {ok:false,motif:"singulier"};
  }
}

export function reinitialiserTransformationObjet(m: Modele,id: Id,chemin: readonly Id[],genre: ReinitialisationObjet): ResultatTransformationObjet {
  const r = lireContexte(m,id,chemin); if(!r)return {ok:false,motif:"absent"};
  if (r.motif) return {ok:false, motif:r.motif};
  const ancien = r.o.transformation;
  const zero = v3(0, 0, 0);
  const d = decomposer(ancien);
  const inverse = inverserObjet(vecteurs(col(ancien, 0), col(ancien, 1), col(ancien, 2), zero));
  if(!d||!inverse)return {ok:false,motif:"singulier"};
  const {x,y,z,sx,sy,sz,hxy,hxz,hyz}=d;
  const ajout=(a: Vec3,b: Vec3)=>v3(a.x+b.x,a.y+b.y,a.z+b.z);
  if (genre==="inclinaison" ? [hxy,hxz,hyz].every(v=>Math.abs(v)<eps) : [sx,sy,Math.abs(sz)].every(v=>Math.abs(v-1)<eps)) return {ok:false,motif:"inchange"};
  // A=Q.H.D : retirer H garde la rotation et les échelles ; retirer D garde le cisaillement relatif et le miroir.
  const p=origine(ancien);
  const nouveau=genre==="inclinaison" ? vecteurs(scale(x,sx),scale(y,sy),scale(z,sz),zero) :
    vecteurs(x,ajout(y,scale(x,hxy/sy)),ajout(scale(z,Math.sign(sz)),ajout(scale(x,hxz/Math.abs(sz)),scale(y,hyz/Math.abs(sz)))),zero);
  const correction = [...composer(nouveau, inverse)];
  const retour = sub(p, appliquer(correction, p));
  correction[3] = retour.x;
  correction[7] = retour.y;
  correction[11] = retour.z;
  // Le produit de la transaction native peut perdre le pivot par annulation de deux grands nombres. L'écart admis est
  // absolu : la distance euclidienne au pivot reste sous la tolérance du noyau (TOL, 1 µm), dans le repère parent ET
  // dans le repère modèle (un parent agrandi grossit l'écart local), avant l'opération puis sur la position réellement
  // obtenue ; au-delà, rien n'est modifié.
  const pModele = origine(r.monde);
  const pivotGarde = (local: Vec3, modeleQ: Vec3) =>
    [local.x, local.y, local.z, modeleQ.x, modeleQ.y, modeleQ.z].every(Number.isFinite) && dist(local, p) <= TOL && dist(modeleQ, pModele) <= TOL;
  const composee = composer(correction, ancien);
  if (!composee.every(Number.isFinite) || !pivotGarde(origine(composee), origine(composer(r.parent, composee)))) return {ok:false,motif:"singulier"};
  let modele: Modele;
  try { modele = transformer(m,[id],correction,r.dans===undefined?{}:{dans:r.dans}).modele; }
  catch { return {ok:false,motif:"singulier"}; }
  const obtenue = lireContexte(modele,id,chemin);
  const mondeObtenu = matriceChemin(modele,[...chemin,id]);
  if (!obtenue || !mondeObtenu || !pivotGarde(origine(obtenue.o.transformation), origine(mondeObtenu))) return {ok:false,motif:"singulier"};
  return {ok:true,modele};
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
