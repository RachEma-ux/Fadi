import { appliquerCommandeFluide, fluidesDuModele, preparerEquipementFluide } from "../commandes-fluides.js";
import { lireElementBibliotheque, type ElementBibliotheque } from "../bibliotheque-elements.js";
import { axeFluide, type PointFluide, type SectionFluide, type BoutFluide } from "../fluides.js";
import { positionBout, traceConduit } from "../trace-conduits.js";
import { construire, etatOutil, faceTouchee, geometrieVisible, inferer, type AreteVisible, type Inference, type TypeInference } from "../inference.js";
import { add, dot, len, normalize, scale, sub, type Vec3 } from "../vecteur.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { Modele } from "../geometrie-libre.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition } from "./machine.js";

export const ID_CONDUIT = "conduit-fluide";
type Port = Extract<BoutFluide, {port:string}>;
type Cible = Port | {cible:string; segment:number; fraction:number};
/** Port en cours de déclaration : place lue sur le composant, nom et section saisis. Une section vide reste inconnue. */
export interface PortDeclare { readonly id:string; readonly x:number; readonly y:number; readonly z:number;
  readonly forme:"tuyau"|"gaine"; readonly section:string }
export interface EtatConduit {
  reseau:string; forme:"tuyau"|"gaine"; section:string; altitude:string; pente:string;
  depart:Port|null; arrivee:Cible|null; coins:PointFluide[]; glisse:number|null;
  mesure:"section"|"profil"; erreur:string|null;
  element:Extract<ElementBibliotheque,{genre:"equipement"}>|null;
  /** Composant du dessin en cours de déclaration comme équipement, et ses ports déjà placés. */
  declaration:{readonly instance:string; readonly ports:readonly PortDeclare[]; readonly vise:Inference|null}|null;
}
const initial = ():EtatConduit => ({reseau:"", forme:"tuyau", section:"", altitude:"", pente:"",
  depart:null, arrivee:null, coins:[], glisse:null, mesure:"section", erreur:null, element:null, declaration:null});
const refus = "Tracé impossible. Vérifiez les ports, les coins et le réseau.";
const mesures = "Vérifiez la section en mm, l’altitude en m et la pente en %.";
const nombre = (s:string) => !s.trim() ? null : /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(s.trim()) ? Number(s.trim().replace(",",".")) : NaN;
const HORS_COMPOSANT="Ce point n’est pas sur le composant.";
/** Accrochages qui désignent un point du composant lui-même, jamais un alignement ni le plan du sol. */
const SUR_COMPOSANT:ReadonlySet<TypeInference>=new Set(["extremite","milieu","sur-arete","sur-face","centre","quadrant","intersection"]);
function lireSection(forme:"tuyau"|"gaine",texte:string):SectionFluide|null {
  const valeurs=texte.split(/[xX×;]/).map(nombre);
  if (valeurs.length>(forme==="gaine"?2:1) || valeurs.some(v=>v!==null && (!Number.isFinite(v)||v<=0))) return null;
  return forme==="tuyau"?{forme,diametre:valeurs[0]??null}:{forme,largeur:valeurs[0]??null,hauteur:valeurs[1]??null};
}
/** Seul un composant posé à la racine se déclare : c'est son déplacement que les ports suivent. */
export function composantDeclarable(m:Modele,id:string):"oui"|"absent"|"deja" {
  const o=m.racine.occurrences[id];
  if (!o || m.definitions[o.definition]?.genre!=="composant") return "absent";
  return fluidesDuModele(m).equipements.some(e=>e.origine.genre==="composant" && e.origine.instance===id)?"deja":"oui";
}
/** Point de l'arête le plus proche d'une ligne de vue, ses deux bouts compris : une arête vue par le bout n'a qu'un point
 * à l'écran, et c'est son bout le plus proche de l'œil qui se voit. */
function pointsSurLigne(a:AreteVisible,o:Vec3,v:Vec3) {
  const ab=sub(a.b,a.a), w=sub(a.a,o), l=dot(ab,ab), b=dot(ab,v), den=l-b*b;
  const t=den>1e-12*l?(b*dot(w,v)-dot(w,ab))/den:0;
  return [a.a,a.b,...(t>0&&t<1?[add(a.a,scale(ab,t))]:[])];
}
/** Vise le composant seul : le point rendu est celui qui se voit à cet endroit de l'écran, sinon rien. L'accrochage ignore
 * la profondeur : de deux points superposés à l'écran, le plus proche de l'œil est gardé ; un point caché par une face
 * laisse la place à la face sous le curseur. */
function viserComposant(instance:string,rayon:Rayon,tolerance:number,ctx:ContexteOutil):Inference|null {
  const geometrie=geometrieVisible(ctx.modele,{...etatOutil(ctx),isole:{chemin:[],ids:[instance]}});
  const direction=normalize(rayon.direction);
  const surFace=():Inference|null=>{
    const f=faceTouchee({rayon,tolerance,geometrie});
    return f?construire("sur-face",f.point,{entite:f.face.id,normale:f.face.normale}):null;
  };
  const i=inferer({rayon,tolerance,geometrie});
  if (i.type==="sur-face" || !SUR_COMPOSANT.has(i.type)) return surFace();
  const ligne=(p:Vec3)=>{
    const ecart=sub(p,rayon.origine);
    if (!rayon.parallele) return {o:rayon.origine,v:normalize(ecart),d:len(ecart)};
    const d=dot(ecart,direction);
    return {o:sub(p,scale(direction,d)),v:direction,d};
  };
  const {o,v,d}=ligne(i.point), marge=1e-6*Math.max(1,d);
  let vu=i, profondeur=d;
  for (const a of geometrie.aretes) for (const p of pointsSurLigne(a,o,v)) {
    const w=sub(p,o), t=dot(w,v);
    if (t<=0 || t>=profondeur-marge || len(sub(w,scale(v,t)))>tolerance/4) continue;
    profondeur=t;
    vu=construire(p===a.a||p===a.b?"extremite":"sur-arete",p,{entite:a.id});
  }
  const l=ligne(vu.point);
  const devant=faceTouchee({rayon:{origine:l.o,direction:l.v},tolerance,geometrie});
  if (!devant || len(sub(devant.point,l.o))>=l.d-marge) return vu;
  return surFace() ?? construire("sur-face",devant.point,{entite:devant.face.id,normale:devant.face.normale});
}
/** Premier nom libre : A à Z, puis P27, P28… L'utilisateur le remplace à volonté. */
function nomLibre(ports:readonly PortDeclare[]) {
  for (let i=0;;i++) {
    const nom=i<26?String.fromCharCode(65+i):`P${i+1}`;
    if (!ports.some(p=>p.id.trim()===nom)) return nom;
  }
}
const plan = (ctx:ContexteOutil) => ctx.etage ? ctx.modele.annotations?.niveaux?.[ctx.etage]?.altitude : undefined;
function projection(r:Rayon,z:number) {
  const t = (z-r.origine.z)/r.direction.z;
  return t>0 && Number.isFinite(t) ? {x:r.origine.x+t*r.direction.x,y:r.origine.y+t*r.direction.y} : null;
}
function cible(e:EtatConduit,ctx:ContexteOutil) {
  const f=fluidesDuModele(ctx.modele), b=e.arrivee;
  if (!b) return null;
  if ("port" in b) return positionBout(f,b);
  const c=f.conduits.find(c=>c.id===b.cible && c.reseau===e.reseau);
  if (!c) return null;
  const pts=traceConduit(f,c).chemin, a=pts[b.segment], d=pts[b.segment+1];
  return a && d ? {x:a.x+(d.x-a.x)*b.fraction,y:a.y+(d.y-a.y)*b.fraction} : null;
}

export function apercuConduit(e:EtatConduit,ctx:ContexteOutil) {
  const f=fluidesDuModele(ctx.modele), depart=e.depart;
  if (!depart) return null;
  const eq=f.equipements.find(x=>x.id===depart.equipement);
  const a=eq?.ports.find(p=>p.id===depart.port), b=cible(e,ctx);
  if (!a || !b || !f.reseaux.some(r=>r.id===e.reseau)) return refus;
  const h=nombre(e.altitude), pente=nombre(e.pente);
  const section=lireSection(e.forme,e.section);
  if (!section || [h,pente].some(v=>v!==null && !Number.isFinite(v))) return mesures;
  const niveau=eq?.niveau ?? (eq?.origine.genre==="composant"?ctx.modele.racine.occurrences[eq.origine.instance]?.niveau:undefined);
  const sol=niveau?ctx.modele.annotations?.niveaux?.[niveau]?.altitude:undefined;
  if (h!==null && sol===undefined) return "Non évalué : niveau de départ absent.";
  const altitude=h===null?null:sol!+h;
  const valeur={reseau:e.reseau,depart,coins:e.coins,section,altitude,pente,...(ctx.baliseCourante?{balise:ctx.baliseCourante}:{})};
  try {
    return {valeur,...axeFluide([a,...e.coins,b],altitude??a.z??null,pente)};
  } catch { return refus; }
}

function poser(e:EtatConduit,ctx:ContexteOutil):Transition<EtatConduit> {
  const ap=apercuConduit(e,ctx), b=e.arrivee;
  if (!b || !ap || typeof ap==="string" || ctx.dans) return {etat:{...e,erreur:typeof ap==="string"?ap:refus}};
  const r=appliquerCommandeFluide(ctx.modele,"port" in b
    ?{action:"conduit",valeur:{...ap.valeur,arrivee:b}}
    :{action:"vers-te",...b,valeur:ap.valeur});
  return r.ok?{etat:{...initial(),reseau:e.reseau},modele:r.modele,operation:"Tracer un conduit"}:{etat:{...e,erreur:refus}};
}

/** Un seul pas d'historique : le composant ne change pas, l'équipement s'ajoute avec tous ses ports. */
function declarer(e:EtatConduit,ctx:ContexteOutil):Transition<EtatConduit> {
  const d=e.declaration!;
  const refuser=(erreur:string)=>({etat:{...e,erreur}});
  if (!d.ports.length) return refuser("Placez au moins un port sur le composant.");
  const noms=d.ports.map(p=>p.id.trim());
  if (noms.some(n=>!n) || new Set(noms).size!==noms.length) return refuser("Donnez à chaque port un nom différent.");
  const ports=d.ports.map((p,i)=>({id:noms[i]!,x:p.x,y:p.y,z:p.z,section:p.section.trim()?lireSection(p.forme,p.section):null}));
  if (ports.some((p,i)=>!p.section && d.ports[i]!.section.trim())) return refuser("Vérifiez la section des ports, en mm.");
  const r=ctx.dans?null:appliquerCommandeFluide(ctx.modele,{action:"equipement",valeur:{origine:{genre:"composant",instance:d.instance},ports}});
  return r?.ok?{etat:initial(),modele:r.modele,operation:"Déclarer un équipement"}:refuser("Ce composant ne peut pas être déclaré.");
}

function configurerPort(e:EtatConduit,v:string):EtatConduit {
  const d=e.declaration;
  let c:{rang?:unknown;nom?:unknown;forme?:unknown;section?:unknown;retirer?:unknown}|null;
  try { c=JSON.parse(v) as typeof c; } catch { return e; }
  if (!d || !c || typeof c.rang!=="number" || !d.ports[c.rang]) return e;
  const {rang,nom,section,retirer}=c;
  const forme:PortDeclare["forme"]|null=c.forme==="tuyau"||c.forme==="gaine"?c.forme:null;
  const ports=retirer===true?d.ports.filter((_,i)=>i!==rang):d.ports.map((p,i):PortDeclare=>i!==rang?p:{...p,
    ...(typeof nom==="string"?{id:nom}:{}),
    ...(forme?{forme,section:""}:{}),
    ...(typeof section==="string"?{section}:{})});
  return {...e,declaration:{...d,ports},erreur:null};
}

export const machineConduit:MachineOutil<EtatConduit>={
  id:ID_CONDUIT,initial,
  configurer(e,option,v,ctx) {
    if (option==="valider") return e.declaration?declarer(e,ctx):poser(e,ctx);
    if (option==="annuler") return {etat:{...initial(),reseau:e.reseau}};
    if (option==="equipement") {
      let element:ElementBibliotheque|null;
      try { element=lireElementBibliotheque(JSON.parse(v)); }
      catch { return {etat:{...e,erreur:refus}}; }
      return {etat:element?.genre==="equipement"?{...initial(),element}:{...e,erreur:refus}};
    }
    if (option==="declarer") {
      const etat=ctx.dans?"absent":composantDeclarable(ctx.modele,v);
      return {etat:etat==="oui"?{...initial(),reseau:e.reseau,declaration:{instance:v,ports:[],vise:null}}
        :{...e,erreur:etat==="deja"?"Ce composant est déjà un équipement.":"Sélectionnez un composant du dessin."}};
    }
    if (option==="port") return {etat:configurerPort(e,v)};
    if (option==="reseau") return {etat:{...initial(),reseau:v}};
    if (option==="forme" && (v==="gaine"||v==="tuyau")) return {etat:{...e,forme:v,section:"",erreur:null}};
    if (option==="section"||option==="altitude"||option==="pente") return {etat:{...e,[option]:v,erreur:null}};
    return {etat:e};
  },
  traiter(e,ev,ctx) {
    if (ev.genre==="echap") return {etat:{...initial(),reseau:e.reseau}};
    if (e.declaration) {
      const d=e.declaration;
      if (ev.genre==="touche" && ev.touche==="Entree" && ev.etat==="enfoncee") return declarer(e,ctx);
      if (ev.genre!=="survol" && ev.genre!=="clic") return {etat:e};
      const vise=viserComposant(d.instance,ev.rayon,ev.tolerance,ctx);
      // De retour sur le composant, le refus du clic précédent n’a plus lieu d’être.
      if (ev.genre==="survol") return {etat:{...e,erreur:vise&&e.erreur===HORS_COMPOSANT?null:e.erreur,declaration:{...d,vise}}};
      if (!vise) return {etat:{...e,erreur:HORS_COMPOSANT}};
      const {x,y,z}=vise.point;
      if (d.ports.some(p=>Math.hypot(p.x-x,p.y-y,p.z-z)<=ev.tolerance)) return {etat:{...e,erreur:"Un port est déjà placé à cet endroit."}};
      return {etat:{...e,erreur:null,declaration:{...d,vise,ports:[...d.ports,{id:nomLibre(d.ports),x,y,z,forme:"tuyau",section:""}]}}};
    }
    if (ev.genre==="touche" && ev.touche==="Entree" && ev.etat==="enfoncee") return poser(e,ctx);
    if (ev.genre==="saisie") {
      if (!ev.texte.trim()) return poser(e,ctx);
      if (e.mesure==="section") return {etat:{...e,section:ev.texte,mesure:"profil",erreur:null}};
      const [altitude="",pente="",extra]=ev.texte.split(";");
      return {etat:extra===undefined?{...e,altitude,pente,erreur:null}:{...e,erreur:mesures}};
    }
    if (ev.genre==="relache") return {etat:{...e,glisse:null}};
    if (ev.genre!=="clic" && ev.genre!=="appui" && ev.genre!=="glisser") return {etat:e};
    const sol=plan(ctx), q=projection(ev.rayon,sol??0);
    if (!q || ctx.dans) return {etat:{...e,erreur:refus}};
    const distance=(p:PointFluide)=>Math.hypot(p.x-q.x,p.y-q.y);
    if (ev.genre==="appui") {
      const i=e.coins.findIndex(p=>distance(p)<=ev.tolerance*2);
      return {etat:{...e,glisse:i<0?null:i}};
    }
    if (ev.genre==="glisser") return {etat:{...e,coins:e.coins.map((p,i)=>i===e.glisse?q:p),erreur:null}};
    if (e.element) {
      const valeur=preparerEquipementFluide(e.element,{...q,z:sol??null},0);
      const r=appliquerCommandeFluide(ctx.modele,{action:"equipement",valeur:{...valeur,...(ctx.etage?{niveau:ctx.etage}:{})}});
      return r.ok?{etat:initial(),modele:r.modele,operation:"Poser un équipement"}:{etat:{...e,erreur:refus}};
    }
    const f=fluidesDuModele(ctx.modele);
    let seuil=ev.tolerance*2, port:Port|null=null;
    for (const eq of f.equipements) for (const p of eq.ports) {
      const vis=projection(ev.rayon,p.z??sol??0);
      if (!vis) continue;
      const d=Math.hypot(p.x-vis.x,p.y-vis.y);
      if (d<=seuil) { seuil=d;port={equipement:eq.id,port:p.id}; }
    }
    if (!e.reseau) return {etat:{...e,erreur:"Choisissez un réseau."}};
    if (!e.depart) return {etat:{...e,depart:port,erreur:port?null:"Choisissez un port de départ."}};
    if (e.arrivee) return {etat:e};
    if (port) return {etat:{...e,arrivee:port,erreur:null}};
    let te:Cible|null=null, segments=0, projetables=0;
    for (const c of f.conduits) {
      if (c.reseau!==e.reseau || (c.balise && ctx.modele.annotations?.balises?.[c.balise]?.visible===false)) continue;
      const pts=traceConduit(f,c).chemin;
      for (let i=0;i<pts.length-1;i++) {
        // À chaque extrémité, comparer au rayon à la même cote, y compris en vue oblique.
        const a=pts[i]!, b=pts[i+1]!;
        const u=projection(ev.rayon,a.z??sol??0), v=projection(ev.rayon,b.z??sol??0);
        segments++;
        if (!u || !v) continue;
        projetables++;
        const x=(b.x-v.x)-(a.x-u.x), y=(b.y-v.y)-(a.y-u.y);
        const t=((u.x-a.x)*x+(u.y-a.y)*y)/(x*x+y*y);
        const d=Math.hypot(a.x-u.x+t*x,a.y-u.y+t*y);
        if (t>0 && t<1 && d<=seuil) { seuil=d;te={cible:c.id,segment:i,fraction:t}; }
      }
    }
    // Des conduits du réseau existent mais aucun segment n'est projetable sous cette vue : ni té ni coin ajouté en silence.
    if (!te && segments>0 && projetables===0) return {etat:{...e,erreur:"Conduits du réseau hors de vue : orientez la vue vers le plan pour piquer ou placer un coin."}};
    return {etat:te?{...e,arrivee:te,erreur:null}:{...e,coins:[...e.coins,q],erreur:null}};
  },
  vue(e,ctx) {
    if (e.declaration) {
      const {ports,vise}=e.declaration;
      const base=vueModif({ctx,inference:vise,erreur:e.erreur,mesures:null,
        consigne:ports.length?"Cliquez un autre port, ou validez l’équipement.":"Cliquez sur le composant pour placer ses ports."});
      return {...base,apercu:{...base.apercu,points:ports.map(({x,y,z})=>({x,y,z})),etiquettes:ports.map(({id,x,y,z})=>({point:{x,y,z},texte:id}))}};
    }
    const ap=apercuConduit(e,ctx), f=fluidesDuModele(ctx.modele), z=plan(ctx)??0;
    const base=vueModif({ctx,inference:null,erreur:e.erreur??(typeof ap==="string"?ap:null),
      consigne:e.element?"Cliquez pour placer les ports de l’équipement.":!e.depart?"Choisissez le réseau puis le port de départ.":!e.arrivee?"Cliquez les coins puis un port ou un conduit.":"Glissez un coin ou validez le tracé.",
      mesures:{libelle:e.mesure==="section"?"Section (mm)":"Altitude (m) ; pente (%)",valeur:e.mesure==="section"?e.section:e.altitude+" ; "+e.pente,saisie:saisieDe("dimensions2",ctx)}});
    const a=e.depart && positionBout(f,e.depart);
    const chemin=ap && typeof ap!=="string"?ap.chemin.map(p=>({...p,z:p.z??z})):a?[a,...e.coins].map(p=>({x:p.x,y:p.y,z} )):[];
    return {...base,apercu:{...base.apercu,points:[...e.coins.map(p=>({...p,z})),...f.equipements.flatMap(eq=>eq.ports.map(p=>({x:p.x,y:p.y,z:p.z??z})))],lignes:chemin.length>1?[chemin]:[]}};
  },
};
