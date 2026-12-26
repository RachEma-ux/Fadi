/** F11.7 : jeux d’enveloppes dans le repère actif et translation dans le contexte physique courant. */
import type { Repere } from "./annotations.js";
import { contexteDuChemin } from "./cotes.js";
import { appliquer, composer, IDENTITE, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import { cleOccurrenceMetre } from "./metres-nomenclatures.js";
import { lireTransformationObjet, poserPositionObjet } from "./transformations-objet.js";
import { validerRepere } from "./reperes.js";
import { add, dot, scale, sub, v3, type Vec3 } from "./vecteur.js";

export const DIRECTIONS_JEU = ["x+", "x-", "y+", "y-", "z+", "z-"] as const;
export type DirectionJeu = typeof DIRECTIONS_JEU[number];
type Axe = "x" | "y" | "z";
const AXES: readonly Axe[] = ["x","y","z"];
const EPS = 1e-6;
const MAX_POINTS = 180_000;
interface Enveloppe { readonly min: Vec3; readonly max: Vec3 }
interface Objet { readonly id: Id; readonly boite: Enveloppe; readonly visible: boolean }
export interface MesureJeu {
  readonly direction: DirectionJeu;
  readonly etat: "libre" | "sans-voisin" | "ambigu" | "chevauchement";
  readonly distance: number | null;
  readonly voisin: Id | null;
  readonly a: Vec3;
  readonly b: Vec3;
  readonly sens: Vec3;
}
export interface PorteeJeu {
  readonly chemin: readonly Id[];
  readonly repere: Repere;
  /** Inventaire natif de la vue (variantes, balises), si disponible. Un voisin masqué reste un obstacle géométrique. */
  readonly visibles?: ReadonlySet<Id>;
}
export type MotifJeu = "absent" | "masque" | "limite" | "repere" | "verrouille" | "partage" |
  "singulier" | "sans-voisin" | "ambigu" | "chevauchement" | "perime" | "valeur" | "collision" | "inchange";
export type LectureJeu = { readonly ok: true; readonly mesures: readonly MesureJeu[] } | { readonly ok: false; readonly motif: MotifJeu };
export interface SegmentJeu { readonly a: Vec3; readonly b: Vec3 }
export type PositionJeu = { readonly ok: true; readonly modele: Modele; readonly delta: Vec3; readonly mesure: MesureJeu; readonly cadre: readonly SegmentJeu[] } | { readonly ok:false; readonly motif: MotifJeu };
const refus = (motif: MotifJeu) => ({ ok:false as const, motif });
// Le jeu conserve son motif de cible absente quand la balise de l'occurrence est introuvable.
const refusTransformation = (motif: MotifJeu | "balise-absente" | null | undefined) =>
  refus(motif === "balise-absente" ? "absent" : motif ?? "absent");
const axeDe = (d: DirectionJeu): Axe => d[0] as Axe;
const signeDe = (d: DirectionJeu): 1|-1 => d[1] === "+" ? 1 : -1;
const commun = (a: Enveloppe, b: Enveloppe, k: Axe) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > EPS;
const projections = (a: Enveloppe, b: Enveloppe, axe: Axe) => AXES.every(k => k === axe || commun(a,b,k));
const monde = (r: Repere, p: Vec3) => add(r.origine, add(scale(r.x,p.x),add(scale(r.y,p.y),scale(r.z,p.z))));
const milieu = (o: Enveloppe) => v3((o.min.x+o.max.x)/2,(o.min.y+o.max.y)/2,(o.min.z+o.max.z)/2);
const boolVisible = (m: Modele, o: Occurrence) => !o.masquee && (!o.balise || m.annotations?.balises?.[o.balise]?.visible !== false);

function objects(m: Modele, cible: Id, p: PorteeJeu): { trouve: Objet; autres: Objet[] } | { motif: MotifJeu } {
  if (!validerRepere(p.repere).ok) return { motif:"repere" };
  const c = contexteDuChemin(m,p.chemin);
  if (!c?.contexte.occurrences[cible]) return { motif:"absent" };
  let points = 0, incomplet = false;
  const cadre = (monde: Vec3) => {
    const v = sub(monde,p.repere.origine);
    return v3(dot(v,p.repere.x),dot(v,p.repere.y),dot(v,p.repere.z));
  };
  const boite = (o: Occurrence): Enveloppe | null => {
    const min = v3(Infinity,Infinity,Infinity), max = v3(-Infinity,-Infinity,-Infinity);
    const mi = { ...min }, ma = { ...max };
    const visiter = (o: Occurrence, parent: Matrice4, voisins: ReadonlySet<Id>, profondeur: number) => {
      if (incomplet) return;
      if (profondeur > 32 || voisins.has(o.definition)) { incomplet = true; return; }
      const d = m.definitions[o.definition];
      if (!d) { incomplet = true; return; }
      const matrix = composer(parent,o.transformation);
      for (const s of Object.values(d.contenu.sommets)) {
        if (++points > MAX_POINTS) { incomplet = true; return; }
        const q = cadre(appliquer(matrix,s.position));
        if (!AXES.every(k => Number.isFinite(q[k]))) { incomplet = true; return; }
        for(const k of AXES) { mi[k]=Math.min(mi[k],q[k]); ma[k]=Math.max(ma[k],q[k]); }
      }
      const suite = new Set(voisins); suite.add(o.definition);
      for (const e of Object.values(d.contenu.occurrences)) visiter(e,matrix,suite,profondeur+1);
    };
    visiter(o,c.M??IDENTITE,new Set(),0);
    return Number.isFinite(mi.x) ? {min:mi,max:ma} : null;
  };
  const occ = Object.values(c.contexte.occurrences);
  if (occ.length>4000) return {motif:"limite"};
  const objets = occ.flatMap(o=>{
    const b = boite(o);
    return b ? [{id:o.id,boite:b,visible:boolVisible(m,o) && (!p.visibles || p.visibles.has(cleOccurrenceMetre([...p.chemin,o.id])))}] : [];
  });
  if (incomplet) return {motif:"limite"};
  const trouve = objets.find(o=>o.id===cible);
  if(!trouve)return {motif:"absent"};
  if(!trouve.visible)return {motif:"masque"};
  return {trouve,autres:objets.filter(o=>o!==trouve)};
}

function mesurer(origine: Enveloppe, autres: readonly Objet[], repere: Repere, direction: DirectionJeu): MesureJeu {
  const axe = axeDe(direction), s = signeDe(direction);
  const vues = autres.filter(o=>o.visible&&projections(origine,o.boite,axe));
  const overlap = vues.some(o=>commun(origine,o.boite,axe));
  const enFace = vues.flatMap(o=>{
    const d = s===1 ? o.boite.min[axe]-origine.max[axe] : origine.min[axe]-o.boite.max[axe];
    return d >= -EPS ? [{o,d:Math.max(0,d)}] : [];
  }).sort((a,b)=>a.d-b.d);
  const premier = enFace[0], second = enFace[1];
  const ambigu = !!premier && !!second && second.d-premier.d<=EPS;
  const etat = overlap ? "chevauchement" : ambigu ? "ambigu" : premier ? "libre" : "sans-voisin";
  const milieu0 = milieu(origine), a = { ...milieu0, [axe]:s===1?origine.max[axe]:origine.min[axe] };
  // La cote passe dans la véritable zone projetée commune ; pas au milieu d’un voisin décalé hors axe.
  if(premier) for(const k of AXES) if(k!==axe) a[k]=(Math.max(origine.min[k],premier.o.boite.min[k])+Math.min(origine.max[k],premier.o.boite.max[k]))/2;
  const distance = etat==="libre" ? premier!.d : null;
  const span = Math.max(0.3, (origine.max[axe]-origine.min[axe])/2);
  return { direction, etat, distance, voisin:etat==="libre"?premier!.o.id:null,
    a:monde(repere,a),b:monde(repere,{...a,[axe]:a[axe]+s*(distance??span)}),sens:scale(repere[axe],s) };
}

export function lireJeuxVoisins(m: Modele, id: Id, p: PorteeJeu): LectureJeu {
  const r = objects(m,id,p);
  if("motif" in r) return refus(r.motif);
  return {ok:true,mesures:DIRECTIONS_JEU.map(d=>mesurer(r.trouve.boite,r.autres,p.repere,d))};
}

/** Recalcule depuis le modèle présent avant l'écriture. Volume balayé : même un objet non affiché ne peut être traversé. */
export function poserJeuVoisin(m: Modele,id: Id,p: PorteeJeu,attendu: MesureJeu,valeur: number): PositionJeu {
  if (!Number.isFinite(valeur)||valeur<0) return refus("valeur");
  const r = objects(m,id,p);
  if("motif" in r) return refus(r.motif);
  const actuel = mesurer(r.trouve.boite,r.autres,p.repere,attendu.direction);
  if (attendu.etat!=="libre") return refus(attendu.etat);
  if(actuel.etat!=="libre"||actuel.voisin!==attendu.voisin||Math.abs(actuel.distance!-attendu.distance!)>EPS||
     Math.hypot(...AXES.map(k=>actuel.a[k]-attendu.a[k]))>EPS) return refus("perime");
  const objet = lireTransformationObjet(m,id,p.chemin,"modele");
  if(!objet || !objet.editable) return refusTransformation(objet?.motif);
  const axe = axeDe(attendu.direction), d = (actuel.distance!-valeur)*signeDe(attendu.direction);
  if(Math.abs(d)<=EPS)return refus("inchange");
  const b = r.trouve.boite;
  const balayage = {min:{...b.min,[axe]:b.min[axe]+Math.min(0,d)},max:{...b.max,[axe]:b.max[axe]+Math.max(0,d)}};
  if(r.autres.some(a=>projections(b,a.boite,axe)&&commun(balayage,a.boite,axe)))return refus("collision");
  const delta = scale(p.repere[axe],d);
  const resultat = poserPositionObjet(m,id,p.chemin,"modele",add(objet.position,delta));
  if (!resultat.ok) return refusTransformation(resultat.motif);
  const cadre: SegmentJeu[] = [];
  for (const k of AXES) {
    const [j,l] = AXES.filter(a=>a!==k) as [Axe,Axe];
    for (const x of [b.min[j],b.max[j]]) for (const y of [b.min[l],b.max[l]]) {
      const a = add(monde(p.repere,{ ...b.min,[j]:x,[l]:y }),delta);
      const fin = add(monde(p.repere,{ ...b.min,[j]:x,[l]:y,[k]:b.max[k] }),delta);
      cadre.push({a,b:fin});
    }
  }
  return {ok:true,modele:resultat.modele,delta,mesure:actuel,cadre};
}
