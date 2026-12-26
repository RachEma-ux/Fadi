/**
 * Proposition de présentation par l'assistant (cas 4, lot C2, volet P, étape 6 ; maquette
 * `familles/C2-Presentation/maquettes/p6/`, point 62 validé le 30.11.2026). Pur : ni DOM ni Three.js.
 *
 * L'assistant de la personne lit la présentation (`chiffresDuModele`), rend des brouillons à blanc, puis propose des
 * changements au plan de vol accepté (durées, stations, visées, textes) et aux interrupteurs d'ambiance. Rien n'est
 * appliqué avant l'accord de la personne ; l'accord est un seul pas (`appliquerProposition`). Trois essais au plus.
 * Rien d'inventé : chaque nombre d'un texte proposé doit être une valeur lue dans la Planche (surface, dimension,
 * hauteur, compte), sinon le texte est refusé (« valeur non tirée du modèle »). L'assistant ne crée ni pièce,
 * ni objet, ni son.
 */
import { type Id, type Modele, positionsFace } from "./geometrie-libre.js";
import { locauxTries, mesurerLocal } from "./locaux.js";
import { mursDuModele } from "./murs.js";
import { niveauxTries } from "./niveaux.js";
import { type PlanDeVol, TEXTE_PLAN_MAX, accepterPlanDeVol, deplacerStation, planDeVolDe, poserTextePlan, viserStation } from "./plan-de-vol.js";
import { INTERRUPTEURS_AMBIANCE, type InterrupteurAmbiance, interrupteurAmbiance, reglagesPresentationDe, reglerAmbiance } from "./presentation.js";
import { type Vec3, dist } from "./vecteur.js";
import { modeleCompte } from "./variantes-vue.js";

/** Essais au plus par demande (proposer, rendre, regarder, corriger) avant de montrer la proposition. */
export const ESSAIS_MAX = 3;
export const DEMANDE_MAX = 500;
export const HYPOTHESES_MAX = 5;
export const HYPOTHESE_MAX = 280;

/** Changement d'un plan du vol accepté (index dans `planDeVol.plans`) ; un champ absent ne change pas. */
export interface ChangementPlan {
  readonly plan: number;
  readonly duree?: number;
  /** Nouvelle station ; la visée suit du même déplacement sauf si `cible` est aussi donnée. */
  readonly position?: Vec3;
  readonly cible?: Vec3;
  /** Texte de la scène ; `null` ou "" = retiré. */
  readonly texte?: string | null;
}

export interface PropositionPresentation {
  /** Demande de la personne, telle qu'écrite. */
  readonly demande: string;
  /** Rang de l'essai (1 à `ESSAIS_MAX`). */
  readonly essai: number;
  readonly plans: readonly ChangementPlan[];
  readonly ambiance?: Readonly<Partial<Record<InterrupteurAmbiance, boolean>>>;
  /** Hypothèses posées par l'assistant, montrées comme telles (jamais comme des données). */
  readonly hypotheses?: readonly string[];
}

export type MotifPropositionPresentation =
  | "format"
  | "demande"
  | "essai"
  | "plan-absent"
  | "plan-inconnu"
  | "doublon"
  | "duree"
  | "position"
  | "cible"
  | "texte-long"
  | "texte-valeur"
  | "ambiance"
  | "hypothese"
  | "vide";

export interface ProblemePropositionPresentation {
  readonly motif: MotifPropositionPresentation;
  /** Plan concerné, s'il y en a un. */
  readonly plan?: number;
  /** Interrupteur concerné (`ambiance`), ou nombres non tirés du modèle (`texte-valeur`). */
  readonly detail?: string;
}

// ------------------------------------------------------------------------------------------------ Chiffres du modèle

export interface ChiffresLocal {
  readonly id: Id;
  readonly numero: string;
  readonly nom: string;
  /** m² ; `null` = non évaluée. */
  readonly surface: number | null;
  readonly perimetre: number | null;
  readonly hauteur: number | null;
  readonly volume: number | null;
  /** Côtés de l'encombrement en plan (m, plus petit d'abord) ; `null` = contour non fermé ou non horizontal. */
  readonly dimensions: readonly [number, number] | null;
}

export interface ChiffresModele {
  readonly locaux: readonly ChiffresLocal[];
  readonly niveaux: readonly { readonly id: Id; readonly nom: string; readonly altitude: number; readonly hauteur: number }[];
  readonly baies: readonly { readonly mur: Id; readonly id: Id; readonly genre: string; readonly largeur: number; readonly hauteur: number; readonly allege: number }[];
  readonly murs: readonly { readonly id: Id; readonly epaisseur: number; readonly hauteur: number }[];
}

const arrondi = (x: number) => Math.round(x * 1e9) / 1e9;

/** Chiffres lus dans la Planche (rien n'est estimé) : ce que voit l'assistant et ce que ses textes peuvent citer. */
export function chiffresDuModele(m: Modele): ChiffresModele {
  m = modeleCompte(m);
  const locaux = locauxTries(m).map((l): ChiffresLocal => {
    const me = mesurerLocal(m, l);
    let dimensions: readonly [number, number] | null = null;
    const f = m.racine.faces[l.face];
    if (f && me.surface !== null) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const p of positionsFace(m.racine, f).exterieur) {
        xs.push(p.x);
        ys.push(p.y);
      }
      const a = arrondi(Math.max(...xs) - Math.min(...xs));
      const b = arrondi(Math.max(...ys) - Math.min(...ys));
      dimensions = a <= b ? [a, b] : [b, a];
    }
    return { id: l.id, numero: l.numero, nom: l.nom, surface: me.surface === null ? null : arrondi(me.surface), perimetre: me.perimetre === null ? null : arrondi(me.perimetre), hauteur: me.hauteur, volume: me.volume === null ? null : arrondi(me.volume), dimensions };
  });
  const niveaux = niveauxTries(m).map((n) => ({ id: n.id, nom: n.nom, altitude: n.altitude, hauteur: n.hauteur }));
  const murs = mursDuModele(m);
  const baies = murs.flatMap((w) => (w.baies ?? []).map((b) => ({ mur: w.id, id: b.id, genre: b.genre, largeur: b.largeur, hauteur: b.hauteur, allege: b.allege })));
  return { locaux, niveaux, baies, murs: murs.map((w) => ({ id: w.id, epaisseur: w.epaisseur, hauteur: w.hauteur })) };
}

export type GenreValeur = "surface" | "volume" | "longueur" | "compte";

/**
 * Valeurs qu'un texte peut citer, par genre (m², m³, m, comptes), valeurs absolues. L'altitude des niveaux n'en est pas :
 * l'assistant ne la reçoit pas, et un refus ou un accord ne doit pas la lui apprendre.
 */
export function valeursCitables(c: ChiffresModele): Readonly<Record<GenreValeur, readonly number[]>> {
  const r: Record<GenreValeur, number[]> = { surface: [], volume: [], longueur: [], compte: [] };
  r.compte.push(c.locaux.length, c.niveaux.length, c.baies.length, c.baies.filter((b) => b.genre === "porte").length, c.baies.filter((b) => b.genre !== "porte").length);
  for (const l of c.locaux) {
    if (l.surface !== null) r.surface.push(l.surface);
    if (l.volume !== null) r.volume.push(l.volume);
    for (const x of [l.perimetre, l.hauteur, ...(l.dimensions ?? [])]) if (x !== null) r.longueur.push(x);
  }
  if (r.surface.length > 0) r.surface.push(arrondi(r.surface.reduce((s, x) => s + x, 0)));
  for (const n of c.niveaux) r.longueur.push(n.hauteur);
  for (const b of c.baies) r.longueur.push(b.largeur, b.hauteur, b.allege);
  for (const w of c.murs) r.longueur.push(w.epaisseur, w.hauteur);
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, [...new Set(v.map((x) => Math.abs(x)))]])) as Record<GenreValeur, number[]>;
}

// ------------------------------------------------------------------------------------------------ Nombres d'un texte

export interface NombreCite {
  /** Tel qu'écrit (« 45,0 m² »). */
  readonly ecrit: string;
  /** Valeur en mètres (mm et cm convertis), absolue ; `NaN` = écriture qui ne se lit pas d'une seule façon. */
  readonly valeur: number;
  /** Décimales écrites (précision de la citation). */
  readonly decimales: number;
  /** Genre donné par l'unité écrite ; `null` = nombre sans unité (compte ou dimension, « 9 × 5 m »). */
  readonly genre: GenreValeur | null;
}

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Entre deux groupes de chiffres d'un même nombre : blancs (retour à la ligne compris, montré comme une espace), apostrophes, points médians. */
const ENTRE = "[\\s'’‘ʼ′`´_·˙]+";
/** Unités en lettres comparées au dessin, ramenées à leur signe avant la lecture ; la forme longue d'abord. */
const UNITES_EN_LETTRES: readonly (readonly [RegExp, string])[] = [
  [/(?<=\d\s*)(?:square\s+met(?:er|re)s?|m(?:[èe]tres?)?\s+carr[ée]s?)(?!\p{L})/giu, "m²"],
  [/(?<=\d\s*)(?:cubic\s+met(?:er|re)s?|m(?:[èe]tres?)?\s+cubes?)(?!\p{L})/giu, "m³"],
  [/(?<=\d\s*)(?:m[èe]tres?|meters?)(?!\p{L})/giu, "m"],
];
const UNITES_LUES = "mm|cm|m²|m2|m³|m3|m";
/** Unités et échelles que Fadi ne compare à aucune valeur du dessin : le nombre qui les porte est refusé. */
const UNITES_REFUSEES = "km|hm|dam|dm|ha|hectares?|ares?|acres?|ft|foot|feet|pieds?|pouces?|inch(?:es)?|yards?|(?:kilo|hecto|d[ée]ca|d[ée]ci|centi|milli)m[èe]t(?:re|er)s?" +
  "|square|cubic|cents?|hundreds?|mille|milliers?|thousands?|millions?|milliards?|billions?|k|%|‰|°|€";
const NOMBRE = new RegExp(`([-‐‑‒–−]?\\d+(?:(?:${ENTRE}|[.,])\\d+)*(?:e[+-]?\\d+)?)(?:\\s*(${UNITES_LUES}|${UNITES_REFUSEES})(?![\\p{L}\\p{N}]))?`, "giu");
const BIEN_ECRIT = new RegExp(`^((?:0|[1-9]\\d{0,2})(?:${ENTRE}\\d{3})+|0|[1-9]\\d*)(?:[.,](\\d+))?$`, "u");
const UNITES_EN_UN_SIGNE: Readonly<Record<string, string>> = { "㎡": "m²", "㎥": "m³", "㎜": "mm", "㎝": "cm", "㎞": "km" };

/**
 * Nombres d'un texte, une fois retirés les noms et numéros de locaux et les noms de niveaux (« R+1 », « 0.02 » ne sont
 * pas des valeurs citées). Seules les occurrences complètes sont retirées : le local « 1 » ne retire rien de « 140 m² »,
 * ni de « 1 140 m² ».
 *
 * Un nombre se lit en entier, séparateurs compris, comme la personne le lira : « 2 045 » est deux mille quarante-cinq.
 * Ce qui ne se lit pas d'une seule façon (« 2 45 », « 045 », « 4e5 », signe collé, chiffres d'une autre écriture, exposant) porte
 * la valeur `NaN` : aucune valeur du dessin ne lui correspond. Un nombre écrit en lettres n'est pas reconnu.
 */
export function nombresDuTexte(texte: string, noms: readonly string[] = []): NombreCite[] {
  let t = texte.normalize("NFC").replace(/[㎡㎥㎜㎝㎞]/gu, (x) => UNITES_EN_UN_SIGNE[x]!);
  for (const [lettres, signe] of UNITES_EN_LETTRES) t = t.replace(lettres, signe);
  for (const n of noms.map((x) => x.normalize("NFC")).filter((x) => x.trim() !== "" && /\p{N}/u.test(x)).sort((a, b) => b.length - a.length)) {
    const debut = /^\p{N}/u.test(n) ? `(?<!\\p{N}${ENTRE})` : "", fin = /\p{N}$/u.test(n) ? `(?!${ENTRE}\\p{N})` : "";
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}.,])${debut}${echapper(n)}(?![\\p{L}\\p{N}]|[.,]\\p{N})${fin}`, "giu"), " | ");
  }
  const r: NombreCite[] = [];
  const reste = t.replace(NOMBRE, (ecrit: string, brut: string, u: string | undefined) => {
    const unite = (u ?? "").toLowerCase(), lu = BIEN_ECRIT.exec(brut);
    const connue = unite === "" || UNITES_LUES.split("|").includes(unite);
    const facteur = unite === "mm" ? 1e-3 : unite === "cm" ? 1e-2 : 1;
    const genre: GenreValeur | null = unite === "m²" || unite === "m2" ? "surface" : unite === "m³" || unite === "m3" ? "volume" : unite === "" ? null : "longueur";
    const valeur = lu && connue ? Number(`${lu[1]!.replace(/\D/g, "")}.${lu[2] ?? "0"}`) * facteur : Number.NaN;
    r.push({ ecrit: ecrit.trim(), valeur, decimales: (lu?.[2]?.length ?? 0) + (unite === "mm" ? 3 : unite === "cm" ? 2 : 0), genre });
    return " ";
  });
  for (const x of reste.matchAll(/\p{N}+/gu)) r.push({ ecrit: x[0], valeur: Number.NaN, decimales: 0, genre: null });
  return r;
}

/** Le nombre cité est-il une valeur du modèle de son genre (surface pour m², etc.), arrondie à la précision écrite ? */
export const nombreTireDuModele = (n: NombreCite, valeurs: Readonly<Record<GenreValeur, readonly number[]>>): boolean =>
  (n.genre ? valeurs[n.genre] : Object.values(valeurs).flat()).some((v) => Math.abs(v - n.valeur) <= 0.5 * 10 ** -n.decimales + 1e-9);

/** Noms qui peuvent contenir des chiffres sans être des valeurs : numéros et noms de locaux, noms de niveaux. */
const nomsDuModele = (c: ChiffresModele): string[] => [...c.locaux.flatMap((l) => [l.numero, l.nom]), ...c.niveaux.map((n) => n.nom)];

/** Nombres d'un texte qui ne sont pas des valeurs du modèle (vide = texte accepté). */
export function nombresNonTires(m: Modele, texte: string, chiffres: ChiffresModele = chiffresDuModele(m)): NombreCite[] {
  const valeurs = valeursCitables(chiffres);
  return nombresDuTexte(texte, nomsDuModele(chiffres)).filter((n) => !nombreTireDuModele(n, valeurs));
}

// ------------------------------------------------------------------------------------------------ Contrôle et accord

const estVec3 = (v: unknown): v is Vec3 => typeof v === "object" && v !== null && ["x", "y", "z"].every((k) => Number.isFinite((v as Record<string, unknown>)[k]));

/**
 * Contrôle d'une proposition reçue de l'assistant, contre le modèle courant ; vide = acceptable (montrable à la
 * personne). Les règles sont celles des corrections à la main de l'étape 1 : durée positive, station et visée
 * distinctes, texte de 280 signes au plus.
 */
export function controlerProposition(m: Modele, v: unknown): ProblemePropositionPresentation[] {
  if (typeof v !== "object" || v === null) return [{ motif: "format" }];
  const o = v as Record<string, unknown>;
  const r: ProblemePropositionPresentation[] = [];
  if (typeof o["demande"] !== "string" || o["demande"].trim() === "" || o["demande"].length > DEMANDE_MAX) r.push({ motif: "demande" });
  if (!Number.isInteger(o["essai"]) || (o["essai"] as number) < 1 || (o["essai"] as number) > ESSAIS_MAX) r.push({ motif: "essai" });
  if (!Array.isArray(o["plans"])) return [...r, { motif: "format" }];
  const pv = planDeVolDe(m);
  const plans = o["plans"] as unknown[];
  if (!pv && plans.length > 0) r.push({ motif: "plan-absent" });
  const chiffres = chiffresDuModele(m);
  const vus = new Set<number>();
  for (const x of plans) {
    if (typeof x !== "object" || x === null || !Number.isInteger((x as Record<string, unknown>)["plan"])) {
      r.push({ motif: "format" });
      continue;
    }
    const c = x as Record<string, unknown>;
    const i = c["plan"] as number;
    if (pv && (i < 0 || i >= pv.plans.length)) {
      r.push({ motif: "plan-inconnu", plan: i });
      continue;
    }
    if (vus.has(i)) r.push({ motif: "doublon", plan: i });
    vus.add(i);
    if (c["duree"] !== undefined && !(typeof c["duree"] === "number" && Number.isFinite(c["duree"]) && c["duree"] > 0)) r.push({ motif: "duree", plan: i });
    if (c["position"] !== undefined && !estVec3(c["position"])) r.push({ motif: "position", plan: i });
    if (c["cible"] !== undefined && !estVec3(c["cible"])) r.push({ motif: "cible", plan: i });
    const actuel = pv?.plans[i];
    if (actuel && (estVec3(c["position"]) || estVec3(c["cible"]))) {
      const p = estVec3(c["position"]) ? c["position"] : actuel.position;
      const ci = estVec3(c["cible"]) ? c["cible"] : estVec3(c["position"]) ? { x: actuel.cible.x + p.x - actuel.position.x, y: actuel.cible.y + p.y - actuel.position.y, z: actuel.cible.z + p.z - actuel.position.z } : actuel.cible;
      if (dist(p, ci) < 1e-6) r.push({ motif: "cible", plan: i });
    }
    const t = c["texte"];
    if (t !== undefined && t !== null) {
      if (typeof t !== "string") r.push({ motif: "format", plan: i });
      else if (t.trim().length > TEXTE_PLAN_MAX) r.push({ motif: "texte-long", plan: i });
      else {
        const faux = nombresNonTires(m, t, chiffres);
        if (faux.length > 0) r.push({ motif: "texte-valeur", plan: i, detail: faux.map((n) => n.ecrit).join(", ") });
      }
    }
  }
  const a = o["ambiance"];
  if (a !== undefined) {
    if (typeof a !== "object" || a === null) r.push({ motif: "ambiance" });
    else for (const [k, x] of Object.entries(a)) if (!INTERRUPTEURS_AMBIANCE.includes(k as InterrupteurAmbiance) || typeof x !== "boolean") r.push({ motif: "ambiance", detail: k });
  }
  const h = o["hypotheses"];
  if (h !== undefined && !(Array.isArray(h) && h.length <= HYPOTHESES_MAX && h.every((x) => typeof x === "string" && x.trim() !== "" && x.length <= HYPOTHESE_MAX))) r.push({ motif: "hypothese" });
  if (r.length === 0 && bilanProposition(m, v as PropositionPresentation).changements === 0) r.push({ motif: "vide" });
  return r;
}

const interrupteurAllume = (m: Modele, k: InterrupteurAmbiance): boolean => interrupteurAmbiance(reglagesPresentationDe(m), k);

/** Plan de vol que donnerait la proposition (brouillon, pour le rendu à blanc et le lecteur) ; `null` sans plan accepté. */
export function planDeVolPropose(m: Modele, p: PropositionPresentation): PlanDeVol | null {
  let pv = planDeVolDe(m);
  if (!pv) return null;
  for (const c of p.plans) {
    if (c.plan < 0 || c.plan >= pv.plans.length) continue;
    if (c.position) pv = deplacerStation(pv, c.plan, c.position);
    if (c.cible) pv = viserStation(pv, c.plan, c.cible);
    if (c.duree !== undefined) pv = { ...pv, plans: pv.plans.map((x, j) => (j === c.plan ? { ...x, duree: c.duree! } : x)) };
    if (c.texte !== undefined) pv = poserTextePlan(pv, c.plan, c.texte ?? "");
  }
  return pv;
}

/** Interrupteurs d'ambiance après la proposition (tous présents, `true` = allumé). */
export function ambianceProposee(m: Modele, p: PropositionPresentation): Record<InterrupteurAmbiance, boolean> {
  return Object.fromEntries(INTERRUPTEURS_AMBIANCE.map((k) => [k, p.ambiance?.[k] ?? interrupteurAllume(m, k)])) as Record<InterrupteurAmbiance, boolean>;
}

/**
 * Accepte la proposition : plan de vol et interrupteurs écrits ensemble (le modèle rendu est un seul pas d'annulation).
 * Refusée (modèle inchangé, problèmes rendus) si elle ne passe pas le contrôle sur le modèle courant.
 */
export function appliquerProposition(m: Modele, p: PropositionPresentation): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly problemes: readonly ProblemePropositionPresentation[] } {
  const problemes = controlerProposition(m, p);
  if (problemes.length > 0) return { ok: false, problemes };
  let r = m;
  const pv = planDeVolPropose(m, p);
  if (pv && p.plans.length > 0) r = accepterPlanDeVol(r, pv);
  for (const [k, allume] of Object.entries(p.ambiance ?? {}) as [InterrupteurAmbiance, boolean][]) if (interrupteurAllume(r, k) !== allume) r = reglerAmbiance(r, k, allume);
  return { ok: true, modele: r };
}

export type ChampChangePresentation = "duree" | "station" | "visee" | "texte";

export interface BilanPropositionPresentation {
  readonly plans: readonly { readonly plan: number; readonly nature: string; readonly champs: readonly ChampChangePresentation[]; readonly partAvant: number; readonly partApres: number; readonly texte: string | null }[];
  readonly ambiance: readonly { readonly interrupteur: InterrupteurAmbiance; readonly allume: boolean }[];
  /** Nombre de changements réels (champs de plans et interrupteurs). */
  readonly changements: number;
}

const memeVec = (a: Vec3, b: Vec3) => dist(a, b) < 1e-9;
const parts = (pv: PlanDeVol) => {
  const total = pv.plans.reduce((s, x) => s + x.duree, 0);
  return pv.plans.map((x) => (total > 0 ? x.duree / total : 0));
};

/** Bilan montré à la personne : ce qui change vraiment, plan par plan (part de la durée avant et après) et ambiance. */
export function bilanProposition(m: Modele, p: PropositionPresentation): BilanPropositionPresentation {
  const avant = planDeVolDe(m);
  const apres = planDeVolPropose(m, p);
  const plans: BilanPropositionPresentation["plans"][number][] = [];
  if (avant && apres) {
    const pa = parts(avant);
    const pb = parts(apres);
    avant.plans.forEach((x, i) => {
      const y = apres.plans[i]!;
      const champs: ChampChangePresentation[] = [];
      if (Math.abs(x.duree - y.duree) > 1e-9) champs.push("duree");
      if (!memeVec(x.position, y.position)) champs.push("station");
      if (!memeVec(x.cible, y.cible)) champs.push("visee");
      if ((x.texte ?? null) !== (y.texte ?? null)) champs.push("texte");
      if (champs.length > 0) plans.push({ plan: i, nature: x.nature, champs, partAvant: pa[i]!, partApres: pb[i]!, texte: y.texte ?? null });
    });
  }
  const ambiance = (Object.entries(p.ambiance ?? {}) as [InterrupteurAmbiance, boolean][]).filter(([k, x]) => INTERRUPTEURS_AMBIANCE.includes(k) && interrupteurAllume(m, k) !== x).map(([interrupteur, allume]) => ({ interrupteur, allume }));
  return { plans, ambiance, changements: plans.reduce((s, x) => s + x.champs.length, 0) + ambiance.length };
}
