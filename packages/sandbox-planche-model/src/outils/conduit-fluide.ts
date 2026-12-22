import { appliquerCommandeFluide, fluidesDuModele, preparerEquipementFluide } from "../commandes-fluides.js";
import { lireElementBibliotheque, type ElementBibliotheque } from "../bibliotheque-elements.js";
import { axeFluide, type PointFluide, type SectionFluide, type BoutFluide } from "../fluides.js";
import { positionBout, traceConduit } from "../trace-conduits.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition } from "./machine.js";

export const ID_CONDUIT = "conduit-fluide";
type Port = Extract<BoutFluide, {port:string}>;
type Cible = Port | {cible:string; segment:number; fraction:number};
export interface EtatConduit {
  reseau:string; forme:"tuyau"|"gaine"; section:string; altitude:string; pente:string;
  depart:Port|null; arrivee:Cible|null; coins:PointFluide[]; glisse:number|null;
  mesure:"section"|"profil"; erreur:string|null;
  element:Extract<ElementBibliotheque,{genre:"equipement"}>|null;
}
const initial = ():EtatConduit => ({reseau:"", forme:"tuyau", section:"", altitude:"", pente:"",
  depart:null, arrivee:null, coins:[], glisse:null, mesure:"section", erreur:null, element:null});
const refus = "Tracé impossible. Vérifiez les ports, les coins et le réseau.";
const mesures = "Vérifiez la section en mm, l’altitude en m et la pente en %.";
const nombre = (s:string) => !s.trim() ? null : /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(s.trim()) ? Number(s.trim().replace(",",".")) : NaN;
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
  const valeurs=e.section.split(/[xX;]/).map(nombre);
  const h=nombre(e.altitude), pente=nombre(e.pente);
  if (valeurs.length>(e.forme==="gaine"?2:1) || valeurs.some(v=>v!==null && (!Number.isFinite(v)||v<=0)) ||
    [h,pente].some(v=>v!==null && !Number.isFinite(v))) return mesures;
  const section:SectionFluide=e.forme==="tuyau"?{forme:e.forme,diametre:valeurs[0]??null}
    :{forme:e.forme,largeur:valeurs[0]??null,hauteur:valeurs[1]??null};
  const niveau=eq?.niveau ?? (eq?.origine.genre==="composant"?ctx.modele.racine.occurrences[eq.origine.instance]?.niveau:undefined);
  const sol=niveau?ctx.modele.annotations?.niveaux?.[niveau]?.altitude:undefined;
  if (h!==null && sol===undefined) return "Altitude non évaluée. Niveau de départ absent.";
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

export const machineConduit:MachineOutil<EtatConduit>={
  id:ID_CONDUIT,initial,
  configurer(e,option,v,ctx) {
    if (option==="valider") return poser(e,ctx);
    if (option==="annuler") return {etat:{...initial(),reseau:e.reseau}};
    if (option==="equipement") {
      let element:ElementBibliotheque|null;
      try { element=lireElementBibliotheque(JSON.parse(v)); }
      catch { return {etat:{...e,erreur:refus}}; }
      return {etat:element?.genre==="equipement"?{...initial(),element}:{...e,erreur:refus}};
    }
    if (option==="reseau") return {etat:{...initial(),reseau:v}};
    if (option==="forme" && (v==="gaine"||v==="tuyau")) return {etat:{...e,forme:v,section:"",erreur:null}};
    if (option==="section"||option==="altitude"||option==="pente") return {etat:{...e,[option]:v,erreur:null}};
    return {etat:e};
  },
  traiter(e,ev,ctx) {
    if (ev.genre==="echap") return {etat:{...initial(),reseau:e.reseau}};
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
    const ap=apercuConduit(e,ctx), f=fluidesDuModele(ctx.modele), z=plan(ctx)??0;
    const base=vueModif({ctx,inference:null,erreur:e.erreur??(typeof ap==="string"?ap:null),
      consigne:e.element?"Cliquez pour placer les ports de l’équipement.":!e.depart?"Choisissez le réseau puis le port de départ.":!e.arrivee?"Cliquez les coins puis un port ou un conduit.":"Glissez un coin ou validez le tracé.",
      mesures:{libelle:e.mesure==="section"?"Section (mm)":"Altitude (m) ; pente (%)",valeur:e.mesure==="section"?e.section:e.altitude+" ; "+e.pente,saisie:saisieDe("dimensions2",ctx)}});
    const a=e.depart && positionBout(f,e.depart);
    const chemin=ap && typeof ap!=="string"?ap.chemin.map(p=>({...p,z:p.z??z})):a?[a,...e.coins].map(p=>({x:p.x,y:p.y,z} )):[];
    return {...base,apercu:{...base.apercu,points:[...e.coins.map(p=>({...p,z})),...f.equipements.flatMap(eq=>eq.ports.map(p=>({x:p.x,y:p.y,z:p.z??z})))],lignes:chemin.length>1?[chemin]:[]}};
  },
};
