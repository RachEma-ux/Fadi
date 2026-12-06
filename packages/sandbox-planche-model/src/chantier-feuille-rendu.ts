import type { Feuille, FenetreVue } from "./annotations.js";
import { appliquer, composer, matriceMonde, type Contexte, type Matrice4, type Modele } from "./geometrie-libre.js";
import type { CompositionFeuille, PrimitiveFeuille } from "./feuilles.js";
import { gardeParCoupe } from "./balises-l4.js";
import { planDeCoupeActif, type P2 } from "./plan-vectoriel.js";
import type { Vec3 } from "./vecteur.js";
import { DESSUS_DEFAUT, baliseCacheeALEchelle, hauteurCoupe } from "./vues-derivees.js";
import { entitesCachees } from "./variantes.js";

export interface RepereChantierCompose {
  readonly genre: "reserve" | "remarque"; readonly id: string; readonly fenetre: string;
  readonly precedent: string; readonly point: P2 | null;
}
const eps=1e-7;
export function composerReperesChantier(
  m: Modele, f: Feuille, w: FenetreVue,
  projection: (p:Vec3)=>P2, cadre: {min:P2;max:P2}, papier:(p:P2)=>P2,
  traits?: readonly { readonly a: P2; readonly b: P2 }[],
): readonly RepereChantierCompose[] {
  if (!f.chantier) return [];
  const caches = entitesCachees(m);
  const coupeId = w.nature === "coupe" ? w.coupeVue?.plans[0] : w.coupe;
  const coupe = coupeId === null ? planDeCoupeActif(m) : coupeId && coupeId !== "aucune" ? m.annotations?.plansDeCoupe[coupeId] : null;
  const n = w.nature === "plan-etage" && w.etage ? m.annotations?.niveaux?.[w.etage.niveau] : null;
  const visible = (position: Vec3 | undefined, objet: string | null): P2 | null => {
    if (!position || (objet && caches.has(objet))) return null;
    if (objet) {
      // Même visibilité que le dessin de la fenêtre : projectionFenetre projette le modèle courant, sans l'état
      // enregistré de la scène ; un objet masqué ou dont la balise est cachée n'y est pas dessiné.
      const o = m.racine.occurrences[objet];
      if (!o || o.masquee) return null;
      if (o.balise && (w.remplacements?.cachees?.includes(o.balise) || baliseCacheeALEchelle(m, o.balise, w.echelle) ||
        m.annotations?.balises[o.balise]?.visible === false)) return null;
    }
    if (w.nature === "plan-etage") {
      // Les zones à hauteur locale ou les arases variables ne se substituent pas à un repère mesuré.
      if (!n || !w.etage || n.arase || w.etage.zones?.length) return null;
      const hautVoisin=Math.min(...Object.values(m.annotations?.niveaux??{}).filter(a=>a.altitude>n.altitude+eps).map(a=>a.altitude));
      const haut=Math.min(hautVoisin,n.altitude+n.hauteur,n.altitude+Math.max(hauteurCoupe(m,w.etage),w.etage.dessus??DESSUS_DEFAUT));
      if (position.z<n.altitude-eps || position.z>=haut-eps) return null;
    } else if (w.nature === "coupe" && w.coupeVue && w.coupeVue.plans.length!==1) return null;
    else if (coupe && !gardeParCoupe(coupe,position)) return null;
    else if (w.nature && w.nature!=="coupe") return null;
    const q=projection(position);
    return q.x>=cadre.min.x-eps&&q.x<=cadre.max.x+eps&&q.y>=cadre.min.y-eps&&q.y<=cadre.max.y+eps?papier(q):null;
  };
  // Un sommet n'a ni identité de variante ni balise : il est dessiné si une arête visible de la racine y aboutit.
  // Les arêtes d'une balise cachée par la fenêtre, par son échelle ou partout ne sont pas dessinées non plus.
  const baliseCachee = (b: string | undefined): boolean => Boolean(b && (w.remplacements?.cachees?.includes(b) ||
    baliseCacheeALEchelle(m, b, w.echelle) || m.annotations?.balises[b]?.visible === false));
  // Les traits effectivement dessinés par la fenêtre (balises, échelle et seuil de détail appliqués) font foi :
  // le sommet doit se trouver sur l'un d'eux une fois projeté.
  const surSegment = (q: P2, a: P2, b: P2): boolean => {
    const dx=b.x-a.x, dy=b.y-a.y, l2=dx*dx+dy*dy;
    const t=l2>0?Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/l2)):0;
    return Math.hypot(q.x-(a.x+t*dx),q.y-(a.y+t*dy))<=1e-6;
  };
  const surTrait = (q: P2): boolean => !traits || traits.some(({a,b}) => surSegment(q,a,b));
  const sommetDessine = (id: string): boolean => {
    const so = m.racine.sommets[id];
    return Boolean(so) && !caches.has(id) &&
      Object.values(m.racine.aretes).some((a) => (a.a === id || a.b === id) && !a.masquee && !caches.has(a.id) && !baliseCachee(a.balise)) &&
      surTrait(projection(so!.position));
  };
  // (Relecture Codex #740) Une réserve liée à un objet suit la géométrie que la fenêtre dessine encore (seuil de détail
  // compris) : au moins une arête de l'objet doit tomber sur les traits dessinés. Une réserve à point libre n'est pas concernée.
  const objetDessine = (objet: string | null): boolean => {
    if (!objet || !traits) return true;
    const M0 = matriceMonde(m, objet);
    const trouver = (c: Contexte, prof: number): Contexte | undefined => {
      if (prof > 32) return undefined;
      const ici = c.occurrences[objet];
      if (ici) return m.definitions[ici.definition]?.contenu;
      for (const oc of Object.values(c.occurrences)) { const r = m.definitions[oc.definition] && trouver(m.definitions[oc.definition]!.contenu, prof + 1); if (r) return r; }
      return undefined;
    };
    const d0 = trouver(m.racine, 0);
    if (!M0 || !d0) return true;
    let aretes = 0;
    const parcourir = (c: Contexte, M: Matrice4, prof: number): boolean => {
      if (prof > 32) return false;
      for (const a of Object.values(c.aretes)) {
        const sa = c.sommets[a.a], sb = c.sommets[a.b];
        if (!sa || !sb) continue;
        // Toute arête compte, masquée comprise : un objet entièrement masqué n'est pas un objet sans géométrie.
        aretes++;
        if (a.masquee) continue;
        // Une arête coupée ou rognée reste dessinée en partie : il suffit qu'un trait non nul repose sur elle.
        const pa = projection(appliquer(M, sa.position)), pb = projection(appliquer(M, sb.position));
        if (traits!.some((t) => Math.hypot(t.b.x-t.a.x,t.b.y-t.a.y)>1e-6 && surSegment(t.a,pa,pb) && surSegment(t.b,pa,pb))) return true;
      }
      for (const oc of Object.values(c.occurrences)) {
        const d = m.definitions[oc.definition];
        if (d && oc.masquee) aretes++;
        else if (d && parcourir(d.contenu, composer(M, oc.transformation), prof + 1)) return true;
      }
      return false;
    };
    // Seul un objet sans aucune arête (texte, nuage…) garde le contrôle par son point.
    return parcourir(d0, M0, 0) || aretes === 0;
  };
  return [
    ...f.chantier.epingles.filter(e=>e.fenetre===w.id).map(e=>{
      const r=m.annotations?.reserves?.[e.reserve];
      return {genre:"reserve" as const,id:e.reserve,fenetre:w.id,precedent:r?`R-${r.numero}`:"R",point:objetDessine(r?.objet??null)?visible(r?.point,r?.objet??null):null};
    }),
    ...f.chantier.remarques.filter(e=>e.fenetre===w.id).map(e=>({
      genre:"remarque" as const,id:e.id,fenetre:w.id,precedent:`V-${e.id.slice(1)}`,
      point:sommetDessine(e.sommet)?visible(m.racine.sommets[e.sommet]?.position,null):null,
    })),
  ];
}

export interface LibellesPV {
  readonly titre: string; readonly indice: string; readonly ouverte: string; readonly levee: string;
  readonly echeance: string; readonly descriptionVide: string; readonly page: string; readonly photoHorsPdf: string;
}
export const LIBELLES_PV: LibellesPV={titre:"Procès-verbal de réserves",indice:"Indice",ouverte:"Ouverte",levee:"Levée",
  echeance:"Échéance",descriptionVide:"Sans description",page:"Page",photoHorsPdf:"Photo consultable dans la Planche autorisée"};
export type PagesPV = { readonly ok: true; readonly pages: readonly CompositionFeuille[] } | { readonly ok: false };
/** Annexes A4 vectorielles pour D6. Photos non copiées : le modèle privé reste leur seul support. */
export function pagesProcesVerbal(m: Modele, f: Feuille, composition: CompositionFeuille, l: LibellesPV=LIBELLES_PV): PagesPV {
  const pv=f.chantier?.pv??[];
  if (!pv.length) return {ok:true,pages:[]};
  if (!f.indice.trim()) return {ok:false};
  const pages: CompositionFeuille[]=[];
  let prims: PrimitiveFeuille[]=[];
  let y=0;
  const texte=(s:string,gras=false)=>{
    prims.push({genre:"texte",x:21,y,taille:gras?3.1:2.7,texte:s, ...(gras?{gras:true}:{})});
    y+=5;
  };
  const entete=()=>{
    prims=[];
    pages.push({largeur:210,hauteur:297,echelles:[],fenetres:[],primitives:prims});
    prims.push({genre:"cadre",x:17,y:12,largeur:181,hauteur:274,epaisseur:.4});
    y=22; texte(l.titre,true); texte(`${f.numero} · ${l.indice} ${f.indice} · ${l.page} ${pages.length}`);
    y+=3;
  };
  entete();
  const wrap=(s:string)=>s.replace(/[\r\n\t]/g," ").match(/.{1,75}(?:\s|$)|.{1,75}/gu)??[];
  const reperes=composition.reperesChantier??[];
  for (const id of pv) {
    const ref=reperes.find(r=>r.genre==="reserve"&&r.id===id&&r.point!==null);
    const reserve=m.annotations?.reserves?.[id];
    if (!ref || !reserve) return {ok:false};
    const lignes=[
      ...wrap([reserve.lot,reserve.entreprise].filter(Boolean).join(" · ")),
      ...wrap(reserve.description||l.descriptionVide),
      ...(reserve.photo?[l.photoHorsPdf]:[]),
    ];
    // Plusieurs suites pour une longue description, sans omission et sans chevaucher le cadre.
    const groupe=(i:number)=>{
      texte(`${ref.precedent} · ${reserve.statut==="ouverte"?l.ouverte:l.levee} · ${reserve.creee}${i?" …":""}`,true);
      if (reserve.levee) texte(`${l.levee} · ${reserve.levee}`);
      if (reserve.echeance) texte(`${l.echeance} · ${reserve.echeance}`);
    };
    if(y+5*(3+Math.min(lignes.length,7))>280) entete();
    groupe(0);
    for(const [i,ligne] of lignes.entries()){if(y>275){entete();groupe(i+1);}texte(ligne);}
    y+=3;
    if (pages.length>20) return {ok:false};
  }
  return {ok:true,pages};
}
