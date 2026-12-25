import { cadrerSerieFacades } from "./cadrage-facades.js";
/** F10.5 : exporter quatre façades avec une emprise papier et une échelle communes, sans modifier les scènes. */
import { directionNord, estEmplacement } from "./emplacement.js";
import type { Modele } from "./geometrie-libre.js";
import { projeterPlan, svgPlan, type PlanProjete } from "./plan-vectoriel.js";
import { v3, type Vec3 } from "./vecteur.js";
import { ecrireZip } from "./zip.js";

export type FacadeId = "nord" | "est" | "sud" | "ouest";
export type ProvenanceRepere = "nord-declare" | "axes-du-dessin";
export interface CadrageFacadeCommune {
  readonly centreX: number;
  readonly centreY: number;
  readonly largeur: number;
  readonly hauteur: number;
}
interface FacadeCommune { readonly id: FacadeId; readonly axeVue: Vec3; readonly cadre: CadrageFacadeCommune; readonly fichier: string; readonly svg: string }
export interface FacadesCommunes {
  readonly repere: ProvenanceRepere;
  readonly echelle: number;
  readonly largeurMm: number;
  readonly hauteurMm: number;
  readonly vues: readonly FacadeCommune[];
}
type Resultat = { readonly ok: true; readonly facades: FacadesCommunes } | { readonly ok: false; erreur: "echelle" | "vide" | "format" };

/** Repère des façades et leurs quatre axes de vue, dans l'ordre nord, est, sud, ouest ; `nom` : nom de fichier sans extension. */
export function axesFacades(m: Modele): { readonly repere: ProvenanceRepere; readonly axes: readonly { readonly id: FacadeId; readonly axeVue: Vec3; readonly nom: string }[] } {
  const e = m.annotations?.reglages?.emplacement;
  const repere: ProvenanceRepere = estEmplacement(e) ? "nord-declare" : "axes-du-dessin";
  const n = directionNord(repere === "nord-declare" && e ? e.nord : 0);
  const est = v3(n.y, -n.x, 0);
  const positions: readonly [FacadeId, Vec3, string][] = [
    ["nord", v3(-n.x, -n.y, 0), "+Y"], ["est", v3(-est.x, -est.y, 0), "+X"],
    ["sud", v3(n.x, n.y, 0), "-Y"], ["ouest", v3(est.x, est.y, 0), "-X"],
  ];
  return { repere, axes: positions.map(([id, axeVue, axe]) => ({ id, axeVue, nom: repere === "nord-declare" ? id : "axe-" + axe })) };
}

export function facadesEchelleCommune(m: Modele, echelle: number): Resultat {
  if (!Number.isFinite(echelle) || echelle < 1 || echelle > 10000) return { ok: false, erreur: "echelle" };
  const { repere, axes } = axesFacades(m);
  const vues = axes.map(({ id, axeVue, nom }) => ({
    id, axeVue, nom, plan: projeterPlan(m, { direction: axeVue, haut: v3(0, 0, 1) }, { plan: null }),
  }));
  const cadres = vues.flatMap(({ plan }) => plan.cadre ? [plan.cadre] : []);
  if (cadres.length !== 4 || vues.every((v) => !v.plan.traits.some((t) => t.classe === "vu"))) return { ok: false, erreur: "vide" };
  const cadresCommuns = cadrerSerieFacades(cadres);
  if (!cadresCommuns) return { ok: false, erreur: "vide" };
  const ref = cadresCommuns[0]!;
  const largeur = ref.max.x - ref.min.x;
  const y0 = ref.min.y, y1 = ref.max.y;
  const largeurMm = Math.round((largeur * 1000 / echelle + 20) * 1000) / 1000;
  const hauteurMm = Math.round(((y1 - y0) * 1000 / echelle + 20) * 1000) / 1000;
  if (!Number.isFinite(largeurMm) || !Number.isFinite(hauteurMm) || Math.max(largeurMm, hauteurMm) > 8000) return { ok: false, erreur: "format" };
  const facade = (v: typeof vues[number], i: number): FacadeCommune => {
    const c = cadresCommuns[i]!;
    const centre = (c.min.x + c.max.x) / 2;
    const plan: PlanProjete = { ...v.plan, cadre: c };
    return { id: v.id, axeVue: v.axeVue, cadre: { centreX: centre, centreY: (y0 + y1) / 2, largeur: largeur + 0.02 * echelle, hauteur: y1 - y0 + 0.02 * echelle }, fichier: `${v.nom}.svg`,
      svg: svgPlan(plan, m, { echelle, cachees: "masquees", traits: { vu: 0.18, coupe: 0.5, cache: 0.13 } }) };
  };
  return { ok: true, facades: { repere, echelle, largeurMm, hauteurMm, vues: vues.map(facade) } };
}
export interface PasseImageFacade {
  readonly facade: FacadeId;
  readonly png: Uint8Array;
  readonly passe: string;
}
export function archiverFacadesCommunes(f: FacadesCommunes, date: Date, images: readonly PasseImageFacade[] = []): Uint8Array {
  const encode = new TextEncoder();
  const manifeste = { format: "facades-orthographiques/1", repere: f.repere, echelle: `1:${f.echelle}`, unite: "mm papier",
    largeurMm: f.largeurMm, hauteurMm: f.hauteurMm,
    vues: f.vues.map((v) => ({ fichier: v.fichier, axeVue: v.axeVue })) };
  const sorties: { nom: string; donnees: Uint8Array; passe: string; facade: string }[] = [];
  const noms = new Set<string>();
  for (const image of images) {
    const vue = f.vues.find((v) => v.id === image.facade);
    if (!vue || !/^[a-z][a-z0-9-]{1,39}$/.test(image.passe) ||
        image.png.length < 24 || ![137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => image.png[i] === n))
      throw new Error("Passe image de façade invalide");
    const nom = vue.fichier.slice(0, -4) + "-" + image.passe + ".png";
    if (noms.has(nom)) throw new Error("Passe image de façade en double");
    noms.add(nom);
    sorties.push({ nom, donnees: image.png, passe: image.passe, facade: vue.fichier });
  }
  return ecrireZip([...f.vues.map((v) => ({ nom: v.fichier, donnees: encode.encode(v.svg) })), ...sorties,
    { nom: "facades.json", donnees: encode.encode(JSON.stringify({ ...manifeste,
      ...(sorties.length ? { images: sorties.map(({ nom, passe, facade }) => ({ fichier: nom, passe, facade })) } : {}) }, null, 2)) }], date);
}

/** Cadre et repère papier persistés ; aucun objet ni scène dupliqués. */
export interface FacadePlacee {
  readonly id: FacadeId;
  readonly repere: ProvenanceRepere;
  readonly axeVue: Vec3;
  readonly cadre: CadrageFacadeCommune;
}
const AXES: Readonly<Record<FacadeId,string>> = {nord:"+Y",est:"+X",sud:"−Y",ouest:"−X"};
const TITRES: Readonly<Record<FacadeId,string>> = {nord:"Nord",est:"Est",sud:"Sud",ouest:"Ouest"};

export function estFacadePlacee(v: unknown): v is FacadePlacee {
  if (!v || typeof v !== "object") return false;
  const f=v as Partial<FacadePlacee>, a=f.axeVue, c=f.cadre;
  return !!f.id && Object.hasOwn(AXES,f.id) && (f.repere==="axes-du-dessin" || f.repere==="nord-declare") &&
    !!a && [a.x,a.y,a.z].every(Number.isFinite) && Math.abs(a.z)<1e-8 && Math.abs(Math.hypot(a.x,a.y)-1)<1e-6 &&
    !!c && [c.centreX,c.centreY,c.largeur,c.hauteur].every(Number.isFinite) && c.largeur>0 && c.hauteur>0;
}
export function titreFacadePlacee(f: FacadePlacee, libelles?: Partial<Record<FacadeId,string>>): string {
  return f.repere==="axes-du-dessin"?AXES[f.id]:(libelles?.[f.id] ?? TITRES[f.id]);
}
export function projeterFacadePlacee(m: Modele, f: FacadePlacee): PlanProjete {
  const {centreX:x,centreY:y,largeur,hauteur}=f.cadre;
  const cadre={min:{x:x-largeur/2,y:y-hauteur/2},max:{x:x+largeur/2,y:y+hauteur/2}};
  const p=projeterPlan(m,{direction:f.axeVue,haut:v3(0,0,1)},{plan:null});
  if (!p.cadre || p.cadre.min.x<cadre.min.x-1e-7 || p.cadre.min.y<cadre.min.y-1e-7 ||
      p.cadre.max.x>cadre.max.x+1e-7 || p.cadre.max.y>cadre.max.y+1e-7)
    return {traits:[],poches:[],cadre:null};
  return {...p,traits:p.traits.filter(t=>t.classe!=="cache"),cadre};
}
