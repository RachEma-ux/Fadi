/** F11.3 — parois natives. Quantités nominales à l’axe, parements nets mesurés sur la géométrie réellement percée. */
import type { Mur } from "./annotations.js";
import { classificationsDe } from "./classification.js";
import { controlerBaie } from "./baies.js";
import { directionNord, estEmplacement, normaliserNord } from "./emplacement.js";
import { appliquer, composer, positionsFace, transformerNormale, type Contexte, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { aireFaceMonde } from "./metres.js";
import { bordsDesCouches, geometrieMurIntacte, longueurAxe, mursDuModele } from "./murs.js";
import { modeleCompte } from "./variantes-vue.js";
import { dot, normalize, sub, v3, type Vec3 } from "./vecteur.js";

export const SECTEURS_PAROIS = ["nord","nord-est","est","sud-est","sud","sud-ouest","ouest","nord-ouest"] as const;
export type SecteurParoi = (typeof SECTEURS_PAROIS)[number];
type Cote = "gauche" | "droite";
export interface ParementMetre {
  readonly id: Id; readonly chemin: readonly Id[]; readonly cote: Cote; readonly segment: number; readonly couche: number | null;
  readonly net: number; readonly materiau: Id | null; readonly normale: Vec3; readonly exterieur: boolean;
}
export interface CoucheMetre {
  readonly numero: number; readonly nom: string | null; readonly epaisseur: number;
  readonly gauche: number | null; readonly droite: number | null; readonly net: number | null; readonly volume: number | null;
}
export type MotifParoi = "geometrie" | "baies";
export interface ParoiMetree {
  readonly id: Id; readonly occurrence: Id; readonly nom: string; readonly brut: number | null; readonly net: number | null;
  readonly baies: readonly { readonly id: Id; readonly nom: string; readonly surface: number | null }[];
  readonly parements: readonly ParementMetre[]; readonly couches: readonly CoucheMetre[];
  readonly motif: MotifParoi | null;
  readonly enveloppe: "exterieure" | "non-qualifiee" | "interieure-declaree";
  readonly classifications: ReturnType<typeof classificationsDe>;
}
export interface EnveloppeMetree {
  readonly materiau: Id | null; readonly secteur: SecteurParoi; readonly surface: number; readonly parements: readonly ParementMetre[];
}
export interface MetresParois {
  readonly parois: readonly ParoiMetree[]; readonly enveloppe: readonly EnveloppeMetree[];
  readonly nordDeclare: boolean; readonly mursExterieursNonEvalues: number;
}
interface SegmentMur { readonly a:Vec3; readonly b:Vec3; readonly u:Vec3; readonly gauche:Vec3; readonly longueur:number; readonly idMur:Id; readonly index:number }
const EPS=1e-6;
const cleSegment=(s:SegmentMur)=>JSON.stringify([s.idMur,s.index]);
const cleNoeud=(p:Vec3)=>[p.x,p.y,p.z].map((x)=>Math.round(x/EPS)).join(":");
function segments(w: Mur): SegmentMur[] {
  const r:SegmentMur[]=[];
  for(let i=0;i<w.axe.length-(w.ferme ? 0 : 1);i++) {
    const a=w.axe[i]!, b=w.axe[(i+1)%w.axe.length]!;
    const longueur=Math.hypot(b.x-a.x,b.y-a.y);
    if(longueur<EPS || Math.abs(b.z-a.z)>EPS) continue;
    const u=v3((b.x-a.x)/longueur,(b.y-a.y)/longueur,0);
    r.push({a,b,u,gauche:v3(-u.y,u.x,0),longueur,idMur:w.id,index:i});
  }
  return r;
}
const orientation=(a:Vec3,b:Vec3,c:Vec3)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const croise=(a:Vec3,b:Vec3,c:Vec3,d:Vec3):boolean=>{
  const u=orientation(a,b,c),v=orientation(a,b,d),w=orientation(c,d,a),x=orientation(c,d,b);
  return u*v < -EPS*EPS && w*x < -EPS*EPS;
};
function dansPolygone(p:Vec3, boucle:readonly Vec3[]):boolean {
  let ok=false;
  for(let i=0,j=boucle.length-1;i<boucle.length;j=i++) {
    const a=boucle[i]!,b=boucle[j]!;
    if ((a.y>p.y)!==(b.y>p.y) && p.x < (b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) ok=!ok;
  }
  return ok;
}

/** Ne qualifie que des boucles de façade simples. Les branches mortes (cloisons sur un T) ne deviennent pas façades. */
export function cotesExterieursParois(murs: readonly Mur[]): ReadonlyMap<string,Cote> {
  const arcs=murs.flatMap(segments);
  const rep=new Map<string,Cote>();
  if (arcs.length>4000) return rep;
  const vois=new Map<string,Set<number>>();
  const ends=arcs.map((s)=>[cleNoeud(s.a),cleNoeud(s.b)] as const);
  ends.forEach(([a,b],i)=>{ for(const k of [a,b]) { if(!vois.has(k)) vois.set(k,new Set()); vois.get(k)!.add(i); } });
  const feuilles=[...vois].filter(([,v])=>v.size===1).map(([k])=>k);
  while(feuilles.length) {
    const k=feuilles.pop()!, liste=vois.get(k)!;
    if(liste.size!==1) continue;
    const i=[...liste][0]!;
    for(const v of ends[i]!) {
      const occupant=vois.get(v)!; occupant.delete(i);
      if(occupant.size===1) feuilles.push(v);
    }
  }
  // Demi-arêtes orientées, ordonnées par angle. Le cycle extérieur est la face non bornée orientée
  // dans le sens horaire. Une cloison joignant deux sommets peut former deux faces internes sans
  // détruire ce contour ; les deux demi-arêtes internes ne sont jamais reprises.
  const autour=new Map([...vois].map(([k,es])=>[k,[...es].sort((i,j)=>{
    const angle=(n:number)=>{const d=ends[n]![0]===k?arcs[n]!.u:v3(-arcs[n]!.u.x,-arcs[n]!.u.y,0);return Math.atan2(d.y,d.x);};
    return angle(i)-angle(j);
  })]));
  const visites=new Set<string>();
  const anneaux:{ pts:Vec3[]; fleches:{ i:number; direct:boolean }[]; altitude:number; aire:number }[]=[];
  for(const [depart,voisins] of autour) for(const premier of voisins) {
    let noeud=depart, i=premier;
    const fleches:{ i:number; direct:boolean }[]=[], pts:Vec3[]=[];
    const deja=new Set<string>();
    let complete=false;
    for(let essais=0;essais<=2*arcs.length;essais++) {
      const cle=`${i}/${noeud}`;
      if(visites.has(cle)) break;
      visites.add(cle);
      if(deja.has(noeud)) break;
      deja.add(noeud);
      const direct=ends[i]![0]===noeud;
      fleches.push({i,direct});
      pts.push(direct ? arcs[i]!.a : arcs[i]!.b);
      noeud=ends[i]![direct?1:0];
      const v=autour.get(noeud)!;
      const retour=v.indexOf(i);
      if(retour<0 || v.length<2)break;
      i=v[(retour+v.length-1)%v.length]!;
      if(noeud===depart&&i===premier) { complete=true; break; }
    }
    if(!complete || pts.length<3) continue;
    const p0=pts[0]!;
    const aire=pts.reduce((a,p,i)=>a+orientation(p0,p,pts[(i+1)%pts.length]!),0)/2;
    if(aire>=-EPS || pts.some((a,i)=>pts.some((c,j)=>j>i+1 && !(i===0&&j===pts.length-1) &&
      croise(a,pts[(i+1)%pts.length]!,c,pts[(j+1)%pts.length]!)))) continue;
    anneaux.push({pts,fleches,altitude:p0.z,aire});
  }
  for(const a of anneaux) {
    // Ne pas appeler façade une boucle intérieure (patio/volume enclavé à qualifier séparément).
    if(anneaux.some((b)=>a!==b && Math.abs(a.altitude-b.altitude)<EPS && (
      (Math.abs(a.aire)<Math.abs(b.aire) && dansPolygone(a.pts[0]!,b.pts))
      || a.pts.some((p,i)=>b.pts.some((q,j)=>croise(p,a.pts[(i+1)%a.pts.length]!,q,b.pts[(j+1)%b.pts.length]!)))
    ))) continue;
    for(const f of a.fleches) rep.set(cleSegment(arcs[f.i]!), (a.aire>0)===f.direct ? "droite" : "gauche");
  }
  return rep;
}

export function secteurParoi(normale:Vec3,nordDegres:number):SecteurParoi {
  const n=directionNord(nordDegres);
  const e=v3(n.y,-n.x,0);
  const a=normaliserNord(Math.atan2(dot(normale,e),dot(normale,n))*180/Math.PI);
  return SECTEURS_PAROIS[Math.floor((a+22.5)/45)%8]!;
}

function mesurerParements(m:Modele,w:Mur,sorties:ReadonlyMap<string,Cote>):ParementMetre[] {
  const o=m.racine.occurrences[w.occurrence], d=o&&m.definitions[o.definition];
  if(!o||!d) return [];
  const seg=segments(w);
  const bords=bordsDesCouches(w);
  const couches=w.couches?.length ?? 0;
  const porteuses=couches ? Object.values(d.contenu.occurrences) : [];
  if(couches && porteuses.length!==couches) return [];
  const r:ParementMetre[]=[];
  const traiter=(c:Contexte,W:Matrice4,chemin:readonly Id[], couche:number|null,matiere:Id|undefined,prof:number):void=>{
    if(prof>16)return;
    for(const f of Object.values(c.faces)) {
      const n=normalize(transformerNormale(W,f.normale));
      if(Math.abs(n.z)>1e-5)continue;
      const poly=positionsFace(c,f).exterieur.map((p)=>appliquer(W,p));
      if(poly.length<3)continue;
      const p0=poly[0]!;
      const centre=poly.reduce((a,p)=>v3(a.x+(p.x-p0.x)/poly.length,a.y+(p.y-p0.y)/poly.length,a.z),p0);
      const trouve=seg.flatMap((s)=>{
        const dir=dot(n,s.gauche);
        if(Math.abs(dir)<.99999)return [];
        const cote:Cote=dir>0?"gauche":"droite";
        const decalage=bords[cote==="gauche" ? (couche ?? 0) : (couche===null ? bords.length-1 : couche+1)];
        const delta=sub(centre,s.a), projection=dot(delta,s.u);
        if(decalage===undefined || Math.abs(dot(delta,s.gauche)-decalage)>1e-4 ||
          projection < -w.epaisseur*4 || projection > s.longueur+w.epaisseur*4) return [];
        return [{s,cote,score:Math.abs(projection-s.longueur/2)}];
      }).sort((a,b)=>a.score-b.score);
      const v=trouve[0];
      if(!v)continue;
      const net=aireFaceMonde(c,f,W);
      if(!(net>EPS)||!Number.isFinite(net))continue;
      const ext=!couches || (v.cote==="gauche"?couche===0:couche===couches-1);
      r.push({id:f.id,chemin,cote:v.cote,segment:v.s.index,couche,net,materiau:f.materiauRecto??matiere??null,normale:n,
        exterieur:ext&&sorties.get(cleSegment(v.s))===v.cote});
    }
    for(const a of Object.values(c.occurrences)) {
      const d2=m.definitions[a.definition];
      if(d2)traiter(d2.contenu,composer(W,a.transformation),[...chemin,a.id],couche,a.materiau??matiere,prof+1);
    }
  };
  if(!couches)traiter(d.contenu,o.transformation,[o.id],null,o.materiau,0);
  else for(const [i,a] of porteuses.entries()) {
    const f=m.definitions[a.definition];
    if(f)traiter(f.contenu,composer(o.transformation,a.transformation),[o.id,a.id],i,a.materiau??o.materiau,0);
  }
  return r;
}

export function metresParois(m:Modele, selection?:readonly Id[]):MetresParois {
  m=modeleCompte(m);
  const tous=mursDuModele(m);
  const ids=selection ? new Set(selection) : null;
  const valides=tous.filter((w)=>geometrieMurIntacte(m,w));
  const sorties=cotesExterieursParois(valides);
  const emp=m.annotations?.reglages?.emplacement;
  const nordDeclare=estEmplacement(emp);
  const enveloppe=new Map<string,{ materiau:Id|null; secteur:SecteurParoi; surface:number; parements:ParementMetre[] }>();
  const parois:ParoiMetree[]=[];
  let mursExterieursNonEvalues=0;
  const intacts=new Set(valides.map((w)=>w.id));
  for(const w of tous) {
    if(ids&&!ids.has(w.id)&&!ids.has(w.occurrence))continue;
    const o=m.racine.occurrences[w.occurrence]!, def=m.definitions[o.definition];
    const exterieurIfc=def?.proprietesIfc?.find((x)=>x.nom.toLowerCase()==="pset_wallcommon")?.proprietes.find((x)=>x.nom.toLowerCase()==="isexternal");
    const interne=exterieurIfc?.valeur===false;
    const attendu=segments(w).some((s)=>sorties.has(cleSegment(s)));
    const brut0=longueurAxe(w)*w.hauteur;
    const intact=intacts.has(w.id)&&Number.isFinite(brut0)&&brut0>EPS;
    let invalide=false;
    const baies=(w.baies??[]).map((b)=>{
      const mauvaise=!!controlerBaie(m,w,b,b.id);
      invalide ||= mauvaise;
      return {id:b.id,nom:b.repere??b.id,surface:intact&&!mauvaise ? b.largeur*b.hauteur : null};
    });
    const deduit=baies.reduce((a,b)=>a+(b.surface??0),0);
    invalide ||= deduit>brut0+EPS;
    const motif:MotifParoi|null=!intact?"geometrie":invalide?"baies":null;
    const brut=intact?brut0:null, net=motif?null:Math.max(0,brut0-deduit);
    const parements=motif?[]:mesurerParements(m,w,interne?new Map():sorties);
    const couches=(w.couches??[]).map((c,i)=>{
      const aire=(cote:Cote):number|null=>{
        const fs=parements.filter((f)=>f.couche===i&&f.cote===cote);
        return fs.length?fs.reduce((a,f)=>a+f.net,0):null;
      };
      const gauche=aire("gauche"),droite=aire("droite");
      const n=gauche===null||droite===null?null:(gauche+droite)/2;
      return {numero:i+1,nom:c.nom,epaisseur:c.epaisseur,gauche,droite,net:n,volume:n===null?null:n*c.epaisseur};
    });
    const externes=parements.filter((f)=>f.exterieur);
    if(!interne && attendu && (!nordDeclare||!externes.length)) mursExterieursNonEvalues++;
    if(nordDeclare&&!interne)for(const f of externes){
      const secteur=secteurParoi(f.normale,emp.nord), k=JSON.stringify([f.materiau,secteur]);
      const x=enveloppe.get(k)??{materiau:f.materiau,secteur,surface:0,parements:[]};
      x.surface+=f.net;x.parements.push(f);enveloppe.set(k,x);
    }
    parois.push({id:w.id,occurrence:w.occurrence,nom:o.nom??def?.nom??w.id,brut,net,baies,parements,couches,motif,
      enveloppe:interne?"interieure-declaree":externes.length?"exterieure":"non-qualifiee",classifications:classificationsDe(m,o.definition)});
  }
  return {parois,enveloppe:[...enveloppe.values()],nordDeclare,mursExterieursNonEvalues};
}

/** Entrées du métré classé M4 : une même quantité n'est pas répliquée pour chaque classification. */
export function quantitesClasseesParois(r:MetresParois) {
  return r.parois.map((p)=>({ source:p.occurrence, mur:p.id, classifications:p.classifications,
    surfaceNetteM2:p.net, couches:p.couches.map((c)=>({ numero:c.numero, surfaceNetteM2:c.net, volumeM3:c.volume })) }));
}
