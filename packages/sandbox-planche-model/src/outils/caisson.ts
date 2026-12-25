/** Machines de construction F08.3. Elles ne connaissent ni le DOM ni le serveur de catalogue. */
import { appliquer, contexte, inverserMatrice, matriceChemin } from "../geometrie-libre.js";
import { convertirBoiteEnCaisson, mesurerBoitePourCaisson, modifierCaissonNatif, poserCaissonNatif, type AxesBoiteCaisson, type MatiereCaisson, type RepereCaisson } from "../caissons-bois-natif.js";
import { planCaisson, type CotesCaisson } from "../caissons-bois.js";
import { type Inference } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { AXE_Z, add, cross, dot, normalize, scale, sub, type Vec3, v3 } from "../vecteur.js";
import { APERCU_VIDE, axesDuPlan, contexteSaisie, mesures, sepListe, viserLibre, vue } from "./commun-formes.js";
import { enLocal, viseeElement } from "./commun-modif.js";
import type { ContexteOutil, EvenementOutil, MachineOutil, Transition, VueOutil } from "./machine.js";
import { cheminContexte } from "./selection.js";

export interface ParametresOutilCaisson {
  readonly cotes: CotesCaisson;
  readonly matiere: MatiereCaisson;
  /** Sélection liée à éditer. Absent pour une nouvelle création/boîte. */
  readonly edition?: string;
}

const CHAMPS = ["largeur", "hauteur", "profondeur", "epaisseur"] as const;
type Etat = {
  readonly inference: Inference | null;
  readonly origine: Vec3 | null;
  readonly cible: { readonly id:string; readonly axes:AxesBoiteCaisson } | null;
  readonly saisie: Partial<Pick<CotesCaisson, (typeof CHAMPS)[number]>>;
  readonly erreur: string | null;
};
const initial = (): Etat => ({ inference:null, origine:null, cible:null, saisie:{}, erreur:null });
const LIBELLE = "Largeur ; hauteur ; profondeur ; épaisseur";
const OUVRIR = "Renseignez les cotes et choisissez une matière versionnée.";
const PLACE = "Cliquez l’origine du caisson dans la vue.";
const CONFIRME = "Appuyez sur Entrée pour confirmer le caisson.";
const BOITE = "Cliquez la face avant verticale d’une boîte orthogonale.";
const INVALIDE = "Caisson non évalué : vérifiez les cotes, la matière et le repère.";
const MESURES = "Saisissez quatre longueurs positives : largeur ; hauteur ; profondeur ; épaisseur.";

function cotes(e: Etat, ctx: ContexteOutil): CotesCaisson | null {
  return ctx.parametresCaisson ? { ...ctx.parametresCaisson.cotes, ...e.saisie } : null;
}
function repere(ctx: ContexteOutil, origine: Vec3): RepereCaisson {
  const { u } = axesDuPlan(AXE_Z, ctx.repere);
  const x = normalize(u);
  return { origine, x, y: normalize(cross(AXE_Z, x)), z: AXE_Z };
}
function local(ctx: ContexteOutil, r: RepereCaisson): RepereCaisson {
  const l = enLocal(ctx);
  return { origine:l.point(r.origine), x:l.vecteur(r.origine,r.x), y:l.vecteur(r.origine,r.y), z:l.vecteur(r.origine,r.z) };
}
function confirmer(e: Etat, ctx: ContexteOutil, boite: boolean): Transition<Etat> {
  const p = ctx.parametresCaisson, c = cotes(e, ctx);
  if (ctx.lecture || !p || !c) return { etat:{ ...e, erreur:OUVRIR } };
  const donnees = p.edition
    ? modifierCaissonNatif(ctx.modele, p.edition, c, p.matiere, ctx.dans)
    : boite ? e.cible && convertirBoiteEnCaisson(ctx.modele, e.cible.id, e.cible.axes, c, p.matiere, ctx.dans)
    : e.origine && poserCaissonNatif(ctx.modele, local(ctx,repere(ctx,e.origine)), c, p.matiere, ctx.dans);
  if (!donnees?.ok) return { etat:{ ...e, erreur:donnees?.motif === "percages" ? "Ce caisson contient des perçages ou des assemblages. Sa régénération est bloquée pour les conserver." : INVALIDE } };
  return { etat:initial(), modele:donnees.modele, operation:p.edition ? "Modifier le caisson" : boite ? "Boîte en caisson" : "Caisson", selection:[donnees.occurrence] };
}
export function viserBoite(ctx: ContexteOutil, ev: Extract<EvenementOutil, { genre:"clic" }>): Etat["cible"] {
  const { el, cible } = viseeElement(ctx,ev);
  if (el?.genre !== "face" || cible?.genre !== "occurrence" || el.chemin.at(-1) !== cible.id) return null;
  const M = matriceChemin(ctx.modele, el.chemin), I = M ? inverserMatrice(M) : null;
  if (!I || Math.abs(dot(el.normale, AXE_Z)) > 1e-7) return null;
  const sens = dot(el.normale, ev.rayon.direction) >= 0 ? 1 : -1;
  const origine = appliquer(I,v3(0,0,0));
  const y = normalize(sub(appliquer(I,scale(el.normale,sens)),origine));
  const z = normalize(sub(appliquer(I,AXE_Z),origine));
  const axes = { x:normalize(cross(y,z)), y, z };
  return mesurerBoitePourCaisson(ctx.modele,cible.id,axes,ctx.dans) ? { id:cible.id, axes } : null;
}
function boxLines(o: readonly [number,number,number], d: readonly [number,number,number], map: (p:Vec3)=>Vec3): Vec3[][] {
  const p = (a:number,b:number,c:number) => map(v3(o[0] + a*d[0], o[1] + b*d[1], o[2] + c*d[2]));
  const bas = [p(0,0,0),p(1,0,0),p(1,1,0),p(0,1,0)];
  const haut = [p(0,0,1),p(1,0,1),p(1,1,1),p(0,1,1)];
  return [[...bas,bas[0]!],[...haut,haut[0]!],...bas.map((a,i)=>[a,haut[i]!])];
}
const appliquerRepere = (r: RepereCaisson, p: Vec3): Vec3 => add(r.origine,add(scale(r.x,p.x),add(scale(r.y,p.y),scale(r.z,p.z))));

function machine(boite: boolean): MachineOutil<Etat> {
  return { id: boite ? "boite-en-caisson" : "caisson", initial,
    traiter(e, ev, ctx) {
      if (ev.genre === "echap") return { etat:initial() };
      if (ev.genre === "saisie") {
        const sep = sepListe(ctx.separateurDecimal).trim();
        const parts = ev.texte.split(sep).map(x=>analyserSaisie(x,contexteSaisie("longueur",ctx)));
        if (parts.length !== CHAMPS.length || parts.some(x=>x.genre !== "longueur" || !Number.isFinite(x.valeur) || x.valeur <= 0)) return { etat:{ ...e, erreur:MESURES } };
        const vals = parts.map(x=>x.genre === "longueur" ? x.valeur : 0);
        return { etat:{ ...e, saisie:Object.fromEntries(CHAMPS.map((k,i)=>[k,vals[i]!])), erreur:null } };
      }
      if (ev.genre === "touche" && ev.touche === "Entree" && ev.etat === "enfoncee") return confirmer(e,ctx,boite);
      if (ctx.parametresCaisson?.edition) return { etat:e };
      if (ev.genre === "clic" && boite) {
        const cible = viserBoite(ctx,ev);
        return { etat:{ ...e, cible, erreur:cible ? null : INVALIDE } };
      }
      if (!boite && (ev.genre === "survol" || ev.genre === "clic")) {
        const { inference } = viserLibre(ctx,ev);
        if (ev.genre === "survol" || e.origine) return { etat:{ ...e, inference } };
        return { etat:{ ...e, inference, origine:inference.point, erreur:null } };
      }
      return { etat:e };
    },
    vue(e, ctx) {
      const c = cotes(e,ctx);
      const p = ctx.parametresCaisson;
      let apercu: VueOutil["apercu"] = APERCU_VIDE;
      if (c && p) {
        const cible = boite ? e.cible : null;
        const oc = cible ? contexte(ctx.modele,ctx.dans).occurrences[cible.id] : undefined;
        const b = cible && oc ? mesurerBoitePourCaisson(ctx.modele,cible.id,cible.axes,ctx.dans) : null;
        const forme = planCaisson(b ? { ...c, largeur:b.largeur, hauteur:b.hauteur, profondeur:b.profondeur } : c);
        const attente = !boite ? e.origine ?? e.inference?.point : null;
        const B = b && cible ? matriceChemin(ctx.modele,[...cheminContexte(ctx),cible.id]) : null;
        const R = attente ? repere(ctx,attente) : null;
        if (forme.ok && (R || (B && b))) {
          const map = (x:Vec3) => B && b ? appliquer(B,appliquerRepere(b.repere,x)) : appliquerRepere(R!,x);
          apercu = { lignes:forme.panneaux.flatMap(x=>boxLines(x.origine,x.cotes,map)), faces:[] };
        }
      }
      const n = (v:number) => String(v).replace(".",ctx.separateurDecimal);
      const m = mesures(LIBELLE, c ? CHAMPS.map(k=>n(c[k])).join(sepListe(ctx.separateurDecimal)) : "", contexteSaisie("longueur",ctx));
      return vue(!p ? OUVRIR : e.origine || e.cible || p.edition ? CONFIRME : boite ? BOITE : PLACE, m, e.inference, apercu, ctx, e.erreur);
    },
  };
}
export const MACHINE_CAISSON = machine(false);
export const MACHINE_BOITE_EN_CAISSON = machine(true);
