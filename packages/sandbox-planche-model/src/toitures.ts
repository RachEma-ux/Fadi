/**
 * Toitures de la Planche (cas 4, lot C1, étape 4b : D4-F5-053, objets du bâtiment repris de l'Atelier). Pur : ni React,
 * ni DOM.
 *
 * La Planche reste indépendante de l'Atelier (décision du 28.11.2026) : la toiture est recopiée dans son modèle avec les
 * paramètres de la toiture de l'Atelier (`ParamsToiture` : contour, type plate / monopente / deux pans, épaisseur, pente,
 * décalage de base) et la même convention de géométrie (fiche DA-07) : un côté du contour est l'égout, la pente monte
 * perpendiculairement vers l'intérieur ; deux pans : faîtage parallèle à l'égout, à mi-distance du côté le plus éloigné.
 * F07.8 : quatre pans et débord sur une assise rectangulaire ; ouvertures traversantes et lucarnes sur un pan.
 *
 * Une toiture (`annotations.toitures`, préfixe « t ») part de l'altitude brute de son niveau plus le décalage de base (ou
 * de l'altitude du contour tracé, sans niveau) ; l'épaisseur est mesurée à la verticale, vers le haut. Sa géométrie est un
 * groupe ordinaire de la racine, rattaché au niveau. Faîtage et surface rampante sont calculés, jamais saisis. Aucune
 * pente minimale de couverture n'est contrôlée.
 */
import type { Niveau } from "./annotations.js";
import { aireSignee, nettoyerContour } from "./dalles.js";
import { type Id, type Modele, ajouterSegments, contexte, creerGroupeDepuisFaces, effacerEntites, estSolide, grouperVide, inverserFace, modifierAnnotations, positionsFace, rattacherOccurrencesNiveau, volume } from "./geometrie-libre.js";
import { signerGroupeMur } from "./provenance-mur.js";
import { ajusterMursSousToiture, detacherMursSousToiture, empreinteMur, formeSignee, mursDuModele, mursLiesToiture, reprendreAttributs, signatureGroupe } from "./murs.js";
import type { Vec3 } from "./vecteur.js";
import { calculToitureRectangulaire } from "./toitures-rectangulaires.js";

/** Types repris de l'Atelier (« bipente » s'y nomme deux pans). */
export const TYPES_TOITURE = ["plate", "monopente", "deux-pans", "quatre-pans"] as const;
export type TypeToiture = (typeof TYPES_TOITURE)[number];

export interface Toiture {
  readonly id: Id;
  /** Contour en plan, à l'altitude de base (niveau brut + décalage). */
  readonly contour: readonly Vec3[];
  readonly type: TypeToiture;
  /** Pente en degrés (monopente, deux pans) ; `null` pour une toiture plate. */
  readonly pente: number | null;
  readonly epaisseur: number;
  /** Décalage de la base par rapport à l'altitude brute du niveau (m, signé). */
  readonly decalage: number;
  /** Rang du côté d'égout dans le contour (le faîtage d'un toit à deux pans lui est parallèle). */
  readonly egout: number;
  readonly occurrence: Id;
  readonly signature: string;
  readonly debord?: number;
  readonly lucarnes?: readonly LucarneToiture[];
}

export interface ParametresToiture {
  readonly type: TypeToiture;
  readonly pente: number | null;
  readonly epaisseur: number;
  readonly decalage: number;
  readonly debord?: number;
  /** Murs explicitement visés et validés, dans le même niveau. */
  readonly murs?: readonly Id[];
}

export type ErreurToiture = "contour" | "convexe" | "pente" | "epaisseur" | "decalage" | "egout" | "construction" | "absente" | "rectangle" | "debord" | "lucarne" | "pan"
  | "mur-absent" | "mur-modifie" | "mur-niveau" | "mur-sous-toiture" | "mur-baie" | "mur-construction" | "mur-verrouille";
export type ResultatToiture = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurToiture; readonly mur?: Id };

export const TYPES_LUCARNE = ["jacobine", "rampante", "chien-assis"] as const;
export type TypeLucarne = (typeof TYPES_LUCARNE)[number];
export interface SaisieLucarne {
  readonly type: TypeLucarne;
  readonly pan: number;
  readonly centre: P2;
  readonly largeur: number;
  readonly profondeur: number;
  readonly hauteur: number;
}

export interface LucarneToiture extends SaisieLucarne {
  readonly occurrence: Id;
  readonly signature: string;
}

type P2 = { readonly x: number; readonly y: number };
const EPS = 1e-9;
const aireLocale = (p: readonly P2[]): number => p[0]
  ? aireSignee(p.map(q=>({x:q.x-p[0]!.x,y:q.y-p[0]!.y})))
  : 0;

/** Point à l'intérieur d'un polygone (tir de rayon). */
function interieur(p: P2, poly: readonly P2[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

/** Géométrie en plan d'une toiture : pans, hauteur au-dessus du plan d'égout, faîtage, contour subdivisé au faîtage. */
export interface GeometrieToiture {
  readonly pans: readonly (readonly P2[])[];
  /** Hauteur au-dessus de la base d'un point du plan (m). */
  readonly hauteur: (p: P2) => number;
  readonly faitage: readonly [P2, P2] | null;
  readonly contour: readonly P2[];
  /** Hauteur la plus grande (faîtage, ou côté haut d'un monopente). */
  readonly hauteurMax: number;
  /** Altitude relative à celle de l’assise nue. */
  readonly hauteurEgout?: number;
}

function couperDemiPlan(poly: readonly P2[], d: (p: P2) => number, c: number, garderInf: boolean): P2[] {
  const out: P2[] = [];
  const dedans = (p: P2) => (garderInf ? d(p) <= c + 1e-12 : d(p) >= c - 1e-12);
  for (let k = 0; k < poly.length; k++) {
    const cur = poly[k]!;
    const prec = poly[(k + poly.length - 1) % poly.length]!;
    const ci = dedans(cur);
    const pi = dedans(prec);
    if (ci !== pi) {
      const t = (c - d(prec)) / (d(cur) - d(prec));
      out.push({ x: prec.x + (cur.x - prec.x) * t, y: prec.y + (cur.y - prec.y) * t });
    }
    if (ci) out.push(cur);
  }
  // Un sommet posé sur la ligne de coupe donne aussi un point d'intersection confondu avec lui : un seul est gardé.
  const meme = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;
  const net = out.filter((p, k) => k === 0 || !meme(p, out[k - 1]!));
  while (net.length > 1 && meme(net[0]!, net[net.length - 1]!)) net.pop();
  return net;
}

/** Contour convexe (les pans d'un toit en pente sont coupés par demi-plans, comme dans l'Atelier). */
export function estConvexe(pts: readonly P2[]): boolean {
  const n = pts.length;
  let signe = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const c = pts[(i + 2) % n]!;
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-12) continue;
    const s = Math.sign(cr);
    if (signe !== 0 && s !== signe) return false;
    signe = s;
  }
  return true;
}

/** Rang du côté le plus long (égout par défaut). */
export function coteLePlusLong(pts: readonly P2[]): number {
  let k = 0;
  let L = -1;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l > L + 1e-9) {
      L = l;
      k = i;
    }
  }
  return k;
}

/**
 * Géométrie d'une toiture (convention de l'Atelier, fiche DA-07) : `h(p) = tan(pente) × d(p)`, `d` distance au côté
 * d'égout vers l'intérieur. Toiture plate : un pan, hauteur nulle. `null` si la pente ou le contour ne s'y prêtent pas.
 */
export function geometrieToiture(contour: readonly P2[], type: TypeToiture, pente: number | null, egout: number, debord = 0): GeometrieToiture | null {
  if (contour.length < 3 || !Number.isInteger(egout) || egout < 0 || egout >= contour.length || !debordValide(debord)) return null;
  if (debord > 0 || type === "quatre-pans") return rectangleGeometrique(contour, type, pente, egout, debord);
  if (type === "plate") return { pans: [[...contour]], hauteur: () => 0, faitage: null, contour: [...contour], hauteurMax: 0 };
  if (pente === null || !(pente > 0) || pente >= 89) return null;
  const e0 = contour[egout]!;
  const e1 = contour[(egout + 1) % contour.length]!;
  const L = Math.hypot(e1.x - e0.x, e1.y - e0.y);
  if (L < EPS) return null;
  const u = { x: (e1.x - e0.x) / L, y: (e1.y - e0.y) / L };
  let n = { x: -u.y, y: u.x };
  if (aireLocale(contour) < 0) n = { x: -n.x, y: -n.y };
  const d = (p: P2) => (p.x - e0.x) * n.x + (p.y - e0.y) * n.y;
  const dmax = Math.max(...contour.map(d));
  if (!(dmax > 1e-6)) return null;
  const tg = Math.tan((pente * Math.PI) / 180);
  if (type === "monopente") return { pans: [[...contour]], hauteur: (p) => tg * Math.max(0, d(p)), faitage: null, contour: [...contour], hauteurMax: tg * dmax };
  const c = dmax / 2;
  const pans = [couperDemiPlan(contour, d, c, true), couperDemiPlan(contour, d, c, false)].filter((p) => p.length >= 3);
  const sub: P2[] = [];
  for (let k = 0; k < contour.length; k++) {
    const a = contour[k]!;
    const b = contour[(k + 1) % contour.length]!;
    sub.push(a);
    const da = d(a) - c;
    const db = d(b) - c;
    if ((da < -1e-12 && db > 1e-12) || (da > 1e-12 && db < -1e-12)) {
      const t = da / (da - db);
      sub.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  const surFaitage = sub.filter((p) => Math.abs(d(p) - c) < 1e-9);
  let faitage: readonly [P2, P2] | null = null;
  if (surFaitage.length >= 2) {
    const s = (p: P2) => p.x * u.x + p.y * u.y;
    const tri = [...surFaitage].sort((a, b) => s(a) - s(b));
    faitage = [tri[0]!, tri[tri.length - 1]!];
  }
  return { pans, hauteur: (p) => tg * (c - Math.abs(d(p) - c)), faitage, contour: sub, hauteurMax: tg * c };
}

/** Assise locale orientée depuis le côté d'égout ; ne confond pas emprise des murs et couverture. */
function rectangleGeometrique(c: readonly P2[], type: TypeToiture, pente: number | null, egout: number, d: number): GeometrieToiture | null {
  if (c.length !== 4 || (type !== "plate" && (pente === null || !(pente > 0 && pente < 89)))) return null;
  const a = c[egout]!, b = c[(egout + 1) % 4]!, e = c[(egout + 3) % 4]!, f = c[(egout + 2) % 4]!;
  const L = Math.hypot(b.x-a.x,b.y-a.y), W = Math.hypot(e.x-a.x,e.y-a.y);
  if (!(L > 1e-6 && W > 1e-6)) return null;
  const u = {x:(b.x-a.x)/L,y:(b.y-a.y)/L}, v = {x:(e.x-a.x)/W,y:(e.y-a.y)/W};
  if (Math.abs(u.x*v.x+u.y*v.y)>1e-7 || Math.hypot((f.x-b.x)-(e.x-a.x),(f.y-b.y)-(e.y-a.y))>Math.max(L,W)*1e-7) return null;
  const m = (x:number,y:number):P2 => ({x:a.x+x*u.x+y*v.x,y:a.y+x*u.y+y*v.y});
  const contour = [m(-d,-d),m(L+d,-d),m(L+d,W+d),m(-d,W+d)];
  if (type === "plate") return {pans:[contour],hauteur:()=>0,faitage:null,contour,hauteurMax:0,hauteurEgout:0};
  const t = Math.tan(pente! * Math.PI / 180);
  const k = type === "monopente" ? "1" : type === "deux-pans" ? "2" : "4";
  const r = calculToitureRectangulaire(L,W,k,t,d);
  const hauteur = (p:P2):number => {
    const x=(p.x-a.x)*u.x+(p.y-a.y)*u.y, y=(p.x-a.x)*v.x+(p.y-a.y)*v.y;
    return r.hauteur(x,y);
  };
  const faitage: readonly [P2,P2] | null = r.faitiere
    ? [m(r.faitiere[0][0],r.faitiere[0][1]),m(r.faitiere[1][0],r.faitiere[1][1])] : null;
  return {pans:r.pans.map(p=>p.map(([x,y])=>m(x,y))),hauteur,faitage,contour,hauteurMax:r.faitage,hauteurEgout:r.egout};
}

/** Surface rampante (m²) : aire en plan de chaque pan divisée par le cosinus de la pente ; plate : aire en plan. */
export function surfaceRampante(t: Pick<Toiture, "contour" | "type" | "pente" | "egout" | "debord" | "lucarnes">): number | null {
  const g = geometrieToiture(t.contour, t.type, t.pente, t.egout, t.debord);
  if (!g) return null;
  const cos = t.type === "plate" || t.pente === null ? 1 : Math.cos((t.pente * Math.PI) / 180);
  const trous = (t.lucarnes ?? []).reduce((a, l) => a + l.largeur * l.profondeur, 0);
  const s = (g.pans.reduce((a, p) => a + Math.abs(aireLocale(p)), 0) - trous) / cos;
  return Math.round(s * 1e9) / 1e9;
}

/** Altitude du faîtage (dessus, au point le plus haut) : base + épaisseur + hauteur la plus grande. */
export function altitudeFaitage(t: Pick<Toiture, "contour" | "type" | "pente" | "egout" | "epaisseur" | "debord">): number | null {
  const g = geometrieToiture(t.contour, t.type, t.pente, t.egout, t.debord);
  if (!g) return null;
  return (t.contour[0]?.z ?? 0) + t.epaisseur + g.hauteurMax;
}

/** Altitude du dessous au bord d'égout ; le faîtage est affiché au dessus (convention historique). */
export function altitudeEgout(t: Pick<Toiture, "contour" | "type" | "pente" | "egout" | "debord">): number | null {
  const g = geometrieToiture(t.contour, t.type, t.pente, t.egout, t.debord);
  return g ? (t.contour[0]?.z ?? 0) + (g.hauteurEgout ?? 0) : null;
}

const debordValide = (d: number): boolean => Number.isFinite(d) && d >= 0 && d <= 5;

function validerParametres(p: ParametresToiture): ErreurToiture | null {
  if (p.debord !== undefined && !debordValide(p.debord)) return "debord";
  if (!TYPES_TOITURE.includes(p.type)) return "construction";
  if (!Number.isFinite(p.epaisseur) || p.epaisseur <= 0) return "epaisseur";
  if (!Number.isFinite(p.decalage)) return "decalage";
  if (p.type !== "plate" && (p.pente === null || !Number.isFinite(p.pente) || p.pente <= 0 || p.pente >= 89)) return "pente";
  return null;
}

/**
 * Construit le groupe d'une toiture : arêtes des pans (dessous et dessus) et arêtes verticales du contour subdivisé, tracées
 * dans un groupe vide ; les faces se ferment d'elles-mêmes. Le groupe doit être un solide de volume aire × épaisseur
 * (épaisseur verticale constante), sinon `null`.
 */
function construire(m: Modele, g: GeometrieToiture, z0: number, ep: number): { modele: Modele; occurrence: Id } | null {
  try {
    const gr = grouperVide(m, { nom: "Toiture" });
    const occ = gr.occurrence;
    const bas = (p: P2): Vec3 => ({ x: p.x, y: p.y, z: z0 + g.hauteur(p) });
    const haut = (p: P2): Vec3 => ({ x: p.x, y: p.y, z: z0 + ep + g.hauteur(p) });
    const segments: [Vec3, Vec3][] = [];
    for (const pan of g.pans)
      for (let i = 0; i < pan.length; i++) {
        const a = pan[i]!;
        const b = pan[(i + 1) % pan.length]!;
        segments.push([bas(a), bas(b)], [haut(a), haut(b)]);
      }
    // Arêtes verticales aux sommets du contour ; pas au droit du faîtage quand il tombe au milieu d'un côté droit (le
    // pignon reste une seule face) ; un faîtage posé sur un vrai sommet du contour garde son arête.
    const surFaitage = (p: P2) => g.faitage !== null && g.faitage.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-9);
    const n = g.contour.length;
    const aligne = (k: number) => {
      const a = g.contour[(k + n - 1) % n]!;
      const p = g.contour[k]!;
      const b = g.contour[(k + 1) % n]!;
      return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) < 1e-9 * Math.max(1, Math.hypot(b.x - a.x, b.y - a.y) ** 2);
    };
    g.contour.forEach((p, k) => {
      if (!(surFaitage(p) && aligne(k))) segments.push([bas(p), haut(p)]);
    });
    let modele = ajouterSegments(gr.modele, segments, { dans: occ }).modele;
    // Une face verticale fermée le long du faîtage (ses deux bouts sont de vrais sommets) est intérieure : retirée, ses
    // arêtes restent celles des pans.
    {
      const c0 = contexte(modele, occ);
      const e = 1e-4;
      const interieures = Object.values(c0.faces)
        .filter((f) => Math.abs(f.normale.z) <= 1e-6)
        .filter((f) => {
          const pts = positionsFace(c0, f).exterieur;
          const g0 = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length }), { x: 0, y: 0 });
          return interieur({ x: g0.x + f.normale.x * e, y: g0.y + f.normale.y * e }, g.contour) && interieur({ x: g0.x - f.normale.x * e, y: g0.y - f.normale.y * e }, g.contour);
        })
        .map((f) => f.id);
      if (interieures.length > 0) modele = effacerEntites(modele, interieures, { dans: occ }).modele;
    }
    // Faces tournées vers l'extérieur : dessus vers le haut, dessous vers le bas, côtés hors du contour.
    const c = contexte(modele, occ);
    for (const f of Object.values(c.faces)) {
      const pts = positionsFace(c, f).exterieur;
      const g0 = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length, z: a.z + q.z / pts.length }), { x: 0, y: 0, z: 0 });
      let dehors: boolean;
      if (Math.abs(f.normale.z) > 1e-6) {
        const dessus = Math.abs(g0.z - (z0 + ep + g.hauteur(g0))) < Math.abs(g0.z - (z0 + g.hauteur(g0)));
        dehors = dessus ? f.normale.z > 0 : f.normale.z < 0;
      } else {
        const e = 1e-4;
        dehors = !interieur({ x: g0.x + f.normale.x * e, y: g0.y + f.normale.y * e }, g.contour);
      }
      if (!dehors) modele = inverserFace(modele, f.id, { dans: occ }).modele;
    }
    if (!estSolide(modele, occ)) return null;
    const v = volume(modele, occ);
    const attendu = Math.abs(aireSignee(g.contour)) * ep;
    if (v === null || Math.abs(v - attendu) > 1e-6 * Math.max(1, attendu)) return null;
    return { modele, occurrence: occ };
  } catch {
    return null;
  }
}

function pentePan(g: GeometrieToiture, pan: readonly P2[]): P2 | null {
  // Déduit le gradient du plan exact (différences en coordonnées locales, pas de dérivée à cheval sur l'arêtier).
  const a=pan[0]!, b=pan[1]!;
  for (const c of pan.slice(2)) {
    const ux=b.x-a.x,uy=b.y-a.y,vx=c.x-a.x,vy=c.y-a.y,d=ux*vy-uy*vx;
    if (Math.abs(d)<EPS) continue;
    const u=g.hauteur(b)-g.hauteur(a),v=g.hauteur(c)-g.hauteur(a);
    const x=(u*vy-uy*v)/d,y=(ux*v-u*vx)/d,n=Math.hypot(x,y);
    if (n>EPS) return {x:x/n,y:y/n};
  }
  return null;
}

const finie = (n: unknown): n is number => typeof n==="number" && Number.isFinite(n);
function estSaisieLucarne(v: unknown): v is SaisieLucarne {
  if (typeof v!=="object" || v===null) return false;
  const l=v as Partial<SaisieLucarne>;
  return TYPES_LUCARNE.includes(l.type!) && Number.isInteger(l.pan) && l.pan!>=0 && l.pan!<4 &&
    finie(l.centre?.x) && finie(l.centre.y) && [l.largeur,l.profondeur,l.hauteur].every(n=>finie(n) && n>=0.1 && n<=20);
}

interface FormeLucarne {
  readonly plan: readonly P2[];
  readonly ouverture: Vec3[];
  /** Capot et joues, ouvert au pied ; aucune face ajoutée dans la baie du pan principal. */
  readonly faces: Vec3[][];
}

function formeLucarne(g: GeometrieToiture, l: SaisieLucarne, z: number): FormeLucarne | null {
  const pan=g.pans[l.pan];
  if (!pan) return null;
  const dir=pentePan(g,pan);
  if (!dir) return null;
  const u={x:dir.y,y:-dir.x};
  const p=(x:number,y:number):P2=>({x:l.centre.x+x*u.x+y*dir.x,y:l.centre.y+x*u.y+y*dir.y});
  const a=l.largeur/2,b=l.profondeur/2;
  const plan=[p(-a,-b),p(a,-b),p(a,b),p(-a,b)];
  // Pan convexe : tests des quatre coins et marge stricte vis-à-vis des rives/faîtage/arêtiers.
  if (plan.some(q=>!strictementDansPan(q,pan))) return null;
  const ouverture=plan.map(q=>({...q,z:z+g.hauteur(q)}));
  const front=ouverture[0]!.z+l.hauteur, baseArriere=ouverture[2]!.z;
  if (l.type==="chien-assis" && front <= baseArriere+.1) return null;
  // Le chien-assis est monopente contraire au pan. Rampante : monopente montant, plus doux que le pan.
  const rear=l.type==="chien-assis" ? (front+baseArriere)/2 : l.type==="rampante" ? front+(baseArriere-ouverture[0]!.z)/2 : baseArriere+l.hauteur;
  if (rear <= baseArriere+.025) return null;
  const haut=plan.map((q,i)=>({...q,z:i<2?front:rear}));
  const faces:Vec3[][]=[];
  for (const i of l.type==="jacobine"?[1,3]:[0,1,2,3]) {
    const j=(i+1)%4;
    faces.push([ouverture[i]!,ouverture[j]!,haut[j]!,haut[i]!]);
  }
  if (l.type==="jacobine") {
    const hausse = Math.min(l.hauteur/2,l.largeur/2);
    const f={...p(0,-b),z:front+hausse}, r={...p(0,b),z:rear+hausse};
    faces.push([haut[0]!,f,r,haut[3]!],[f,haut[1]!,haut[2]!,r],
      [ouverture[0]!,ouverture[1]!,haut[1]!,f,haut[0]!],[ouverture[2]!,ouverture[3]!,haut[3]!,r,haut[2]!]);
  } else faces.push(haut);
  return {plan,ouverture,faces};
}

function strictementDansPan(p:P2, contour:readonly P2[]):boolean {
  const signe=Math.sign(aireLocale(contour));
  return contour.every((a,i)=>{
    const b=contour[(i+1)%contour.length]!, dx=b.x-a.x,dy=b.y-a.y;
    return signe*(dx*(p.y-a.y)-dy*(p.x-a.x))>.001*Math.hypot(dx,dy);
  });
}

function seChevauchent(a: readonly P2[], b: readonly P2[]): boolean {
  // Théorème de l'axe séparateur : polygones convexes et bord commun refusé.
  for (const poly of [a,b]) for (let i=0;i<poly.length;i++) {
    const p=poly[i]!,q=poly[(i+1)%poly.length]!,x=p.y-q.y,y=q.x-p.x;
    const aa=a.map(r=>(r.x-p.x)*x+(r.y-p.y)*y), bb=b.map(r=>(r.x-p.x)*x+(r.y-p.y)*y);
    const eps=.001*Math.hypot(x,y);
    if (Math.max(...aa)+eps<Math.min(...bb) || Math.max(...bb)+eps<Math.min(...aa)) return false;
  }
  return true;
}

type FormesLucarnes = {readonly ok:true;readonly formes: readonly FormeLucarne[]} | {readonly ok:false;readonly erreur:"lucarne"|"pan"};
function formesLucarnes(g:GeometrieToiture,saisies:readonly SaisieLucarne[],z:number):FormesLucarnes {
  if (saisies.length>24) return {ok:false,erreur:"lucarne"};
  const formes:FormeLucarne[]=[];
  for (const l of saisies) {
    if (!estSaisieLucarne(l)) return {ok:false,erreur:"lucarne"};
    const forme=formeLucarne(g,l,z);
    if (!forme) return {ok:false,erreur:"pan"};
    if (formes.some(f=>seChevauchent(f.plan,forme.plan))) return {ok:false,erreur:"lucarne"};
    formes.push(forme);
  }
  return {ok:true,formes};
}

/** Construction explicite : boucle sur dessus/dessous, jouées réelles. Les arêtes entre pans ne sont pas fermées. */
function construirePerce(m:Modele,g:GeometrieToiture,z0:number,ep:number,l:readonly SaisieLucarne[],formes:readonly FormeLucarne[]) {
  const haut=(p:P2):Vec3=>({...p,z:z0+g.hauteur(p)+ep});
  const bas=(p:P2):Vec3=>({...p,z:z0+g.hauteur(p)});
  const faces:Vec3[][][]=[];
  const bord=new Map<string,readonly [P2,P2]>();
  const parPoint=(p:P2)=>[p.x,p.y].map(x=>Math.round(x*1e7)).join("/");
  const parArete=(a:P2,b:P2)=>[parPoint(a),parPoint(b)].sort().join(":");
  const joues=(boucle:readonly P2[])=>boucle.forEach((a,i)=>{
    const b=boucle[(i+1)%boucle.length]!;
    faces.push([[bas(a),bas(b),haut(b),haut(a)]]);
  });
  const trier=(p:readonly P2[],sens:number)=>Math.sign(aireLocale(p))===sens?p:[...p].reverse();
  g.pans.forEach((p,i)=>{
    const pan=trier(p,1);
    const trous=formes.filter((_,k)=>l[k]?.pan===i).map(f=>trier(f.plan,-1));
    faces.push([pan.map(haut), ...trous.map(t=>t.map(haut))],
      [[...pan].reverse().map(bas), ...trous.map(t=>[...t].reverse().map(bas))]);
    trous.forEach(joues);
    pan.forEach((a,j)=>{
      const b=pan[(j+1)%pan.length]!, k=parArete(a,b);
      if (bord.has(k)) bord.delete(k); else bord.set(k,[a,b]);
    });
  });
  for (const [a,b] of bord.values()) faces.push([[bas(a),bas(b),haut(b),haut(a)]]);
  const r=creerGroupeDepuisFaces(m,faces,{nom:"Toiture"});
  const v=volume(r.modele,r.occurrence), attendu=(Math.abs(aireLocale(g.contour))-formes.reduce((n,f)=>n+Math.abs(aireLocale(f.plan)),0))*ep;
  return estSolide(r.modele,r.occurrence) && v!==null && Math.abs(v-attendu)<=1e-6*Math.max(1,attendu)?r:null;
}

type ProjetToiture = { readonly ok:true;readonly contour:Vec3[];readonly egout:number;readonly altitude:number;readonly g:GeometrieToiture } | {readonly ok:false;readonly erreur:ErreurToiture};
function preparerToiture(contour:readonly Vec3[],p:ParametresToiture,niveau:Niveau|null,egout?:number):ProjetToiture {
  const e=validerParametres(p);
  if (e) return {ok:false,erreur:e};
  const c=nettoyerContour(contour);
  if (!c) return {ok:false,erreur:"contour"};
  if (p.type!=="plate" && !estConvexe(c)) return {ok:false,erreur:"convexe"};
  const k=egout??coteLePlusLong(c);
  if (!Number.isInteger(k)||k<0||k>=c.length) return {ok:false,erreur:"egout"};
  const altitude=(niveau?niveau.altitude:(c[0]?.z??0))+p.decalage;
  if (!Number.isFinite(altitude)) return {ok:false,erreur:"decalage"};
  const cz=c.map(q=>({...q,z:altitude}));
  const g=geometrieToiture(cz,p.type,p.type==="plate"?null:p.pente,k,p.debord);
  if (!g) return {ok:false,erreur:(p.debord??0)>0||p.type==="quatre-pans"?"rectangle":"pente"};
  return {ok:true,contour:cz,egout:k,altitude,g};
}

export function apercuToiture(contour:readonly Vec3[],p:ParametresToiture,niveau:Niveau|null,egout?:number):
  {readonly ok:true;readonly faces:Vec3[][];readonly altitudeEgout:number;readonly altitudeFaitage:number}|{readonly ok:false;readonly erreur:ErreurToiture} {
  const r=preparerToiture(contour,p,niveau,egout);
  if (!r.ok) return r;
  const {g,altitude}=r;
  return {ok:true,faces:g.pans.map(pan=>pan.map(q=>({...q,z:altitude+p.epaisseur+g.hauteur(q)}))),
    altitudeEgout:altitude+(g.hauteurEgout??0),altitudeFaitage:altitude+p.epaisseur+g.hauteurMax};
}

/**
 * Pose une toiture (un pas d'historique à l'appelant). `egout` : rang du côté d'égout dans le contour (par défaut le côté le
 * plus long). Le contour est ramené à l'altitude de base ; la toiture est rattachée au niveau donné (s'il y en a un).
 */
export function poserToiture(m: Modele, contour: readonly Vec3[], p: ParametresToiture, niveau: Niveau | null, egout?: number): ResultatToiture {
  const r=poserToitureAvec(m,contour,p,niveau,egout,[]);
  return appliquerLiaisonsMurs(r,p.murs??[]);
}

export function poserToitureAvec(m:Modele,contour:readonly Vec3[],p:ParametresToiture,niveau:Niveau|null,egout:number|undefined,saisies:readonly SaisieLucarne[]):ResultatToiture {
  const r=preparerToiture(contour,p,niveau,egout);
  if (!r.ok) return r;
  const {g,altitude}=r;
  const f=formesLucarnes(g,saisies,altitude+p.epaisseur);
  if (!f.ok) return f;
  let b;
  try {
    b=(p.debord??0)>0 || p.type==="quatre-pans" || saisies.length
      ? construirePerce(m,g,altitude,p.epaisseur,saisies,f.formes)
      : construire(m,g,altitude,p.epaisseur);
  } catch {
    return {ok:false,erreur:"construction"};
  }
  if (!b) return {ok:false,erreur:"construction"};
  let modele=b.modele;
  const lucarnes:LucarneToiture[]=[];
  for (let i=0;i<f.formes.length;i++) {
    const forme=f.formes[i]!, l=saisies[i]!;
    const piece=creerGroupeDepuisFaces(modele,forme.faces.map(p=>[p]),{nom:"Lucarne"});
    modele=piece.modele;
    lucarnes.push({type:l.type,pan:l.pan,centre:{...l.centre},largeur:l.largeur,profondeur:l.profondeur,hauteur:l.hauteur,
      occurrence:piece.occurrence,signature:signatureGroupe(modele,piece.occurrence)??""});
  }
  if (niveau) modele=rattacherOccurrencesNiveau(modele,[b.occurrence,...lucarnes.map(l=>l.occurrence)],niveau.id).modele;
  const signature=signatureGroupe(modele,b.occurrence)??"";
  let id="";
  modele=modifierAnnotations(modele,(a,nouvelId)=>{
    id=nouvelId("t");
    a.toitures[id]={id,contour:r.contour,type:p.type,pente:p.type==="plate"?null:p.pente,
      epaisseur:p.epaisseur,decalage:p.decalage,egout:r.egout,occurrence:b.occurrence,signature,
      ...((p.debord??0)>0?{debord:p.debord!}:{}),...(lucarnes.length?{lucarnes}:{}),
    };
  }).modele;
  return {ok:true,modele,id};
}

/** La géométrie de la toiture est encore celle qui a été posée (sinon, modifiée à la main : jamais reconstruite). */
export function toitureIntacte(m: Modele, t: Pick<Toiture, "occurrence" | "signature">): boolean {
  return signatureGroupe(m, t.occurrence) === t.signature;
}

/**
 * La forme de la toiture est celle qui a été posée, où qu'elle soit rangée : déplacée, tournée ou mise dans un groupe, sa
 * surface rampante n'a pas changé. L'échelle se juge à part, sur la matrice monde.
 */
export function formeToitureConservee(m: Modele, t: Pick<Toiture, "occurrence" | "signature">): boolean {
  const o = m.racine.occurrences[t.occurrence] ?? Object.values(m.definitions).map((d) => d.contenu.occurrences[t.occurrence]).find((x) => x);
  const d = o && m.definitions[o.definition];
  return !!d && formeSignee(signerGroupeMur(m, o, d, 0)) === formeSignee(t.signature);
}

/**
 * Modifie une toiture (type, pente, épaisseur, décalage, côté d'égout) : elle est reconstruite sous le même identifiant,
 * rattachée au même niveau. Passer d'une toiture plate à une toiture en pente demande une pente. Une toiture modifiée à la
 * main n'est jamais reconstruite.
 */
export function modifierToiture(m: Modele, id: Id, changement: Partial<ParametresToiture> & { readonly egout?: number }): ResultatToiture {
  const t=m.annotations?.toitures?.[id];
  if (!t) return {ok:false,erreur:"absente"};
  return remplacerToiture(m,t,changement,t.lucarnes??[]);
}

function remplacerToiture(m:Modele,t:Toiture,changement:Partial<ParametresToiture>&{readonly egout?:number},saisies:readonly SaisieLucarne[]):ResultatToiture {
  const id=t.id;
  if (!toitureEditable(m,t)) return {ok:false,erreur:"construction"};
  const p:ParametresToiture={
    type:changement.type??t.type,pente:changement.pente===undefined?t.pente:changement.pente,
    epaisseur:changement.epaisseur??t.epaisseur,decalage:changement.decalage??t.decalage,debord:changement.debord??t.debord??0,
  };
  const ancienne=m.racine.occurrences[t.occurrence];
  const idNiveau=ancienne?.niveau;
  const niveau=idNiveau?(m.annotations?.niveaux?.[idNiveau]??null):null;
  const base=niveau?niveau.altitude:(t.contour[0]?.z??0)-t.decalage;
  const contour=t.contour.map(q=>({...q,z:base}));
  const ancienneDef=ancienne?m.definitions[ancienne.definition]:undefined;
  const sans=effacerEntites(m,[t.occurrence,...(t.lucarnes??[]).map(l=>l.occurrence)]).modele;
  const r=poserToitureAvec(sans,contour,p,niveau,changement.egout??t.egout,saisies);
  if (!r.ok) return r;
  const nouvelle=r.modele.annotations!.toitures![r.id]!;
  let repris=reprendreAttributs(r.modele,nouvelle.occurrence,ancienne,ancienneDef);
  const lucarnes=nouvelle.lucarnes?.map((l,i)=>{
    const avant=m.racine.occurrences[t.lucarnes?.[i]?.occurrence??""];
    if (avant) repris=reprendreAttributs(repris,l.occurrence,avant,m.definitions[avant.definition]);
    return {...l,signature:signatureGroupe(repris,l.occurrence)??""};
  });
  const signature=signatureGroupe(repris,nouvelle.occurrence)??"";
  const remplace=modifierAnnotations(repris,a=>{
    delete a.toitures[r.id];
    a.toitures[id]={...nouvelle,id,signature,...(lucarnes?{lucarnes}:{})};
  }).modele;
  return appliquerLiaisonsMurs({ok:true,id,modele:remplace},[...new Set([...mursLiesToiture(m,id),...(changement.murs??[])])]);
}

/** Le sommet d'un mur lié ne peut pas être reconstruit à l'intérieur d'un pan absent. */
function ouverturesSurMurs(m:Modele,ids:readonly Id[],trous:readonly (readonly P2[])[]):boolean {
  if (!ids.length || !trous.length) return false;
  const murs=mursDuModele(m);
  const recouvre=(a:P2,b:P2,c:P2,d:P2)=>{
    const sens=(p:P2,q:P2,r:P2)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
    if (Math.max(a.x,b.x)+EPS<Math.min(c.x,d.x)||Math.max(c.x,d.x)+EPS<Math.min(a.x,b.x)||
        Math.max(a.y,b.y)+EPS<Math.min(c.y,d.y)||Math.max(c.y,d.y)+EPS<Math.min(a.y,b.y)) return false;
    const u=sens(a,b,c),v=sens(a,b,d),w=sens(c,d,a),x=sens(c,d,b);
    return !(u>EPS&&v>EPS||u< -EPS&&v< -EPS||w>EPS&&x>EPS||w< -EPS&&x< -EPS);
  };
  return murs.filter(w=>ids.includes(w.id)).some(w=>{
    const emp=empreinteMur(w,murs);
    if (emp.erreur) return true;
    return trous.some(t=>
      t.some(p=>emp.anneau ? emp.boucles.filter(c=>interieur(p,c)).length%2===1 : emp.boucles.some(c=>interieur(p,c))) ||
      emp.boucles.some(c=>c.some((p,i)=>interieur(p,t)||t.some((q,j)=>recouvre(p,c[(i+1)%c.length]!,q,t[(j+1)%t.length]!)))));
  });
}

/** Appliqué comme dernier stade d'une opération immuable : un mur refusé ne publie pas le toit non plus. */
function appliquerLiaisonsMurs(r:ResultatToiture,ids:readonly Id[]):ResultatToiture {
  if (!r.ok || !ids.length) return r;
  const t=r.modele.annotations!.toitures![r.id]!;
  const g=geometrieToiture(t.contour,t.type,t.pente,t.egout,t.debord);
  if (!g) return {ok:false,erreur:"construction"};
  const ouvertures=g.pans.flatMap((_,i)=>ouverturesDuPan(t,i));
  if (ouverturesSurMurs(r.modele,ids,ouvertures)) return {ok:false,erreur:"mur-sous-toiture"};
  const base=t.contour[0]!.z;
  const pans=g.pans.map(p=>p.map(q=>({...q,z:base+g.hauteur(q)})));
  const niveau=r.modele.racine.occurrences[t.occurrence]?.niveau??null;
  const a=ajusterMursSousToiture(r.modele,r.id,ids,{pans,niveau});
  return a.ok?{...r,modele:a.modele}:a;
}

function toitureEditable(m:Modele,t:Toiture):boolean {
  const libre=(id:Id)=>{
    const o=m.racine.occurrences[id];
    return o && !o.verrouille && !(o.balise && m.annotations?.balises?.[o.balise]?.verrouillee);
  };
  return !!libre(t.occurrence) && toitureIntacte(m,t) &&
    (t.lucarnes??[]).every(l=>libre(l.occurrence) && signatureGroupe(m,l.occurrence)===l.signature);
}

/** Présentation d'une lucarne sans mutation du modèle, même validation que l'implantation. */
export function apercuLucarne(m:Modele,idToiture:Id,l:SaisieLucarne):
  {readonly ok:true;readonly ouverture:Vec3[];readonly faces:Vec3[][]}|{readonly ok:false;readonly erreur:ErreurToiture} {
  const t=m.annotations?.toitures?.[idToiture];
  if (!t) return {ok:false,erreur:"absente"};
  if (!toitureEditable(m,t)) return {ok:false,erreur:"construction"};
  const g=geometrieToiture(t.contour,t.type,t.pente,t.egout,t.debord);
  if (!g || t.type==="plate") return {ok:false,erreur:"pan"};
  const r=formesLucarnes(g,[...(t.lucarnes??[]),l],(t.contour[0]?.z??0)+t.epaisseur);
  if (!r.ok) return r;
  const p=r.formes.at(-1)!;
  if (ouverturesSurMurs(m,mursLiesToiture(m,idToiture),[p.plan])) return {ok:false,erreur:"mur-sous-toiture"};
  return {ok:true,ouverture:p.ouverture,faces:p.faces};
}
export function poserLucarne(m:Modele,idToiture:Id,l:SaisieLucarne):ResultatToiture {
  const a=apercuLucarne(m,idToiture,l);
  if (!a.ok) return a;
  const t=m.annotations!.toitures![idToiture]!;
  return remplacerToiture(m,t,{},[...(t.lucarnes??[]),l]);
}

/** Emprises des ouvertures réelles sur le pan, en coordonnées monde. */
export function ouverturesDuPan(t:Toiture,pan:number):readonly (readonly P2[])[] {
  const g=geometrieToiture(t.contour,t.type,t.pente,t.egout,t.debord);
  return g?(t.lucarnes??[]).flatMap(l=>{
    if (l.pan!==pan) return [];
    const f=formeLucarne(g,l,(t.contour[0]?.z??0)+t.epaisseur);
    return f?[f.plan]:[];
  }):[];
}

/** Identifie la surface réelle du pan natif sous le clic ; jamais au milieu d'une ouverture. */
export function panToitureAuPoint(m:Modele,p:Vec3):{readonly toiture:Id;readonly pan:number}|null {
  let meilleur:{toiture:Id;pan:number}|null=null;
  let distance=.05;
  for (const t of toituresDuModele(m)) {
    if (m.racine.occurrences[t.occurrence]?.masquee || !toitureIntacte(m,t)) continue;
    const g=geometrieToiture(t.contour,t.type,t.pente,t.egout,t.debord);
    if (!g) continue;
    const dz=Math.abs(p.z-((t.contour[0]?.z??0)+t.epaisseur+g.hauteur(p)));
    if (dz>=distance) continue;
    const i=g.pans.findIndex((c,k)=>interieur(p,c)&&!ouverturesDuPan(t,k).some(o=>interieur(p,o)));
    if (i>=0) {
      meilleur={toiture:t.id,pan:i};
      distance=dz;
    }
  }
  return meilleur;
}

/** Toitures du modèle dont le groupe existe encore. */
export function toituresDuModele(m: Modele): Toiture[] {
  return Object.values(m.annotations?.toitures ?? {}).filter((t) => m.racine.occurrences[t.occurrence]);
}

/** Toiture dont le groupe est l'occurrence donnée (Info entité), ou `null`. */
export function toitureDeOccurrence(m: Modele, occurrence: Id): Toiture | null {
  return Object.values(m.annotations?.toitures ?? {}).find((t) => t.occurrence === occurrence) ?? null;
}

/** Supprime l'annotation d'une toiture (sa géométrie reste, comme un groupe ordinaire). */
export function oublierToiture(m: Modele, id: Id): Modele {
  if (!m.annotations?.toitures?.[id]) return m;
  const r=detacherMursSousToiture(m,id);
  if (!r.ok) return m;
  return modifierAnnotations(r.modele, (a) => {
    delete a.toitures[id];
  }).modele;
}

/** Toiture reçue (document, delta) : jamais crue sur parole. */
export function estToiture(id: Id, v: unknown): v is Toiture {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const point = (p: unknown): boolean => typeof p === "object" && p !== null && fini((p as Vec3).x) && fini((p as Vec3).y) && fini((p as Vec3).z);
  const contour = d["contour"];
  const type = d["type"];
  const pente = d["pente"];
  if (!(
    d["id"] === id &&
    Array.isArray(contour) &&
    contour.length >= 3 &&
    contour.length <= 10000 &&
    contour.every(point) &&
    (TYPES_TOITURE as readonly unknown[]).includes(type) &&
    (type === "plate" ? pente === null : fini(pente) && pente > 0 && pente < 89) &&
    fini(d["epaisseur"]) &&
    d["epaisseur"] > 0 &&
    fini(d["decalage"]) &&
    Number.isInteger(d["egout"]) &&
    (d["egout"] as number) >= 0 &&
    (d["egout"] as number) < contour.length &&
    typeof d["occurrence"] === "string" &&
    typeof d["signature"] === "string" &&
    (d["debord"]===undefined || (fini(d["debord"]) && debordValide(d["debord"]))) &&
    (d["lucarnes"]===undefined || (Array.isArray(d["lucarnes"]) && d["lucarnes"].length<=24 &&
      new Set(d["lucarnes"].map((l:LucarneToiture)=>l?.occurrence)).size===d["lucarnes"].length &&
      d["lucarnes"].every(l=>estSaisieLucarne(l) && typeof (l as LucarneToiture).occurrence==="string" &&
        (l as LucarneToiture).occurrence!==d["occurrence"] && typeof (l as LucarneToiture).signature==="string")))
  )) return false;
  const t=v as Toiture;
  if (!(t.debord || t.type==="quatre-pans" || t.lucarnes?.length)) return true;
  if (t.type==="plate" && t.lucarnes?.length) return false;
  const g=geometrieToiture(t.contour,t.type,t.pente,t.egout,t.debord);
  return !!g && formesLucarnes(g,t.lucarnes??[],t.contour[0]!.z+t.epaisseur).ok;
}
